"""the site's own pages on social networks

Revision ID: 0073
Revises: 0072
"""

import sqlalchemy as sa
from alembic import op

revision = "0073"
down_revision = "0072"
branch_labels = None
depends_on = None

S = "app"
NETWORKS = ("tiktok", "threads", "instagram", "telegram", "facebook")


def upgrade() -> None:
    op.create_table(
        "social_links",
        sa.Column("id", sa.SmallInteger(), autoincrement=False, nullable=False),
        *(sa.Column(network, sa.String(500), server_default="", nullable=False) for network in NETWORKS),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("id = 1", name=op.f("ck_social_links_single")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_social_links")),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("social_links", schema=S)
