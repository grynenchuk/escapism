"""The weekly author auction."""

import sqlalchemy as sa
from alembic import op

revision = "0040"
down_revision = "0039"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "auction_bids",
        sa.Column("week", sa.Date(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column(
            "bid_at", sa.DateTime(timezone=True), server_default=sa.text("clock_timestamp()"), nullable=False
        ),
        sa.CheckConstraint("amount > 0", name=op.f("ck_auction_bids_amount_positive")),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("week", "user_id", name=op.f("pk_auction_bids")),
        schema=S,
    )
    op.create_index("ix_auction_bids_user_id", "auction_bids", ["user_id"], schema=S)
    op.create_table(
        "auction_results",
        sa.Column("week", sa.Date(), nullable=False),
        sa.Column("winner_id", sa.Uuid(), nullable=True),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("settled_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["winner_id"], ["app.users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("week", name=op.f("pk_auction_results")),
        schema=S,
    )
    op.create_index("ix_auction_results_winner_id", "auction_results", ["winner_id"], schema=S)


def downgrade() -> None:
    """Bids still open lose their record; their Sparks stay in the history."""
    op.drop_table("auction_results", schema=S)
    op.drop_table("auction_bids", schema=S)
