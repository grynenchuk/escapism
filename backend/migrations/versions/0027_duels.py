"""Duels between authors, their notifications and two achievements for them."""

import uuid

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None

S = "app"
OLD_KINDS = (
    "'like', 'reply', 'follow', 'mention', 'community_invite', 'event_invite', 'team_invite', "
    "'event_changed', 'event_cancelled', 'contest_results'"
)
KINDS = f"{OLD_KINDS}, 'duel_challenge', 'duel_update'"
OLD_CATEGORIES = (
    "'mentions', 'replies', 'reactions', 'follows', 'invitations', 'event_updates', 'contest_results'"
)
CATEGORIES = f"{OLD_CATEGORIES}, 'duels'"
# code, title, description, rarity, conditions, position
ACHIEVEMENTS = [
    ("duel_first_win", "Перша перемога в дуелі", "Переможи в літературній дуелі.", "uncommon", 1, 900),
    ("duel_wins_10", "Майстер двобоїв", "Переможи у 10 дуелях.", "rare", 10, 901),
]


def _user(column: str, *, ondelete: str = "CASCADE", table: str = "duels") -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"{S}.users.id"], name=op.f(f"fk_{table}_{column}_users"), ondelete=ondelete
    )


def _duel(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["duel_id"], [f"{S}.duels.id"], name=op.f(f"fk_{table}_duel_id_duels"), ondelete="CASCADE"
    )


def _time(name: str, *, nullable: bool = True, default: bool = False) -> sa.Column[object]:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        nullable=nullable,
        server_default=sa.func.now() if default else None,
    )


def _checks(table: str, column: str, values: str) -> None:
    op.drop_constraint(op.f(f"ck_{table}_{column}"), table, schema=S)
    op.create_check_constraint(op.f(f"ck_{table}_{column}"), table, f"{column} in ({values})", schema=S)


def upgrade() -> None:
    op.create_table(
        "duels",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("challenger_id", sa.Uuid(), nullable=False),
        sa.Column("opponent_id", sa.Uuid(), nullable=False),
        sa.Column("theme", sa.String(180), nullable=False),
        sa.Column("message", sa.String(500), nullable=False, server_default=""),
        sa.Column("writing_days", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False, server_default="pending"),
        _time("respond_by", nullable=False),
        _time("writing_close_at"),
        _time("voting_close_at"),
        _time("results_at"),
        sa.Column("winner_id", sa.Uuid()),
        _time("created_at", nullable=False, default=True),
        sa.CheckConstraint(
            "status in ('pending', 'accepted', 'declined', 'cancelled')", name=op.f("ck_duels_status")
        ),
        sa.CheckConstraint("challenger_id <> opponent_id", name=op.f("ck_duels_two_people")),
        sa.CheckConstraint("writing_days between 1 and 14", name=op.f("ck_duels_writing_days")),
        _user("challenger_id"),
        _user("opponent_id"),
        _user("winner_id", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_duels")),
        schema=S,
    )
    op.create_index(op.f("ix_duels_challenger_id"), "duels", ["challenger_id"], schema=S)
    op.create_index(op.f("ix_duels_opponent_id"), "duels", ["opponent_id"], schema=S)
    op.create_index("ix_duels_status_voting", "duels", ["status", "voting_close_at"], schema=S)
    op.create_table(
        "duel_texts",
        sa.Column("duel_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        _time("updated_at", nullable=False, default=True),
        _duel("duel_texts"),
        _user("author_id", table="duel_texts"),
        sa.PrimaryKeyConstraint("duel_id", "author_id", name=op.f("pk_duel_texts")),
        schema=S,
    )
    op.create_index(op.f("ix_duel_texts_author_id"), "duel_texts", ["author_id"], schema=S)
    op.create_table(
        "duel_votes",
        sa.Column("duel_id", sa.Uuid(), nullable=False),
        sa.Column("voter_id", sa.Uuid(), nullable=False),
        sa.Column("choice_id", sa.Uuid(), nullable=False),
        _time("created_at", nullable=False, default=True),
        _duel("duel_votes"),
        _user("voter_id", table="duel_votes"),
        _user("choice_id", table="duel_votes"),
        sa.PrimaryKeyConstraint("duel_id", "voter_id", name=op.f("pk_duel_votes")),
        schema=S,
    )
    op.create_index(op.f("ix_duel_votes_voter_id"), "duel_votes", ["voter_id"], schema=S)

    op.add_column("notifications", sa.Column("duel_id", sa.Uuid()), schema=S)
    op.create_foreign_key(
        op.f("fk_notifications_duel_id_duels"),
        "notifications",
        "duels",
        ["duel_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
        ondelete="CASCADE",
    )
    _checks("notifications", "kind", KINDS)
    _checks("notification_preferences", "category", CATEGORIES)

    achievements = sa.table(
        "achievements",
        sa.column("id", sa.Uuid()),
        sa.column("code", sa.String()),
        sa.column("title", sa.String()),
        sa.column("description", sa.String()),
        sa.column("category", sa.String()),
        sa.column("icon", sa.String()),
        sa.column("rarity", sa.String()),
        sa.column("conditions", JSONB),
        sa.column("position", sa.Integer()),
        schema=S,
    )
    op.bulk_insert(
        achievements,
        [
            {
                "id": uuid.uuid4(),
                "code": code,
                "title": title,
                "description": description,
                "category": "community",
                "icon": "trophy",
                "rarity": rarity,
                "conditions": [{"metric": "duel_wins", "threshold": goal}],
                "position": position,
            }
            for code, title, description, rarity, goal, position in ACHIEVEMENTS
        ],
    )


def downgrade() -> None:
    codes = ", ".join(f"'{row[0]}'" for row in ACHIEVEMENTS)
    op.execute(
        f"delete from {S}.user_achievements where achievement_id in "
        f"(select id from {S}.achievements where code in ({codes}))"
    )
    op.execute(f"delete from {S}.achievements where code in ({codes})")
    op.execute(f"delete from {S}.notifications where kind in ('duel_challenge', 'duel_update')")
    op.execute(f"delete from {S}.notification_preferences where category = 'duels'")
    _checks("notification_preferences", "category", OLD_CATEGORIES)
    _checks("notifications", "kind", OLD_KINDS)
    op.drop_constraint(op.f("fk_notifications_duel_id_duels"), "notifications", schema=S, type_="foreignkey")
    op.drop_column("notifications", "duel_id", schema=S)
    op.drop_table("duel_votes", schema=S)
    op.drop_table("duel_texts", schema=S)
    op.drop_table("duels", schema=S)
