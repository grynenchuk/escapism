"""Replies, the edited mark and reactions in private conversations."""

import sqlalchemy as sa
from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.add_column("messages", sa.Column("edited_at", sa.DateTime(timezone=True)), schema=S)
    op.add_column("messages", sa.Column("reply_to_id", sa.Uuid()), schema=S)
    op.create_foreign_key(
        op.f("fk_messages_reply_to_id_messages"),
        "messages",
        "messages",
        ["reply_to_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
        ondelete="SET NULL",
    )
    op.create_index("ix_messages_reply_to_id", "messages", ["reply_to_id"], schema=S)
    op.create_table(
        "message_reactions",
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(8), nullable=False),
        sa.CheckConstraint(
            "kind in ('like', 'fire', 'laugh', 'bravo', 'book')", name=op.f("ck_message_reactions_kind")
        ),
        sa.ForeignKeyConstraint(
            ["message_id"],
            [f"{S}.messages.id"],
            name=op.f("fk_message_reactions_message_id_messages"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            [f"{S}.users.id"],
            name=op.f("fk_message_reactions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("message_id", "user_id", name=op.f("pk_message_reactions")),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("message_reactions", schema=S)
    op.drop_index("ix_messages_reply_to_id", "messages", schema=S)
    op.drop_constraint(op.f("fk_messages_reply_to_id_messages"), "messages", schema=S)
    op.drop_column("messages", "reply_to_id", schema=S)
    op.drop_column("messages", "edited_at", schema=S)
