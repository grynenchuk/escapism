"""Animated reactions for posts, comments, private messages and community chats."""

import sqlalchemy as sa
from alembic import op

revision = "0039"
down_revision = "0038"
branch_labels = None
depends_on = None

S = "app"

OLD_POST = "'like', 'love', 'laugh', 'wow', 'support', 'fire', 'crown', 'sparkle', 'rofl', 'melt', 'quill'"
OLD_MESSAGE = "'like', 'fire', 'laugh', 'bravo', 'book'"
ADDED = (
    "'dandelion', 'candle', 'moon', 'ripple', 'feather', 'jester', 'cup', 'leaf', "
    "'lighthouse', 'hourglass', 'comet', 'mask', 'plane', 'key', 'sprout', 'umbrella'"
)
CHAT_TABLES = ("message_reactions", "community_message_reactions")


def _check(table: str, values: str) -> None:
    op.drop_constraint(op.f(f"ck_{table}_kind"), table, schema=S)
    op.create_check_constraint(op.f(f"ck_{table}_kind"), table, f"kind in ({values})", schema=S)


def upgrade() -> None:
    # "lighthouse" does not fit the eight letters the chats had room for.
    for table in CHAT_TABLES:
        op.alter_column(table, "kind", type_=sa.String(10), existing_nullable=False, schema=S)
    _check("post_likes", f"{OLD_POST}, {ADDED}")
    _check("message_reactions", f"{OLD_MESSAGE}, {ADDED}")


def downgrade() -> None:
    op.execute(f"update {S}.post_likes set kind = 'like' where kind in ({ADDED})")
    for table in CHAT_TABLES:
        op.execute(f"update {S}.{table} set kind = 'like' where kind in ({ADDED})")
    _check("post_likes", OLD_POST)
    _check("message_reactions", OLD_MESSAGE)
    for table in CHAT_TABLES:
        op.alter_column(table, "kind", type_=sa.String(8), existing_nullable=False, schema=S)
