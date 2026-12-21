"""Likes and comments under stories. They go when the story goes."""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def _story_and_user() -> list[sa.ForeignKeyConstraint]:
    return [
        sa.ForeignKeyConstraint(["story_id"], ["app.stories.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
    ]


def upgrade() -> None:
    op.create_table(
        "story_likes",
        sa.Column("story_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        *_story_and_user(),
        sa.PrimaryKeyConstraint("story_id", "user_id"),
        schema="app",
    )
    op.create_index("ix_story_likes_user_id", "story_likes", ["user_id"], schema="app")
    op.create_table(
        "story_comments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("story_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("body", sa.String(500), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        *_story_and_user(),
        sa.PrimaryKeyConstraint("id"),
        schema="app",
    )
    op.create_index(
        "ix_story_comments_story_created", "story_comments", ["story_id", "created_at"], schema="app"
    )
    op.create_index("ix_story_comments_user_id", "story_comments", ["user_id"], schema="app")


def downgrade() -> None:
    op.drop_table("story_comments", schema="app")
    op.drop_table("story_likes", schema="app")
