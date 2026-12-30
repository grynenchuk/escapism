"""A post may carry a voice. Chats of many people have pinned messages, threads where only the staff write,
and a silence asked of a member for a while. Nothing already written changes."""

import sqlalchemy as sa
from alembic import op

revision = "0080"
down_revision = "0079"
branch_labels = None
depends_on = None

S = "app"
TYPES = (
    "'image/jpeg', 'image/png', 'image/webp', 'video/mp4', "
    "'video/webm', 'audio/webm', 'audio/ogg', 'audio/mp4'"
)
PINNED = {"community_messages": "topic_id", "chatroom_messages": "channel"}


def _types(values: str) -> None:
    op.drop_constraint(op.f("ck_media_content_type"), "media", schema=S, type_="check")
    op.create_check_constraint(
        op.f("ck_media_content_type"), "media", f"content_type in ({values})", schema=S
    )


def upgrade() -> None:
    _types(f"{TYPES}, 'audio/mpeg'")
    op.add_column("post_media", sa.Column("seconds", sa.Integer(), nullable=True), schema=S)
    op.add_column("post_media", sa.Column("wave", sa.String(64), nullable=True), schema=S)
    op.add_column("post_media", sa.Column("caption", sa.String(80), nullable=True), schema=S)
    op.add_column(
        "community_topics",
        sa.Column("staff_only", sa.Boolean(), server_default=sa.false(), nullable=False),
        schema=S,
    )
    for table, place in PINNED.items():
        op.add_column(table, sa.Column("pinned_at", sa.DateTime(timezone=True), nullable=True), schema=S)
        op.create_index(
            f"ix_{table}_pinned",
            table,
            [place, "pinned_at"],
            schema=S,
            postgresql_where=sa.text("pinned_at is not null"),
        )
    op.create_table(
        "community_mutes",
        sa.Column("community_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("until", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["community_id"], [f"{S}.communities.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], [f"{S}.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("community_id", "user_id"),
        schema=S,
    )
    op.create_index("ix_community_mutes_user_id", "community_mutes", ["user_id"], schema=S)


def downgrade() -> None:
    """The voices go with what they need, and so do the uploads of a kind the older version does not know."""
    op.drop_table("community_mutes", schema=S)
    for table in PINNED:
        op.drop_index(f"ix_{table}_pinned", table, schema=S)
        op.drop_column(table, "pinned_at", schema=S)
    op.drop_column("community_topics", "staff_only", schema=S)
    op.execute(f"delete from {S}.post_media where seconds is not null")
    for column in ("caption", "wave", "seconds"):
        op.drop_column("post_media", column, schema=S)
    op.execute(f"delete from {S}.media where content_type = 'audio/mpeg'")
    _types(TYPES)
