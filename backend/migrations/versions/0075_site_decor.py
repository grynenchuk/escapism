"""seasonal decorations of the site

Revision ID: 0075
Revises: 0074
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0075"
down_revision = "0074"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "site_decor",
        sa.Column("id", sa.SmallInteger(), autoincrement=False, nullable=False),
        sa.Column("effects", postgresql.JSONB(), server_default=sa.text("'{}'"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("id = 1", name=op.f("ck_site_decor_single")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_site_decor")),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("site_decor", schema=S)
