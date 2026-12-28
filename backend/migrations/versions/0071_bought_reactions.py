"""reactions bought with Sparks

Revision ID: 0071
Revises: 0070
"""

import sqlalchemy as sa
from alembic import op

revision = "0071"
down_revision = "0070"
branch_labels = None
depends_on = None

S = "app"
ADDED = "'rose', 'raven', 'butterfly', 'lantern', 'crystal', 'phoenix'"
POETIC = (
    "'dandelion', 'candle', 'moon', 'ripple', 'feather', 'jester', 'cup', 'leaf', "
    "'lighthouse', 'hourglass', 'comet', 'mask', 'plane', 'key', 'sprout', 'umbrella'"
)
OTHERS = "'like', 'love', 'laugh', 'wow', 'support'"
PREMIUM = "'fire', 'crown', 'sparkle', 'rofl', 'melt', 'quill'"
POSTS = f"{OTHERS}, {PREMIUM}, {POETIC}"
MESSAGES = f"'like', 'fire', 'laugh', 'bravo', 'book', {POETIC}"


def _check(table: str, values: str) -> None:
    op.drop_constraint(op.f(f"ck_{table}_kind"), table, schema=S)
    op.create_check_constraint(op.f(f"ck_{table}_kind"), table, f"kind in ({values})", schema=S)


def upgrade() -> None:
    op.create_table(
        "reaction_unlocks",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("user_id", "kind", name=op.f("pk_reaction_unlocks")),
        sa.ForeignKeyConstraint(
            ["user_id"], [f"{S}.users.id"], name=op.f("fk_reaction_unlocks_user_id"), ondelete="CASCADE"
        ),
        schema=S,
    )
    _check("post_likes", f"{POSTS}, {ADDED}")
    _check("message_reactions", f"{MESSAGES}, {ADDED}")


def downgrade() -> None:
    for table in ("post_likes", "message_reactions", "community_message_reactions", "chatroom_reactions"):
        op.execute(f"update {S}.{table} set kind = 'like' where kind in ({ADDED})")
    _check("post_likes", POSTS)
    _check("message_reactions", MESSAGES)
    op.drop_table("reaction_unlocks", schema=S)
