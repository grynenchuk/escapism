"""Errors seen in browsers, how fast pages were, and what people searched for."""

import sqlalchemy as sa
from alembic import op

revision = "0037"
down_revision = "0036"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "client_errors",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("fingerprint", sa.String(32), nullable=False),
        sa.Column("message", sa.String(300), nullable=False),
        sa.Column("source", sa.String(120), nullable=False),
        sa.Column("section", sa.String(20), nullable=False),
        sa.Column("browser", sa.String(16), nullable=False),
        sa.Column("times", sa.Integer(), server_default="1", nullable=False),
        sa.PrimaryKeyConstraint("day", "fingerprint", name="pk_client_errors"),
        schema=S,
    )
    op.create_table(
        "page_timings",
        sa.Column("id", sa.BigInteger(), sa.Identity(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("section", sa.String(20), nullable=False),
        sa.Column("device", sa.String(10), nullable=False),
        sa.Column("metric", sa.String(4), nullable=False),
        sa.Column("value", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_page_timings"),
        schema=S,
    )
    op.create_index("ix_page_timings_day", "page_timings", ["day", "metric"], schema=S)
    op.create_table(
        "search_terms",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("scope", sa.String(12), nullable=False),
        sa.Column("query", sa.String(80), nullable=False),
        sa.Column("times", sa.Integer(), server_default="1", nullable=False),
        sa.Column("empty", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("day", "scope", "query", name="pk_search_terms"),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("search_terms", schema=S)
    op.drop_table("page_timings", schema=S)
    op.drop_table("client_errors", schema=S)
