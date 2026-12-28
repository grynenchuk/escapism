"""stakes in duels, and the text that comes with a challenge to anyone

Revision ID: 0070
Revises: 0069
"""

import sqlalchemy as sa
from alembic import op

revision = "0070"
down_revision = "0069"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.add_column("duels", sa.Column("stake", sa.Integer(), server_default="0", nullable=False), schema=S)
    op.add_column("duels", sa.Column("stake_settled_at", sa.DateTime(timezone=True)), schema=S)
    op.add_column(
        "duel_calls", sa.Column("title", sa.String(180), server_default="", nullable=False), schema=S
    )
    op.add_column("duel_calls", sa.Column("body", sa.Text(), server_default="", nullable=False), schema=S)
    op.add_column(
        "duel_calls", sa.Column("stake", sa.Integer(), server_default="0", nullable=False), schema=S
    )


def downgrade() -> None:
    for column in ("stake", "body", "title"):
        op.drop_column("duel_calls", column, schema=S)
    for column in ("stake_settled_at", "stake"):
        op.drop_column("duels", column, schema=S)
