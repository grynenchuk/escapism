"""Linear contests: entries, ranked ballots and awards."""

import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

S = "app"


def _now(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _when(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=True)


def _points(name: str, value: str) -> sa.Column:
    return sa.Column(name, sa.Integer(), server_default=value, nullable=False)


def _refers(table: str, column: str, target: str, ondelete: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"app.{target}.id"], name=op.f(f"fk_{table}_{column}"), ondelete=ondelete
    )


def upgrade() -> None:
    op.create_table(
        "contests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.String(100), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("curator_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(10), server_default="draft", nullable=False),
        _when("submissions_open_at"),
        _when("submissions_close_at"),
        _when("voting_close_at"),
        _points("points_first", "3"),
        _points("points_second", "2"),
        _points("points_third", "1"),
        _points("max_entries_per_author", "1"),
        sa.Column("max_participants", sa.Integer(), nullable=True),
        _when("results_at"),
        _now("created_at"),
        _now("updated_at"),
        sa.CheckConstraint("status in ('draft', 'published', 'cancelled')", name=op.f("ck_contests_status")),
        sa.CheckConstraint(
            "points_first > points_second and points_second > points_third and points_third > 0",
            name=op.f("ck_contests_points"),
        ),
        sa.CheckConstraint("max_entries_per_author between 1 and 3", name=op.f("ck_contests_max_entries")),
        sa.CheckConstraint("max_participants > 0", name=op.f("ck_contests_max_participants")),
        sa.CheckConstraint(
            "submissions_close_at > submissions_open_at", name=op.f("ck_contests_submissions_window")
        ),
        sa.CheckConstraint("voting_close_at > submissions_close_at", name=op.f("ck_contests_voting_window")),
        sa.CheckConstraint(
            "status = 'draft' or (submissions_open_at is not null and submissions_close_at is not null "
            "and voting_close_at is not null)",
            name=op.f("ck_contests_published_has_dates"),
        ),
        _refers("contests", "curator_id", "users", "CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contests")),
        sa.UniqueConstraint("slug", name=op.f("uq_contests_slug")),
        schema=S,
    )
    op.create_index(op.f("ix_contests_curator_id"), "contests", ["curator_id"], schema=S)
    op.create_index("ix_contests_status_voting", "contests", ["status", "voting_close_at"], schema=S)

    op.create_table(
        "contest_entries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("status", sa.String(10), server_default="active", nullable=False),
        sa.Column("removed_reason", sa.String(500), nullable=True),
        _now("created_at"),
        sa.CheckConstraint("status in ('active', 'removed')", name=op.f("ck_contest_entries_status")),
        _refers("contest_entries", "contest_id", "contests", "CASCADE"),
        _refers("contest_entries", "author_id", "users", "CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contest_entries")),
        schema=S,
    )
    for column in ("contest_id", "author_id"):
        op.create_index(op.f(f"ix_contest_entries_{column}"), "contest_entries", [column], schema=S)

    choices = ("first_entry_id", "second_entry_id", "third_entry_id")
    op.create_table(
        "contest_ballots",
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        *(sa.Column(column, sa.Uuid(), nullable=True) for column in choices),
        _now("created_at"),
        sa.CheckConstraint(
            "first_entry_id <> second_entry_id and first_entry_id <> third_entry_id "
            "and second_entry_id <> third_entry_id",
            name=op.f("ck_contest_ballots_different_entries"),
        ),
        _refers("contest_ballots", "contest_id", "contests", "CASCADE"),
        _refers("contest_ballots", "user_id", "users", "CASCADE"),
        *(_refers("contest_ballots", column, "contest_entries", "SET NULL") for column in choices),
        sa.PrimaryKeyConstraint("contest_id", "user_id", name=op.f("pk_contest_ballots")),
        schema=S,
    )
    op.create_index("ix_contest_ballots_user_id", "contest_ballots", ["user_id"], schema=S)
    for column in choices:
        op.create_index(op.f(f"ix_contest_ballots_{column}"), "contest_ballots", [column], schema=S)

    op.create_table(
        "contest_awards",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("contest_id", sa.Uuid(), nullable=True),
        sa.Column("contest_title", sa.String(180), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("entry_title", sa.String(180), nullable=False),
        sa.Column("place", sa.Integer(), nullable=False),
        sa.Column("points", sa.Integer(), nullable=False),
        _now("created_at"),
        sa.CheckConstraint("place between 1 and 3", name=op.f("ck_contest_awards_place")),
        _refers("contest_awards", "contest_id", "contests", "SET NULL"),
        _refers("contest_awards", "user_id", "users", "CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contest_awards")),
        sa.UniqueConstraint(
            "contest_id", "user_id", "entry_title", name=op.f("uq_contest_awards_contest_id")
        ),
        schema=S,
    )
    op.create_index(op.f("ix_contest_awards_user_id"), "contest_awards", ["user_id"], schema=S)


def downgrade() -> None:
    for table in ("contest_awards", "contest_ballots", "contest_entries", "contests"):
        op.drop_table(table, schema=S)
