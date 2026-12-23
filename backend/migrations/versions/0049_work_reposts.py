"""Works people share on their own pages."""

import sqlalchemy as sa
from alembic import op

revision = "0049"
down_revision = "0048"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "work_reposts",
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["work_id"], ["app.works.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("work_id", "user_id"),
        schema=S,
    )
    op.create_index("ix_work_reposts_user_created", "work_reposts", ["user_id", "created_at"], schema=S)


def downgrade() -> None:
    op.drop_table("work_reposts", schema=S)
