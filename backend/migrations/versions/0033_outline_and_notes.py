"""The plot map of a book and the author's notebook."""

import sqlalchemy as sa
from alembic import op

revision = "0033"
down_revision = "0032"
branch_labels = None
depends_on = None

S = "app"


def _now(name: str) -> sa.Column[sa.DateTime]:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _to(table: str, column: str, target: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"{S}.{target}.id"], name=op.f(f"fk_{table}_{column}_{target}"), ondelete="CASCADE"
    )


def upgrade() -> None:
    op.create_table(
        "outline_nodes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("parent_id", sa.Uuid(), nullable=True),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("summary", sa.String(3000), server_default="", nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        _now("created_at"),
        sa.CheckConstraint("char_length(title) >= 1", name=op.f("ck_outline_nodes_title_length")),
        sa.CheckConstraint(
            "kind in ('part', 'chapter', 'subchapter')", name=op.f("ck_outline_nodes_known_kind")
        ),
        _to("outline_nodes", "work_id", "works"),
        _to("outline_nodes", "parent_id", "outline_nodes"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_outline_nodes")),
        schema=S,
    )
    op.create_index(op.f("ix_outline_nodes_work_id"), "outline_nodes", ["work_id"], schema=S)
    op.create_index(op.f("ix_outline_nodes_parent_id"), "outline_nodes", ["parent_id"], schema=S)
    op.create_table(
        "notes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("body", sa.Text(), server_default="", nullable=False),
        sa.Column("folder", sa.String(60), server_default="", nullable=False),
        sa.Column("pinned", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        _now("created_at"),
        _now("updated_at"),
        sa.CheckConstraint("char_length(title) >= 1", name=op.f("ck_notes_title_length")),
        _to("notes", "author_id", "users"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_notes")),
        schema=S,
    )
    op.create_index(op.f("ix_notes_author_id"), "notes", ["author_id"], schema=S)


def downgrade() -> None:
    op.drop_table("notes", schema=S)
    op.drop_table("outline_nodes", schema=S)
