"""Short lived sharing of published works."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "stories",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("caption", sa.String(length=240), server_default="", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["work_id"], ["app.works.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_stories")),
        schema=S,
    )
    op.create_index("ix_stories_expires_created", "stories", ["expires_at", "created_at"], schema=S)
    op.create_index("ix_stories_user_created", "stories", ["user_id", "created_at"], schema=S)


def downgrade() -> None:
    op.drop_index("ix_stories_user_created", table_name="stories", schema=S)
    op.drop_index("ix_stories_expires_created", table_name="stories", schema=S)
    op.drop_table("stories", schema=S)
