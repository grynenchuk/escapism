"""Community chat: threads, messages and reactions. Every community gets its first thread."""

import sqlalchemy as sa
from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None

S = "app"


def _now(name: str) -> sa.Column[sa.DateTime]:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _to(table: str, column: str, target: str, ondelete: str = "CASCADE") -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"{S}.{target}.id"], name=op.f(f"fk_{table}_{column}_{target}"), ondelete=ondelete
    )


def upgrade() -> None:
    op.create_table(
        "community_topics",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("community_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(80), nullable=False),
        _now("created_at"),
        _to("community_topics", "community_id", "communities"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_community_topics")),
        schema=S,
    )
    op.create_index(op.f("ix_community_topics_community_id"), "community_topics", ["community_id"], schema=S)
    op.create_table(
        "community_messages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("sender_id", sa.Uuid(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        _now("created_at"),
        sa.Column("edited_at", sa.DateTime(timezone=True)),
        sa.Column("reply_to_id", sa.Uuid()),
        sa.CheckConstraint(
            "char_length(body) between 1 and 2000", name=op.f("ck_community_messages_body_length")
        ),
        _to("community_messages", "topic_id", "community_topics"),
        _to("community_messages", "sender_id", "users"),
        _to("community_messages", "reply_to_id", "community_messages", "SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_community_messages")),
        schema=S,
    )
    for name, columns in (
        ("ix_community_messages_topic_created", ["topic_id", "created_at"]),
        (op.f("ix_community_messages_sender_id"), ["sender_id"]),
        (op.f("ix_community_messages_reply_to_id"), ["reply_to_id"]),
    ):
        op.create_index(name, "community_messages", columns, schema=S)
    op.create_table(
        "community_message_reactions",
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(8), nullable=False),
        _to("community_message_reactions", "message_id", "community_messages"),
        _to("community_message_reactions", "user_id", "users"),
        sa.PrimaryKeyConstraint("message_id", "user_id", name=op.f("pk_community_message_reactions")),
        schema=S,
    )
    op.execute(
        f"insert into {S}.community_topics (id, community_id, title) "
        f"select gen_random_uuid(), id, 'Загальна' from {S}.communities"
    )


def downgrade() -> None:
    op.drop_table("community_message_reactions", schema=S)
    op.drop_table("community_messages", schema=S)
    op.drop_table("community_topics", schema=S)
