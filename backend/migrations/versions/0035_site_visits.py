"""Page visits without cookies or addresses, and how far a viewed text was read."""

import sqlalchemy as sa
from alembic import op

revision = "0035"
down_revision = "0034"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "page_visits",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("visitor", sa.String(32), nullable=False),
        sa.Column("section", sa.String(20), nullable=False),
        sa.Column("user_id", sa.Uuid()),
        sa.Column("hour", sa.SmallInteger(), nullable=False),
        sa.Column("source", sa.String(80), nullable=False),
        sa.Column("device", sa.String(10), nullable=False),
        sa.Column("browser", sa.String(16), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], [f"{S}.users.id"], name="fk_page_visits_user_id", ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("day", "visitor", "section", name="pk_page_visits"),
        schema=S,
    )
    op.create_index("ix_page_visits_user_id", "page_visits", ["user_id"], schema=S)
    for name in ("depth", "seconds"):
        op.add_column(
            "work_views", sa.Column(name, sa.Integer(), server_default="0", nullable=False), schema=S
        )


def downgrade() -> None:
    op.drop_column("work_views", "seconds", schema=S)
    op.drop_column("work_views", "depth", schema=S)
    op.drop_table("page_visits", schema=S)
