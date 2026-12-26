"""the event of the day, week, month or another period, and the newcomers' tour"""

import sqlalchemy as sa
from alembic import op

revision = "0056"
down_revision = "0055"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "event_highlights",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(8), nullable=False),
        sa.Column("starts", sa.Date(), nullable=False),
        sa.Column("ends", sa.Date(), nullable=False),
        sa.Column("label", sa.String(60), server_default="", nullable=False),
        sa.Column("note", sa.String(240), server_default="", nullable=False),
        sa.Column("chosen_by", sa.Uuid()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_event_highlights")),
        sa.ForeignKeyConstraint(
            ["event_id"],
            [f"{S}.events.id"],
            name=op.f("fk_event_highlights_event_id_events"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["chosen_by"],
            [f"{S}.users.id"],
            name=op.f("fk_event_highlights_chosen_by_users"),
            ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "kind in ('day', 'week', 'month', 'custom')", name=op.f("ck_event_highlights_kind")
        ),
        sa.CheckConstraint("ends >= starts", name=op.f("ck_event_highlights_period")),
        sa.CheckConstraint("(kind = 'custom') = (label <> '')", name=op.f("ck_event_highlights_label")),
        schema=S,
    )
    op.create_index(
        "uq_event_highlights_period",
        "event_highlights",
        ["kind", "starts"],
        unique=True,
        schema=S,
        postgresql_where=sa.text("kind <> 'custom'"),
    )
    op.create_index("ix_event_highlights_ends", "event_highlights", ["ends"], schema=S)
    for column in ("event_id", "chosen_by"):
        op.create_index(op.f(f"ix_event_highlights_{column}"), "event_highlights", [column], schema=S)
    op.add_column("profiles", sa.Column("toured_at", sa.DateTime(timezone=True)), schema=S)
    # Those already here know their way; the menu still offers it.
    op.execute("update app.profiles set toured_at = now()")


def downgrade() -> None:
    op.drop_column("profiles", "toured_at", schema=S)
    op.drop_table("event_highlights", schema=S)
