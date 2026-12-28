"""Premium members may stay out of the count of those on the site

Revision ID: 0069
Revises: 0068
"""

import sqlalchemy as sa
from alembic import op

revision = "0069"
down_revision = "0068"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.add_column(
        "profiles",
        sa.Column("hide_online", sa.Boolean(), server_default=sa.false(), nullable=False),
        schema=S,
    )


def downgrade() -> None:
    op.drop_column("profiles", "hide_online", schema=S)
