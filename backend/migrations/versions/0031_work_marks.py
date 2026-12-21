"""Likes and saves of works."""

import sqlalchemy as sa
from alembic import op

revision = "0031"
down_revision = "0030"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    for table in ("work_likes", "work_saves"):
        op.create_table(
            table,
            sa.Column("work_id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.ForeignKeyConstraint(["work_id"], ["app.works.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("work_id", "user_id"),
            schema=S,
        )
        op.create_index(f"ix_{table}_user_id", table, ["user_id"], schema=S)


def downgrade() -> None:
    for table in ("work_likes", "work_saves"):
        op.drop_table(table, schema=S)
