"""contest judge requests: a Premium holder may offer to judge"""

from alembic import op

revision = "0044"
down_revision = "0043"
branch_labels = None
depends_on = None

NAME = "ck_contest_judges_status"
BEFORE = "status in ('invited', 'accepted', 'declined', 'removed')"
AFTER = "status in ('invited', 'accepted', 'declined', 'removed', 'requested')"


def _replace(condition: str) -> None:
    op.drop_constraint(op.f(NAME), "contest_judges", schema="app", type_="check")
    op.create_check_constraint(op.f(NAME), "contest_judges", condition, schema="app")


def upgrade() -> None:
    _replace(AFTER)


def downgrade() -> None:
    op.execute("delete from app.contest_judges where status = 'requested'")
    _replace(BEFORE)
