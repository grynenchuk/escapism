"""A link on a story."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0036"
down_revision = "0035"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("stories", sa.Column("link", postgresql.JSONB()), schema="app")


def downgrade() -> None:
    op.drop_column("stories", "link", schema="app")
