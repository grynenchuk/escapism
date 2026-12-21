"""Contests: who may enter, qualifications of organisers and judges, jury scoring, more notifications.

Existing contests keep their rules (scope 'public'), their authors become senior organisers, and an
organiser's account can no longer take a contest with other people's poems with it.

Revision ID: 0029
Revises: 0028
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0029"
down_revision = "0028"
branch_labels = None
depends_on = None

S = "app"
KINDS = (
    "'like', 'reply', 'follow', 'mention', 'community_invite', 'event_invite', 'team_invite', "
    "'event_changed', 'event_cancelled', 'contest_results', 'duel_challenge', 'duel_update'"
)
NEW_KINDS = (
    "'contest_published', 'contest_closing', 'contest_joined', 'contest_full', 'contest_changed', "
    "'contest_cancelled', 'contest_judge_invite', 'contest_judging'"
)
CATEGORIES = (
    "'mentions', 'replies', 'reactions', 'follows', 'invitations', 'event_updates', "
    "'contest_results', 'duels'"
)
NEW_CATEGORIES = "'contest_news', 'contest_updates', 'judging'"


def _check(table: str, name: str, condition: str) -> None:
    op.create_check_constraint(op.f(f"ck_{table}_{name}"), table, condition, schema=S)


def _replace_check(table: str, name: str, condition: str) -> None:
    op.drop_constraint(op.f(f"ck_{table}_{name}"), table, schema=S)
    _check(table, name, condition)


def _fk(table: str, column: str, target: str, ondelete: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"{S}.{target}.id"], name=op.f(f"fk_{table}_{column}"), ondelete=ondelete
    )


def _now(name: str = "created_at") -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _when(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=True)


def _text(name: str) -> sa.Column:
    return sa.Column(name, sa.Text(), server_default="", nullable=False)


def _list(name: str) -> sa.Column:
    return sa.Column(name, JSONB(), server_default=sa.text("'[]'"), nullable=False)


def _curator(ondelete: str, nullable: bool) -> None:
    op.drop_constraint(op.f("fk_contests_curator_id"), "contests", schema=S, type_="foreignkey")
    op.alter_column("contests", "curator_id", nullable=nullable, existing_type=sa.Uuid(), schema=S)
    op.create_foreign_key(
        op.f("fk_contests_curator_id"),
        "contests",
        "users",
        ["curator_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
        ondelete=ondelete,
    )


def upgrade() -> None:
    for column in (
        sa.Column("scope", sa.String(10), server_default="public", nullable=False),
        sa.Column("community_id", sa.Uuid(), nullable=True),
        sa.Column("category_id", sa.String(90), nullable=True),
        _text("rules"),
        _text("requirements"),
        _list("nominations"),
        sa.Column("judging", sa.String(8), server_default="readers", nullable=False),
        _list("criteria"),
        sa.Column("judges_per_entry", sa.Integer(), nullable=True),
        sa.Column("anonymous", sa.Boolean(), server_default=sa.true(), nullable=False),
        _when("held_at"),
        _when("results_announce_at"),
        sa.Column("results_visibility", sa.String(12), server_default="public", nullable=False),
        sa.Column("standings", JSONB(), nullable=True),
    ):
        op.add_column("contests", column, schema=S)
    for column, target in (("community_id", "communities"), ("category_id", "categories")):
        op.create_foreign_key(
            op.f(f"fk_contests_{column}"),
            "contests",
            target,
            [column],
            ["id"],
            source_schema=S,
            referent_schema=S,
            ondelete="SET NULL",
        )
        op.create_index(op.f(f"ix_contests_{column}"), "contests", [column], schema=S)
    _check("contests", "scope", "scope in ('community', 'followers', 'official', 'public')")
    _check("contests", "judging", "judging in ('readers', 'jury')")
    _check("contests", "results_visibility", "results_visibility in ('public', 'participants')")
    _check("contests", "judges_per_entry", "judges_per_entry > 0")
    _curator("SET NULL", nullable=True)
    _replace_check("contest_entries", "status", "status in ('active', 'removed', 'ineligible')")

    op.create_table(
        "contest_judges",
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(10), server_default="invited", nullable=False),
        sa.Column("invited_by", sa.Uuid(), nullable=True),
        _now(),
        _when("responded_at"),
        _fk("contest_judges", "contest_id", "contests", "CASCADE"),
        _fk("contest_judges", "user_id", "users", "CASCADE"),
        _fk("contest_judges", "invited_by", "users", "SET NULL"),
        sa.PrimaryKeyConstraint("contest_id", "user_id", name=op.f("pk_contest_judges")),
        sa.CheckConstraint(
            "status in ('invited', 'accepted', 'declined', 'removed')", name=op.f("ck_contest_judges_status")
        ),
        schema=S,
    )
    op.create_index("ix_contest_judges_user_id", "contest_judges", ["user_id"], schema=S)
    op.create_index(op.f("ix_contest_judges_invited_by"), "contest_judges", ["invited_by"], schema=S)

    op.create_table(
        "contest_assignments",
        sa.Column("entry_id", sa.Uuid(), nullable=False),
        sa.Column("judge_id", sa.Uuid(), nullable=False),
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        _fk("contest_assignments", "entry_id", "contest_entries", "CASCADE"),
        _fk("contest_assignments", "judge_id", "users", "CASCADE"),
        _fk("contest_assignments", "contest_id", "contests", "CASCADE"),
        sa.PrimaryKeyConstraint("entry_id", "judge_id", name=op.f("pk_contest_assignments")),
        schema=S,
    )
    for name in ("judge_id", "contest_id"):
        op.create_index(op.f(f"ix_contest_assignments_{name}"), "contest_assignments", [name], schema=S)

    op.create_table(
        "contest_scores",
        sa.Column("entry_id", sa.Uuid(), nullable=False),
        sa.Column("judge_id", sa.Uuid(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        sa.Column("marks", JSONB(), nullable=False),
        sa.Column("total", sa.Numeric(5, 2), nullable=True),
        sa.Column("comment", sa.String(2000), server_default="", nullable=False),
        sa.Column("recused", sa.Boolean(), server_default=sa.false(), nullable=False),
        _now(),
        _fk("contest_scores", "entry_id", "contest_entries", "CASCADE"),
        _fk("contest_scores", "judge_id", "users", "CASCADE"),
        _fk("contest_scores", "contest_id", "contests", "CASCADE"),
        sa.PrimaryKeyConstraint("entry_id", "judge_id", "revision", name=op.f("pk_contest_scores")),
        schema=S,
    )
    for name in ("judge_id", "contest_id"):
        op.create_index(op.f(f"ix_contest_scores_{name}"), "contest_scores", [name], schema=S)
    op.execute(
        f"""
        create function {S}.contest_scores_are_final() returns trigger language plpgsql as $$
        begin
            raise exception 'contest scores are only added, never changed';
        end $$
        """
    )
    op.execute(
        f"create trigger contest_scores_no_update before update on {S}.contest_scores "
        f"for each row execute function {S}.contest_scores_are_final()"
    )

    op.create_table(
        "contest_qualifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("level", sa.String(8), nullable=True),
        sa.Column("category_id", sa.String(90), nullable=True),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("message", sa.String(1000), server_default="", nullable=False),
        sa.Column("note", sa.String(500), server_default="", nullable=False),
        sa.Column("decided_by", sa.Uuid(), nullable=True),
        _when("decided_at"),
        _now(),
        _fk("contest_qualifications", "user_id", "users", "CASCADE"),
        _fk("contest_qualifications", "category_id", "categories", "CASCADE"),
        _fk("contest_qualifications", "decided_by", "users", "SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contest_qualifications")),
        sa.CheckConstraint("kind in ('organizer', 'judge')", name=op.f("ck_contest_qualifications_kind")),
        sa.CheckConstraint(
            "status in ('pending', 'active', 'rejected', 'revoked')",
            name=op.f("ck_contest_qualifications_status"),
        ),
        sa.CheckConstraint(
            "level is null or level in ('basic', 'senior')", name=op.f("ck_contest_qualifications_level")
        ),
        schema=S,
    )
    for name in ("user_id", "category_id", "decided_by"):
        op.create_index(op.f(f"ix_contest_qualifications_{name}"), "contest_qualifications", [name], schema=S)
    op.create_index(
        "ix_contest_qualifications_status", "contest_qualifications", ["status", "created_at"], schema=S
    )
    op.create_index(
        "uq_contest_qualifications_open",
        "contest_qualifications",
        ["user_id", "kind", sa.text("coalesce(category_id, '')")],
        unique=True,
        schema=S,
        postgresql_where=sa.text("status in ('pending', 'active')"),
    )
    op.execute(
        f"""
        insert into {S}.contest_qualifications (id, user_id, kind, level, status, note, decided_at)
        select gen_random_uuid(), curator_id, 'organizer', 'senior', 'active',
               'Проводив конкурси до появи кваліфікацій', now()
        from {S}.contests where status <> 'draft' group by curator_id
        """
    )

    _replace_check("notifications", "kind", f"kind in ({KINDS}, {NEW_KINDS})")
    _replace_check("notification_preferences", "category", f"category in ({CATEGORIES}, {NEW_CATEGORIES})")


def downgrade() -> None:
    op.execute(f"delete from {S}.notifications where kind in ({NEW_KINDS})")
    op.execute(f"delete from {S}.notification_preferences where category in ({NEW_CATEGORIES})")
    _replace_check("notifications", "kind", f"kind in ({KINDS})")
    _replace_check("notification_preferences", "category", f"category in ({CATEGORIES})")
    for table in ("contest_qualifications", "contest_scores", "contest_assignments", "contest_judges"):
        op.drop_table(table, schema=S)
    op.execute(f"drop function {S}.contest_scores_are_final()")
    # A contest left without an organiser cannot exist in the old shape.
    op.execute(f"delete from {S}.contests where curator_id is null")
    _curator("CASCADE", nullable=False)
    op.execute(f"update {S}.contest_entries set status = 'removed' where status = 'ineligible'")
    _replace_check("contest_entries", "status", "status in ('active', 'removed')")
    for name in ("judges_per_entry", "results_visibility", "judging", "scope"):
        op.drop_constraint(op.f(f"ck_contests_{name}"), "contests", schema=S)
    for column in (
        "scope",
        "community_id",
        "category_id",
        "rules",
        "requirements",
        "nominations",
        "judging",
        "criteria",
        "judges_per_entry",
        "anonymous",
        "held_at",
        "results_announce_at",
        "results_visibility",
        "standings",
    ):
        op.drop_column("contests", column, schema=S)
