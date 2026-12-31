"""A work may have a frame around its text. Nothing already written gets one."""

import sqlalchemy as sa
from alembic import op

revision = "0083"
down_revision = "0082"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("works", sa.Column("frame", sa.String(10), server_default="", nullable=False), schema="app")


def downgrade() -> None:
    op.drop_column("works", "frame", schema="app")
