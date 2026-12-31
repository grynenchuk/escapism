"""The lines of a work are aligned apart from where their block stands."""

import sqlalchemy as sa
from alembic import op

revision = "0085"
down_revision = "0084"
branch_labels = None
depends_on = None


def upgrade() -> None:
    column = sa.Column("line_align", sa.String(6), server_default="", nullable=False)
    op.add_column("works", column, schema="app")


def downgrade() -> None:
    op.drop_column("works", "line_align", schema="app")
