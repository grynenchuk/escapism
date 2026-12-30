"""A work may be read aloud by its author. Nothing already written changes."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0081"
down_revision = "0080"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.add_column("works", sa.Column("voice_id", sa.Uuid(), nullable=True), schema=S)
    op.add_column(
        "works", sa.Column("voice", JSONB(), server_default=sa.text("'{}'"), nullable=False), schema=S
    )
    op.create_foreign_key(
        op.f("fk_works_voice_id_media"),
        "works",
        "media",
        ["voice_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
    )
    op.create_index(op.f("ix_works_voice_id"), "works", ["voice_id"], schema=S)


def downgrade() -> None:
    """The recordings stay as uploads that nothing points at, and the clean-up takes them."""
    op.drop_column("works", "voice", schema=S)
    op.drop_column("works", "voice_id", schema=S)
