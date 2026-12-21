"""Characters of a book and the links between them."""

import sqlalchemy as sa
from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None

S = "app"


def _now(name: str) -> sa.Column[sa.DateTime]:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _to(table: str, column: str, target: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"{S}.{target}.id"], name=op.f(f"fk_{table}_{column}_{target}"), ondelete="CASCADE"
    )


def _text(name: str, length: int, default: str = "") -> sa.Column[str]:
    return sa.Column(name, sa.String(length), server_default=default, nullable=False)


def upgrade() -> None:
    op.create_table(
        "book_characters",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        _text("role", 120),
        _text("kind", 60),
        _text("color", 7, "#8b2938"),
        _text("description", 3000),
        _text("arc", 3000),
        _now("created_at"),
        _now("updated_at"),
        sa.CheckConstraint("char_length(name) >= 1", name=op.f("ck_book_characters_name_length")),
        _to("book_characters", "work_id", "works"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_book_characters")),
        schema=S,
    )
    op.create_index(op.f("ix_book_characters_work_id"), "book_characters", ["work_id"], schema=S)
    op.create_table(
        "character_links",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("from_id", sa.Uuid(), nullable=False),
        sa.Column("to_id", sa.Uuid(), nullable=False),
        sa.Column("relation", sa.String(120), nullable=False),
        sa.CheckConstraint("from_id <> to_id", name=op.f("ck_character_links_two_people")),
        _to("character_links", "work_id", "works"),
        _to("character_links", "from_id", "book_characters"),
        _to("character_links", "to_id", "book_characters"),
        sa.UniqueConstraint("from_id", "to_id", "relation", name=op.f("uq_character_links_from_id")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_character_links")),
        schema=S,
    )
    op.create_index(op.f("ix_character_links_work_id"), "character_links", ["work_id"], schema=S)
    op.create_index(op.f("ix_character_links_to_id"), "character_links", ["to_id"], schema=S)


def downgrade() -> None:
    op.drop_table("character_links", schema=S)
    op.drop_table("book_characters", schema=S)
