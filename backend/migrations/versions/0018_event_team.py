"""Event teams, communities that run an event together, and which parts of an event are on."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None

S = "app"


def _refers(table: str, column: str, target: str, ondelete: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"app.{target}.id"], name=op.f(f"fk_{table}_{column}"), ondelete=ondelete
    )


def _created() -> sa.Column:
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _names(name: str, size: int) -> sa.Column:
    return sa.Column(name, postgresql.ARRAY(sa.String(size)), server_default=sa.text("'{}'"), nullable=False)


def upgrade() -> None:
    op.add_column(
        "events",
        sa.Column("features", postgresql.JSONB(), server_default=sa.text("'[]'"), nullable=False),
        schema=S,
    )
    op.execute(
        "update app.events set features = case when type in ('competition', 'tournament', 'hackathon') "
        """then '["competitions", "discussion", "jury", "results", "voting"]'::jsonb """
        """else '["discussion"]'::jsonb end"""
    )
    op.create_table(
        "event_team",
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("status", sa.String(10), server_default="invited", nullable=False),
        _names("scopes", 60),
        _names("extra_permissions", 40),
        sa.Column("invited_by", sa.Uuid(), nullable=True),
        _created(),
        sa.CheckConstraint(
            "role in ('organizer', 'co_organizer', 'coordinator', 'moderator', 'jury_chair', 'jury')",
            name=op.f("ck_event_team_role"),
        ),
        sa.CheckConstraint(
            "status in ('invited', 'accepted', 'declined')", name=op.f("ck_event_team_status")
        ),
        _refers("event_team", "event_id", "events", "CASCADE"),
        _refers("event_team", "user_id", "users", "CASCADE"),
        _refers("event_team", "invited_by", "users", "SET NULL"),
        sa.PrimaryKeyConstraint("event_id", "user_id", "role", name=op.f("pk_event_team")),
        schema=S,
    )
    op.create_index("ix_event_team_user_id", "event_team", ["user_id"], schema=S)
    op.create_table(
        "event_communities",
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("community_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        _created(),
        sa.CheckConstraint("status in ('invited', 'accepted')", name=op.f("ck_event_communities_status")),
        _refers("event_communities", "event_id", "events", "CASCADE"),
        _refers("event_communities", "community_id", "communities", "CASCADE"),
        sa.PrimaryKeyConstraint("event_id", "community_id", name=op.f("pk_event_communities")),
        schema=S,
    )
    op.create_index("ix_event_communities_community_id", "event_communities", ["community_id"], schema=S)


def downgrade() -> None:
    op.drop_table("event_communities", schema=S)
    op.drop_table("event_team", schema=S)
    op.drop_column("events", "features", schema=S)
