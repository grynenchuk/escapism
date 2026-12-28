"""Likes given in the Literary Tinder: every twentieth earns Sparks.

Revision ID: 0067
Revises: 0066
"""

import sqlalchemy as sa
from alembic import op

revision = "0067"
down_revision = "0066"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "tinder_likes",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], [f"{S}.users.id"], name="fk_tinder_likes_user_id_users", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", "work_id", name="pk_tinder_likes"),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("tinder_likes", schema=S)
