"""Open challenges to a duel, for anyone to answer.

Revision ID: 0064
Revises: 0063
"""

import sqlalchemy as sa
from alembic import op

revision = "0064"
down_revision = "0063"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "duel_calls",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("theme", sa.String(180), nullable=False),
        sa.Column("message", sa.String(500), nullable=False, server_default=""),
        sa.Column("writing_days", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("writing_days between 1 and 14", name=op.f("ck_duel_calls_writing_days")),
        sa.ForeignKeyConstraint(
            ["author_id"], [f"{S}.users.id"], name=op.f("fk_duel_calls_author_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_duel_calls")),
        schema=S,
    )
    op.create_index(op.f("ix_duel_calls_author_id"), "duel_calls", ["author_id"], schema=S)
    op.create_index(op.f("ix_duel_calls_expires_at"), "duel_calls", ["expires_at"], schema=S)


def downgrade() -> None:
    op.drop_table("duel_calls", schema=S)
