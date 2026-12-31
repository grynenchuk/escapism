"""A work without a name goes by its first line instead of the words «Без назви»."""

import re

import sqlalchemy as sa
from alembic import op

revision = "0082"
down_revision = "0081"
branch_labels = None
depends_on = None

S = "app"
UNTITLED = "Без назви"
LINK = re.compile(r"\[([^\[\]\n]+)\]\([^()\s]*\)")


def _first_line(value: str, limit: int = 80) -> str:
    for line in LINK.sub(r"\1", value).splitlines():
        if re.search(r"\w", line):
            flat = re.sub(r"\s+", " ", line).strip()
            if len(flat) <= limit:
                return flat
            return flat[:limit].rsplit(" ", 1)[0].rstrip(" ,.;:—-") + "…"
    return ""


def upgrade() -> None:
    op.add_column(
        "works", sa.Column("unnamed", sa.Boolean(), server_default=sa.text("false"), nullable=False), schema=S
    )
    connection = op.get_bind()
    works = connection.execute(
        sa.text(f"select id, body from {S}.works where btrim(title) in ('', :untitled)"),
        {"untitled": UNTITLED},
    ).all()
    chapters = sa.text(f"select body from {S}.chapters where work_id = :id order by position")
    for work_id, body in works:
        texts = [body, *connection.scalars(chapters, {"id": work_id})]
        title = next(filter(None, map(_first_line, texts)), UNTITLED)
        connection.execute(
            sa.text(f"update {S}.works set title = :title, unnamed = true where id = :id"),
            {"title": title, "id": work_id},
        )


def downgrade() -> None:
    op.execute(sa.text(f"update {S}.works set title = '{UNTITLED}' where unnamed"))
    op.drop_column("works", "unnamed", schema=S)
