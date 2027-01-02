"""the author of a work is told of a comment on it

Revision ID: 0096
Revises: 0094
"""

import re

from alembic import op
from sqlalchemy import text

revision = "0096"
down_revision = "0094"
branch_labels = None
depends_on = None

S = "app"
NEW_KIND = "work_comment"


def _kinds() -> list[str]:
    """The kinds allowed now. They are read, not listed here: another migration may have added its own."""
    definition = op.get_bind().scalar(
        text(
            "select pg_get_constraintdef(oid) from pg_constraint "
            "where conname = 'ck_notifications_kind' and conrelid = 'app.notifications'::regclass"
        )
    )
    return re.findall(r"'(\w+)'", definition or "")


def _replace_kinds(values: list[str]) -> None:
    name = op.f("ck_notifications_kind")
    listed = ", ".join(f"'{value}'" for value in values)
    op.drop_constraint(name, "notifications", schema=S, type_="check")
    op.create_check_constraint(name, "notifications", f"kind in ({listed})", schema=S)


def upgrade() -> None:
    _replace_kinds([*_kinds(), NEW_KIND])


def downgrade() -> None:
    op.execute(f"delete from {S}.notifications where kind = '{NEW_KIND}'")
    _replace_kinds([kind for kind in _kinds() if kind != NEW_KIND])
