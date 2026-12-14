"""One-way follows between readers and authors."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "follows",
        sa.Column("follower_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("follower_id <> author_id", name=op.f("ck_follows_no_self_follow")),
        sa.ForeignKeyConstraint(["follower_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["author_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("follower_id", "author_id", name=op.f("pk_follows")),
        schema=S,
    )
    op.create_index("ix_follows_author_created", "follows", ["author_id", "created_at"], schema=S)


def downgrade() -> None:
    op.drop_index("ix_follows_author_created", table_name="follows", schema=S)
    op.drop_table("follows", schema=S)
