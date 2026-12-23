"""the common chat"""

import sqlalchemy as sa
from alembic import op

revision = "0048"
down_revision = "0047"
branch_labels = None
depends_on = None

S = "app"


def _fk(table: str, column: str, target: str, ondelete: str) -> sa.ForeignKeyConstraint:
    name = op.f(f"fk_{table}_{column}_{target}")
    return sa.ForeignKeyConstraint([column], [f"{S}.{target}.id"], name=name, ondelete=ondelete)


def upgrade() -> None:
    op.create_table(
        "chatroom_messages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("channel", sa.String(10), nullable=False),
        sa.Column("sender_id", sa.Uuid(), nullable=False),
        sa.Column("body", sa.String(2000), nullable=False),
        sa.Column("reply_to_id", sa.Uuid()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("edited_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "channel in ('general', 'reading', 'writing', 'offtop')",
            name=op.f("ck_chatroom_messages_channel"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chatroom_messages")),
        _fk("chatroom_messages", "sender_id", "users", "CASCADE"),
        _fk("chatroom_messages", "reply_to_id", "chatroom_messages", "SET NULL"),
        schema=S,
    )
    for name, columns in (
        ("sender_id", ["sender_id"]),
        ("reply_to_id", ["reply_to_id"]),
    ):
        op.create_index(op.f(f"ix_chatroom_messages_{name}"), "chatroom_messages", columns, schema=S)
    op.create_index(
        "ix_chatroom_messages_channel_created", "chatroom_messages", ["channel", "created_at"], schema=S
    )
    op.create_table(
        "chatroom_reactions",
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.PrimaryKeyConstraint("message_id", "user_id", name=op.f("pk_chatroom_reactions")),
        _fk("chatroom_reactions", "message_id", "chatroom_messages", "CASCADE"),
        _fk("chatroom_reactions", "user_id", "users", "CASCADE"),
        schema=S,
    )
    op.create_index(op.f("ix_chatroom_reactions_user_id"), "chatroom_reactions", ["user_id"], schema=S)


def downgrade() -> None:
    op.drop_table("chatroom_reactions", schema=S)
    op.drop_table("chatroom_messages", schema=S)
