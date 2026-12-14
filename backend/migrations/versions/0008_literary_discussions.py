"""Discussions belong to literature: a comment may quote the lines it is about, a discussion may have a
topic instead of a work, and people get a short biography. Existing posts are kept as they are."""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.add_column("posts", sa.Column("quote", sa.String(500), nullable=True), schema=S)
    op.add_column("posts", sa.Column("topic", sa.String(120), nullable=True), schema=S)
    op.create_index("ix_posts_work_created", "posts", ["work_id", "created_at"], schema=S)
    op.add_column("profiles", sa.Column("bio", sa.String(600), server_default="", nullable=False), schema=S)


def downgrade() -> None:
    op.drop_column("profiles", "bio", schema=S)
    op.drop_index("ix_posts_work_created", table_name="posts", schema=S)
    op.drop_column("posts", "topic", schema=S)
    op.drop_column("posts", "quote", schema=S)
