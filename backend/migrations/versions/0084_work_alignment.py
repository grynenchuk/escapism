"""The author may set how the lines of a work stand. Nothing already written changes."""

import sqlalchemy as sa
from alembic import op

revision = "0084"
down_revision = "0083"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("works", sa.Column("align", sa.String(6), server_default="", nullable=False), schema="app")


def downgrade() -> None:
    op.drop_column("works", "align", schema="app")
