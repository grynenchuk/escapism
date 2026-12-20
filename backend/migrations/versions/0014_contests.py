"""Contests, the works entered in them, their judges, marks and readers' votes."""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "contests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("conditions", sa.Text(), nullable=False),
        sa.Column("topic", sa.String(250), server_default="", nullable=False),
        sa.Column("prize", sa.Integer(), server_default="0", nullable=False),
        sa.Column("closes_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("prize between 0 and 100000", name=op.f("ck_contests_prize_range")),
        sa.ForeignKeyConstraint(["owner_id"], [f"{S}.users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        schema=S,
    )
    op.create_index("ix_contests_completed_closes", "contests", ["completed_at", "closes_at"], schema=S)
    op.create_table(
        "contest_entries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("place", sa.SmallInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("place between 1 and 3", name=op.f("ck_contest_entries_place_range")),
        sa.ForeignKeyConstraint(["contest_id"], [f"{S}.contests.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [f"{S}.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["work_id"], [f"{S}.works.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        schema=S,
    )
    for name, columns, unique in (
        ("uq_contest_entries_contest_user", ["contest_id", "user_id"], True),
        ("uq_contest_entries_contest_place", ["contest_id", "place"], True),
        ("ix_contest_entries_user_id", ["user_id"], False),
        ("ix_contest_entries_work_id", ["work_id"], False),
    ):
        op.create_index(name, "contest_entries", columns, unique=unique, schema=S)

    op.create_table(
        "contest_judges",
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["contest_id"], [f"{S}.contests.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [f"{S}.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("contest_id", "user_id"),
        schema=S,
    )
    op.create_index("ix_contest_judges_user_id", "contest_judges", ["user_id"], schema=S)
    op.create_table(
        "contest_scores",
        sa.Column("entry_id", sa.Uuid(), nullable=False),
        sa.Column("judge_id", sa.Uuid(), nullable=False),
        sa.Column("score", sa.SmallInteger(), nullable=False),
        sa.CheckConstraint("score between 1 and 10", name=op.f("ck_contest_scores_score_range")),
        sa.ForeignKeyConstraint(["entry_id"], [f"{S}.contest_entries.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["judge_id"], [f"{S}.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("entry_id", "judge_id"),
        schema=S,
    )
    op.create_index("ix_contest_scores_judge_id", "contest_scores", ["judge_id"], schema=S)
    op.create_table(
        "contest_votes",
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("entry_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["contest_id"], [f"{S}.contests.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [f"{S}.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["entry_id"], [f"{S}.contest_entries.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("contest_id", "user_id"),
        schema=S,
    )
    op.create_index("ix_contest_votes_user_id", "contest_votes", ["user_id"], schema=S)
    op.create_index("ix_contest_votes_entry_id", "contest_votes", ["entry_id"], schema=S)


def downgrade() -> None:
    op.drop_table("contest_votes", schema=S)
    op.drop_table("contest_scores", schema=S)
    op.drop_table("contest_judges", schema=S)
    op.drop_table("contest_entries", schema=S)
    op.drop_table("contests", schema=S)
