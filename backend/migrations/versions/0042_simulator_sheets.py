"""simulator sheets"""

import sqlalchemy as sa
from alembic import op

revision = "0042"
down_revision = "0041"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "sim_works", sa.Column("sheet", sa.String(length=12), server_default="", nullable=False), schema="app"
    )
    op.create_check_constraint(
        op.f("ck_sim_works_sheet_known"),
        "sim_works",
        "sheet = '' or sheet in ('rain', 'letter', 'silence', 'train', 'herbarium')",
        schema="app",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_sim_works_sheet_known"), "sim_works", schema="app", type_="check")
    op.drop_column("sim_works", "sheet", schema="app")
