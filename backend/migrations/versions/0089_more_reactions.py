"""more reactions: free ones and ones bought with Sparks

Revision ID: 0089
Revises: 0088
"""

from alembic import op

revision = "0089"
down_revision = "0088"
branch_labels = None
depends_on = None

S = "app"
FREE = "'hug', 'clap', 'kiss', 'cry', 'think', 'party', 'shy', 'sleepy'"
SOLD = "'cat', 'owl', 'snowman', 'bear', 'fireworks', 'dragon'"
POETIC = (
    "'dandelion', 'candle', 'moon', 'ripple', 'feather', 'jester', 'cup', 'leaf', "
    "'lighthouse', 'hourglass', 'comet', 'mask', 'plane', 'key', 'sprout', 'umbrella', "
    "'rose', 'raven', 'butterfly', 'lantern', 'crystal', 'phoenix'"
)
EVERYDAY = "'like', 'love', 'laugh', 'wow', 'support', 'fire', 'crown', 'sparkle', 'rofl', 'melt', 'quill'"
POSTS = f"{EVERYDAY}, {POETIC}"
MESSAGES = f"'like', 'fire', 'laugh', 'bravo', 'book', {POETIC}"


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
