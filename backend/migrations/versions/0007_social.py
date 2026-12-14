"""Posts with replies and likes, notifications, and private conversations."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

S = "app"


def _now() -> sa.Column[sa.DateTime]:
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "posts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("parent_id", sa.Uuid(), nullable=True),
        sa.Column("root_id", sa.Uuid(), nullable=True),
        sa.Column("work_id", sa.Uuid(), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        _now(),
        sa.CheckConstraint("char_length(body) between 1 and 1000", name=op.f("ck_posts_body_length")),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["parent_id"], ["app.posts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["root_id"], ["app.posts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["work_id"], ["app.works.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_posts")),
        schema=S,
    )
    op.create_index("ix_posts_created", "posts", ["created_at"], schema=S)
    op.create_index("ix_posts_user_created", "posts", ["user_id", "created_at"], schema=S)
    op.create_index("ix_posts_parent_created", "posts", ["parent_id", "created_at"], schema=S)

    op.create_table(
        "post_likes",
        sa.Column("post_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        _now(),
        sa.ForeignKeyConstraint(["post_id"], ["app.posts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("post_id", "user_id", name=op.f("pk_post_likes")),
        schema=S,
    )
    op.create_index("ix_post_likes_user", "post_likes", ["user_id"], schema=S)

    op.create_table(
        "notifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("post_id", sa.Uuid(), nullable=True),
        _now(),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("kind in ('like', 'reply', 'follow')", name=op.f("ck_notifications_kind")),
        sa.CheckConstraint("user_id <> actor_id", name=op.f("ck_notifications_not_self")),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["actor_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["post_id"], ["app.posts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_notifications")),
        schema=S,
    )
    op.create_index("ix_notifications_user_created", "notifications", ["user_id", "created_at"], schema=S)

    op.create_table(
        "conversations",
        sa.Column("id", sa.Uuid(), nullable=False),
        _now(),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_conversations")),
        schema=S,
    )
    op.create_table(
        "conversation_members",
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("last_read_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["conversation_id"], ["app.conversations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("conversation_id", "user_id", name=op.f("pk_conversation_members")),
        schema=S,
    )
    op.create_index("ix_conversation_members_user", "conversation_members", ["user_id"], schema=S)
    op.create_table(
        "messages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("sender_id", sa.Uuid(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        _now(),
        sa.CheckConstraint("char_length(body) between 1 and 2000", name=op.f("ck_messages_body_length")),
        sa.ForeignKeyConstraint(["conversation_id"], ["app.conversations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sender_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_messages")),
        schema=S,
    )
    op.create_index(
        "ix_messages_conversation_created", "messages", ["conversation_id", "created_at"], schema=S
    )


def downgrade() -> None:
    for table in (
        "messages",
        "conversation_members",
        "conversations",
        "notifications",
        "post_likes",
        "posts",
    ):
        op.drop_table(table, schema=S)
