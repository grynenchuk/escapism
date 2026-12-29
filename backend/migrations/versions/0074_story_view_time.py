"""when a story was viewed

Revision ID: 0074
Revises: 0073
"""

import sqlalchemy as sa
from alembic import op

revision = "0074"
down_revision = "0073"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    # Added without a default first: views already kept stay without a time rather than get today's.
    op.add_column("story_views", sa.Column("viewed_at", sa.DateTime(timezone=True)), schema=S)
    op.alter_column("story_views", "viewed_at", server_default=sa.func.now(), schema=S)


def downgrade() -> None:
    op.drop_column("story_views", "viewed_at", schema=S)
