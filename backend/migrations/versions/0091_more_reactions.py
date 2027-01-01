# ruff: noqa
"""five more free reactions and five more bought with Sparks

Revision ID: 0091
Revises: 0090
"""

from alembic import op

revision = "0091"
down_revision = "0090"
branch_labels = None
depends_on = None

S = "app"
OLD_FREE = "'hug', 'clap', 'kiss', 'cry', 'think', 'party', 'shy', 'sleepy'"
OLD_SOLD = "'cat', 'owl', 'snowman', 'bear', 'fireworks', 'dragon'"
POETIC = (
    "'dandelion', 'candle', 'moon', 'ripple', 'feather', 'jester', 'cup', 'leaf', "
    "'lighthouse', 'hourglass', 'comet', 'mask', 'plane', 'key', 'sprout', 'umbrella', "
    "'rose', 'raven', 'butterfly', 'lantern', 'crystal', 'phoenix'"
)
EVERYDAY = "'like', 'love', 'laugh', 'wow', 'support', 'fire', 'crown', 'sparkle', 'rofl', 'melt', 'quill'"
FREE = "'sun', 'rainbow', 'ghost', 'balloon', 'cookie'"
SOLD = "'rocket', 'fox', 'whale', 'jellyfish', 'volcano'"
POSTS = f"{EVERYDAY}, {POETIC}, {OLD_FREE}, {OLD_SOLD}"
MESSAGES = f"'like', 'fire', 'laugh', 'bravo', 'book', {POETIC}, {OLD_FREE}, {OLD_SOLD}"


def _check(table: str, values: str) -> None:
    op.drop_constraint(op.f(f"ck_{table}_kind"), table, schema=S)
    op.create_check_constraint(op.f(f"ck_{table}_kind"), table, f"kind in ({values})", schema=S)


def upgrade() -> None:
    _check("post_likes", f"{POSTS}, {FREE}, {SOLD}")
    _check("message_reactions", f"{MESSAGES}, {FREE}, {SOLD}")


def downgrade() -> None:
    for table in ("post_likes", "message_reactions", "community_message_reactions", "chatroom_reactions"):
        op.execute(f"update {S}.{table} set kind = 'like' where kind in ({FREE}, {SOLD})")
    _check("post_likes", POSTS)
    _check("message_reactions", MESSAGES)
