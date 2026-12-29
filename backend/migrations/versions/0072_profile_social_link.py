"""a link to one's social network on the profile

Revision ID: 0072
Revises: 0071
"""

import sqlalchemy as sa
from alembic import op

revision = "0072"
down_revision = "0071"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.add_column(
        "profiles", sa.Column("social_url", sa.String(500), server_default="", nullable=False), schema=S
    )


def downgrade() -> None:
    op.drop_column("profiles", "social_url", schema=S)
