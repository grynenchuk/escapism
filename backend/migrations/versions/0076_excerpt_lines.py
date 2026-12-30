"""excerpts of works keep the lines of the text

Revision ID: 0076
Revises: 0075
"""

import re

import sqlalchemy as sa
from alembic import op

revision = "0076"
down_revision = "0075"
branch_labels = None
depends_on = None

S = "app"
LONGEST = 240


def with_lines(excerpt: str, body: str) -> str | None:
    """The same words as they stand in the text, or nothing where the two do not agree."""
    cut = excerpt.endswith("…")
    words = excerpt.removesuffix("…").split()
    if not words:
        return None
    found = re.match(r"\s*" + r"\s+".join(map(re.escape, words)), body)
    if found is None:
        return None
    lines = [re.sub(r"[^\S\n]+", " ", line).strip() for line in found[0].strip().splitlines()]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)) + ("…" if cut else "")
    return text if text != excerpt and len(text) <= LONGEST else None


def upgrade() -> None:
    connection = op.get_bind()
    works = connection.execute(
        # The excerpt is made of the first 220 characters; spaces may take more room in the text.
        sa.text(
            f"select id, excerpt, left(body, 4000) from {S}.works "
            "where excerpt <> '' and position(chr(10) in body) > 0"
        )
    ).all()
    changed = [
        {"id": work_id, "excerpt": text}
        for work_id, excerpt, body in works
        if (text := with_lines(excerpt, body)) is not None
    ]
    if changed:
        connection.execute(sa.text(f"update {S}.works set excerpt = :excerpt where id = :id"), changed)


def downgrade() -> None:
    op.execute(rf"update {S}.works set excerpt = regexp_replace(excerpt, '\s+', ' ', 'g')")
