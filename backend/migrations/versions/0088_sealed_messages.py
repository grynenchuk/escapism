"""private messages are kept encrypted; those already written are sealed here"""

from collections.abc import Callable

import sqlalchemy as sa
from alembic import op

from app.infrastructure.sealed import SEALED, UNREADABLE, opened, seal

revision = "0088"
down_revision = "0087"
branch_labels = None
depends_on = None

S = "app"
BATCH = 500


def _limit(most: int) -> None:
    name = op.f("ck_messages_body_length")
    op.drop_constraint(name, "messages", schema=S, type_="check")
    rule = f"char_length(body) <= {most} and (body <> '' or attachment_id is not null)"
    op.create_check_constraint(name, "messages", rule, schema=S)


def _rewrite(change: Callable[[str], str], *, sealed: bool) -> None:
    held = f"body like '{SEALED}%'"
    wanted = held if sealed else f"body <> '' and not {held}"
    connection = op.get_bind()
    read = sa.text(f"select id, body from {S}.messages where {wanted} limit {BATCH}")
    write = sa.text(f"update {S}.messages set body = :body where id = :id")
    while rows := connection.execute(read).all():
        connection.execute(write, [{"id": row.id, "body": change(row.body)} for row in rows])


def upgrade() -> None:
    _limit(12000)
    _rewrite(seal, sealed=False)


def downgrade() -> None:
    # A message that cannot be opened would be replaced by the notice of it: stop instead.
    held = sa.text(f"select body from {S}.messages where body like '{SEALED}%'")
    for row in op.get_bind().execute(held):
        if opened(row.body) == UNREADABLE:
            raise RuntimeError("Some messages cannot be opened with the keys given: nothing was changed.")
    _rewrite(opened, sealed=True)
    _limit(2000)
