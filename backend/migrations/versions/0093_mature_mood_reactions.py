# ruff: noqa
"""pepper, wilted rose, black heart, wine and skull, free to everyone

Revision ID: 0093
Revises: 0092
"""

from alembic import op

revision = "0093"
down_revision = "0092"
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
ZOOMER = "'writing', 'eye', 'manicure', 'lipbite'"
NEW = "'pepper', 'wilted', 'blackheart', 'wine', 'skull'"
POSTS = f"{EVERYDAY}, {POETIC}, {OLD_FREE}, {OLD_SOLD}, {FREE}, {SOLD}, {ZOOMER}"
MESSAGES = (
    f"'like', 'fire', 'laugh', 'bravo', 'book', {POETIC}, {OLD_FREE}, {OLD_SOLD}, {FREE}, {SOLD}, {ZOOMER}"
)


def _check(table: str, values: str) -> None:
    op.drop_constraint(op.f(f"ck_{table}_kind"), table, schema=S)
    op.create_check_constraint(op.f(f"ck_{table}_kind"), table, f"kind in ({values})", schema=S)


def upgrade() -> None:
    _check("post_likes", f"{POSTS}, {NEW}")
    _check("message_reactions", f"{MESSAGES}, {NEW}")


def downgrade() -> None:
    for table in ("post_likes", "message_reactions", "community_message_reactions", "chatroom_reactions"):
        op.execute(f"update {S}.{table} set kind = 'like' where kind in ({NEW})")
    _check("post_likes", POSTS)
    _check("message_reactions", MESSAGES)
