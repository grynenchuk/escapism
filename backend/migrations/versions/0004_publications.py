"""Start the public catalogue: categories, works, chapters and immutable snapshots."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

S = "app"

CATEGORIES = [
    ("poetry", "Поезія", 0),
    ("prose", "Проза", 1),
    ("essay", "Есеїстика", 2),
    ("criticism", "Літературна критика", 3),
    ("fanfiction", "Фанфіки", 4),
    ("literary-blog", "Книжковий або літературний блог", 5),
    ("drama", "Драматургія", 6),
    ("translation", "Переклад", 7),
    ("general", "Інше й особисті дописи", 8),
]


def upgrade() -> None:
    op.create_table(
        "categories",
        sa.Column("id", sa.String(90), nullable=False),
        sa.Column("parent_id", sa.String(90), nullable=True),
        sa.Column("slug", sa.String(90), nullable=False),
        sa.Column("label", sa.String(100), nullable=False),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.Column("seo_title", sa.String(180), server_default="", nullable=False),
        sa.Column("seo_description", sa.String(320), server_default="", nullable=False),
        sa.ForeignKeyConstraint(["parent_id"], ["app.categories.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_categories")),
        sa.UniqueConstraint("slug", name=op.f("uq_categories_slug")),
        schema=S,
    )
    op.create_index("ix_categories_parent_id", "categories", ["parent_id"], schema=S)
    op.bulk_insert(
        sa.table(
            "categories",
            sa.column("id", sa.String()),
            sa.column("parent_id", sa.String()),
            sa.column("slug", sa.String()),
            sa.column("label", sa.String()),
            sa.column("position", sa.Integer()),
            schema=S,
        ),
        [
            {"id": slug, "parent_id": None, "slug": slug, "label": label, "position": position}
            for slug, label, position in CATEGORIES
        ],
    )

    op.create_table(
        "tags",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(40), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tags")),
        sa.UniqueConstraint("name", name=op.f("uq_tags_name")),
        schema=S,
    )
    op.create_table(
        "works",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("category_id", sa.String(90), nullable=True),
        sa.Column("format", sa.String(10), server_default="post", nullable=False),
        sa.Column("status", sa.String(12), server_default="draft", nullable=False),
        sa.Column("slug", sa.String(110), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("summary", sa.String(800), server_default="", nullable=False),
        sa.Column("body", sa.Text(), server_default="", nullable=False),
        sa.Column("excerpt", sa.String(240), server_default="", nullable=False),
        sa.Column("word_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("view_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "search",
            postgresql.TSVECTOR(),
            sa.Computed(
                "setweight(to_tsvector('simple', title), 'A') || "
                "setweight(to_tsvector('simple', summary), 'B') || "
                "setweight(to_tsvector('simple', left(body, 200000)), 'C')",
                persisted=True,
            ),
            nullable=False,
        ),
        sa.CheckConstraint("format in ('post', 'article', 'book')", name=op.f("ck_works_format")),
        sa.CheckConstraint("status in ('draft', 'published')", name=op.f("ck_works_status")),
        sa.CheckConstraint(
            "status <> 'published' or published_at is not null", name=op.f("ck_works_published_has_date")
        ),
        sa.ForeignKeyConstraint(["author_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["category_id"], ["app.categories.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_works")),
        sa.UniqueConstraint("slug", name=op.f("uq_works_slug")),
        schema=S,
    )
    op.create_index("ix_works_author_id", "works", ["author_id"], schema=S)
    op.create_index("ix_works_category_id", "works", ["category_id"], schema=S)
    op.create_index("ix_works_public_feed", "works", ["status", sa.text("published_at desc")], schema=S)
    op.create_index("ix_works_search", "works", ["search"], postgresql_using="gin", schema=S)

    op.create_table(
        "work_tags",
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("tag_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["work_id"], ["app.works.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tag_id"], ["app.tags.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("work_id", "tag_id", name=op.f("pk_work_tags")),
        schema=S,
    )
    op.create_index("ix_work_tags_tag_id", "work_tags", ["tag_id"], schema=S)

    op.create_table(
        "chapters",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(180), server_default="", nullable=False),
        sa.Column("body", sa.Text(), server_default="", nullable=False),
        sa.Column("word_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("status", sa.String(10), server_default="draft", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status in ('draft', 'published')", name=op.f("ck_chapters_status")),
        sa.ForeignKeyConstraint(["work_id"], ["app.works.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chapters")),
        sa.UniqueConstraint("work_id", "position", deferrable=True, initially="DEFERRED"),
        schema=S,
    )
    op.create_index("ix_chapters_work_id", "chapters", ["work_id"], schema=S)

    op.create_table(
        "work_versions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("editor_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("summary", sa.String(800), server_default="", nullable=False),
        sa.Column("body", sa.Text(), server_default="", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["work_id"], ["app.works.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["editor_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_work_versions")),
        sa.UniqueConstraint("work_id", "number"),
        schema=S,
    )
    op.create_index("ix_work_versions_work_id", "work_versions", ["work_id"], schema=S)


def downgrade() -> None:
    op.drop_table("work_versions", schema=S)
    op.drop_index("ix_chapters_work_id", table_name="chapters", schema=S)
    op.drop_table("chapters", schema=S)
    op.drop_index("ix_work_tags_tag_id", table_name="work_tags", schema=S)
    op.drop_table("work_tags", schema=S)
    op.drop_index("ix_works_search", table_name="works", schema=S)
    op.drop_index("ix_works_public_feed", table_name="works", schema=S)
    op.drop_index("ix_works_category_id", table_name="works", schema=S)
    op.drop_index("ix_works_author_id", table_name="works", schema=S)
    op.drop_table("works", schema=S)
    op.drop_table("tags", schema=S)
    op.drop_index("ix_categories_parent_id", table_name="categories", schema=S)
    op.drop_table("categories", schema=S)
