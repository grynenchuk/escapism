# ruff: noqa
"""a view tells a card that was seen from a work that was opened; no work has fewer views than likes

Revision ID: 0097
Revises: 0096
"""

import sqlalchemy as sa
from alembic import op

revision = "0097"
down_revision = "0096"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    # Until now only an opened work left a view.
    op.add_column(
        "work_views",
        sa.Column("opened", sa.Boolean(), server_default=sa.true(), nullable=False),
        schema=S,
    )
    # Whoever liked a work has seen it. Counts that are high enough already stay as they are.
    op.execute(
        f"""
        update {S}.works as work set view_count = liked.likes
        from (select work_id, count(*) as likes from {S}.work_likes group by work_id) as liked
        where liked.work_id = work.id and work.view_count < liked.likes
        """
    )


def downgrade() -> None:
    # Without the column every view would pass for a reading. The counts of the works stay.
    op.execute(f"delete from {S}.work_views where not opened")
    op.drop_column("work_views", "opened", schema=S)
