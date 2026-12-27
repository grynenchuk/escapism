"""A person may delete a conversation for themselves.

Revision ID: 0062
Revises: 0061
"""

import sqlalchemy as sa
from alembic import op

revision = "0062"
down_revision = "0061"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.add_column("conversation_members", sa.Column("cleared_at", sa.DateTime(timezone=True)), schema=S)


def downgrade() -> None:
    op.drop_column("conversation_members", "cleared_at", schema=S)
