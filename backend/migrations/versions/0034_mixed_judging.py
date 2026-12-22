"""A contest judged by its jury and its readers together."""

from alembic import op

revision = "0034"
down_revision = "0033"
branch_labels = None
depends_on = None

S = "app"


def _check(values: str) -> None:
    op.drop_constraint(op.f("ck_contests_judging"), "contests", schema=S, type_="check")
    op.create_check_constraint(op.f("ck_contests_judging"), "contests", f"judging in ({values})", schema=S)


def upgrade() -> None:
    _check("'readers', 'jury', 'mixed'")


def downgrade() -> None:
    op.execute(f"update {S}.contests set judging = 'jury' where judging = 'mixed'")
    _check("'readers', 'jury'")
