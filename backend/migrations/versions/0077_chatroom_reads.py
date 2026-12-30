"""until when a person has read each channel of the common chat

Revision ID: 0077
Revises: 0076
"""

import sqlalchemy as sa
from alembic import op

revision = "0077"
down_revision = "0076"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "chatroom_reads",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("channel", sa.String(10), nullable=False),
        sa.Column("read_until", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("user_id", "channel", name=op.f("pk_chatroom_reads")),
        sa.ForeignKeyConstraint(
            ["user_id"], [f"{S}.users.id"], name=op.f("fk_chatroom_reads_user_id"), ondelete="CASCADE"
        ),
        sa.CheckConstraint(
            "channel in ('general', 'reading', 'writing', 'offtop')", name=op.f("ck_chatroom_reads_channel")
        ),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("chatroom_reads", schema=S)
