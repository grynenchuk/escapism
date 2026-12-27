"""duels of teams, their stored outcome for the ranking, and the themes of the week"""

import sqlalchemy as sa
from alembic import op

revision = "0061"
down_revision = "0060"
branch_labels = None
depends_on = None

S = "app"
OUTCOMES = "'win', 'draw', 'few_votes', 'no_contest'"
MIN_VOTES = 3


def _time(
    name: str, *, nullable: bool = True, default: sa.Function[object] | None = None
) -> sa.Column[object]:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable, server_default=default)


def _to(table: str, column: str, target: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"{S}.{target}.id"], name=op.f(f"fk_{table}_{column}_{target}"), ondelete="CASCADE"
    )


def upgrade() -> None:
    clock = sa.func.clock_timestamp()
    op.add_column("duels", sa.Column("team_size", sa.Integer(), nullable=False, server_default="1"), schema=S)
    op.add_column("duels", sa.Column("outcome", sa.String(12)), schema=S)
    op.create_check_constraint(op.f("ck_duels_team_size"), "duels", "team_size between 1 and 3", schema=S)
    op.create_check_constraint(op.f("ck_duels_outcome"), "duels", f"outcome in ({OUTCOMES})", schema=S)

    op.create_table(
        "duel_members",
        sa.Column("duel_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("side", sa.String(10), nullable=False),
        _time("accepted_at"),
        _time("created_at", nullable=False, default=clock),
        sa.CheckConstraint("side in ('challenger', 'opponent')", name=op.f("ck_duel_members_side")),
        _to("duel_members", "duel_id", "duels"),
        _to("duel_members", "user_id", "users"),
        sa.PrimaryKeyConstraint("duel_id", "user_id", name=op.f("pk_duel_members")),
        schema=S,
    )
    op.create_index(op.f("ix_duel_members_user_id"), "duel_members", ["user_id"], schema=S)
    op.execute(
        f"insert into {S}.duel_members (duel_id, user_id, side, accepted_at, created_at) "
        f"select id, challenger_id, 'challenger', created_at, created_at from {S}.duels"
    )
    op.execute(
        f"insert into {S}.duel_members (duel_id, user_id, side, accepted_at, created_at) "
        "select id, opponent_id, 'opponent', case when writing_close_at is not null then created_at end, "
        f"created_at + interval '1 microsecond' from {S}.duels"
    )
    # What the finished duels ended with, by the rules they were decided by.
    op.execute(
        f"""
        update {S}.duels d set outcome = case
            when d.winner_id is not null then 'win'
            when (select count(*) from {S}.duel_texts t where t.duel_id = d.id) < 2 then 'no_contest'
            when (select count(*) from {S}.duel_votes v where v.duel_id = d.id) < {MIN_VOTES} then 'few_votes'
            when (select count(*) from {S}.duel_votes v
                  where v.duel_id = d.id and v.choice_id = d.challenger_id)
               = (select count(*) from {S}.duel_votes v
                  where v.duel_id = d.id and v.choice_id = d.opponent_id)
            then 'draw'
            else 'win' end
        where d.results_at is not null
        """
    )

    op.create_table(
        "duel_themes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("week", sa.Date(), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("description", sa.String(500), nullable=False, server_default=""),
        _time("results_at"),
        sa.Column("outcome", sa.String(12)),
        sa.Column("duel_id", sa.Uuid()),
        _time("created_at", nullable=False, default=clock),
        sa.CheckConstraint(f"outcome in ({OUTCOMES})", name=op.f("ck_duel_themes_outcome")),
        sa.ForeignKeyConstraint(
            ["duel_id"], [f"{S}.duels.id"], name=op.f("fk_duel_themes_duel_id_duels"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_duel_themes")),
        sa.UniqueConstraint("week", "title", name=op.f("uq_duel_themes_week")),
        schema=S,
    )
    op.create_index(op.f("ix_duel_themes_duel_id"), "duel_themes", ["duel_id"], schema=S)
    op.create_table(
        "duel_theme_entries",
        sa.Column("theme_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("result", sa.String(4)),
        _time("updated_at", nullable=False, default=sa.func.now()),
        sa.CheckConstraint("result in ('win', 'draw')", name=op.f("ck_duel_theme_entries_result")),
        _to("duel_theme_entries", "theme_id", "duel_themes"),
        _to("duel_theme_entries", "author_id", "users"),
        sa.PrimaryKeyConstraint("theme_id", "author_id", name=op.f("pk_duel_theme_entries")),
        schema=S,
    )
    op.create_index(op.f("ix_duel_theme_entries_author_id"), "duel_theme_entries", ["author_id"], schema=S)
    op.create_table(
        "duel_theme_votes",
        sa.Column("theme_id", sa.Uuid(), nullable=False),
        sa.Column("voter_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        _time("created_at", nullable=False, default=sa.func.now()),
        sa.ForeignKeyConstraint(
            ["theme_id", "author_id"],
            [f"{S}.duel_theme_entries.theme_id", f"{S}.duel_theme_entries.author_id"],
            name=op.f("fk_duel_theme_votes_theme_id_duel_theme_entries"),
            ondelete="CASCADE",
        ),
        _to("duel_theme_votes", "voter_id", "users"),
        sa.PrimaryKeyConstraint("theme_id", "voter_id", name=op.f("pk_duel_theme_votes")),
        schema=S,
    )
    op.create_index(op.f("ix_duel_theme_votes_voter_id"), "duel_theme_votes", ["voter_id"], schema=S)
    op.create_index("ix_duel_theme_votes_entry", "duel_theme_votes", ["theme_id", "author_id"], schema=S)


def downgrade() -> None:
    op.drop_table("duel_theme_votes", schema=S)
    op.drop_table("duel_theme_entries", schema=S)
    op.drop_table("duel_themes", schema=S)
    op.drop_table("duel_members", schema=S)
    op.drop_constraint(op.f("ck_duels_outcome"), "duels", schema=S)
    op.drop_constraint(op.f("ck_duels_team_size"), "duels", schema=S)
    op.drop_column("duels", "outcome", schema=S)
    op.drop_column("duels", "team_size", schema=S)
