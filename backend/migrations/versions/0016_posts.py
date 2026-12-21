"""Posts in communities and events: drafts and scheduling, pictures, tags, mentions and reactions."""

import sqlalchemy as sa
from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

S = "app"
TIMES = ("published_at", "edited_at", "pinned_at")
PLACES = (("community_id", "communities"), ("event_id", "events"))


def _post_child(table: str, *columns: sa.Column | sa.Constraint, key: tuple[str, str]) -> None:
    op.create_table(
        table,
        sa.Column("post_id", sa.Uuid(), nullable=False),
        *columns,
        sa.ForeignKeyConstraint(
            ["post_id"], ["app.posts.id"], name=op.f(f"fk_{table}_post_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint(*key, name=op.f(f"pk_{table}")),
        schema=S,
    )


def upgrade() -> None:
    for column in (
        sa.Column("kind", sa.String(12), server_default="post", nullable=False),
        sa.Column("title", sa.String(180), nullable=True),
        sa.Column("status", sa.String(10), server_default="published", nullable=False),
        *(sa.Column(name, sa.DateTime(timezone=True), nullable=True) for name in TIMES),
        *(sa.Column(name, sa.Uuid(), nullable=True) for name, _ in PLACES),
        sa.Column("link_url", sa.String(500), server_default="", nullable=False),
    ):
        op.add_column("posts", column, schema=S)
    op.execute("update app.posts set published_at = created_at")
    for name, target in PLACES:
        op.create_foreign_key(
            op.f(f"fk_posts_{name}"),
            "posts",
            target,
            [name],
            ["id"],
            source_schema=S,
            referent_schema=S,
            ondelete="CASCADE",
        )
    op.drop_constraint(op.f("ck_posts_body_length"), "posts", schema=S)
    for name, condition in (
        ("body_length", "char_length(body) <= 5000"),
        ("kind", "kind in ('post', 'announcement')"),
        ("status", "status in ('draft', 'scheduled', 'published', 'hidden', 'removed')"),
        ("one_place", "num_nonnulls(community_id, event_id) <= 1"),
        ("dated", "status not in ('published', 'scheduled') or published_at is not null"),
    ):
        op.create_check_constraint(op.f(f"ck_posts_{name}"), "posts", condition, schema=S)
    op.create_index("ix_posts_published", "posts", ["published_at"], schema=S)
    op.create_index("ix_posts_community_published", "posts", ["community_id", "published_at"], schema=S)
    op.create_index("ix_posts_event_published", "posts", ["event_id", "published_at"], schema=S)

    op.add_column(
        "post_likes", sa.Column("kind", sa.String(10), server_default="like", nullable=False), schema=S
    )
    op.create_check_constraint(
        op.f("ck_post_likes_kind"),
        "post_likes",
        "kind in ('like', 'love', 'laugh', 'wow', 'support')",
        schema=S,
    )

    _post_child(
        "post_media",
        sa.Column("media_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["media_id"], ["app.media.id"], name=op.f("fk_post_media_media_id")),
        key=("post_id", "media_id"),
    )
    op.create_index("ix_post_media_media_id", "post_media", ["media_id"], schema=S)
    _post_child("post_tags", sa.Column("tag", sa.String(50), nullable=False), key=("post_id", "tag"))
    op.create_index("ix_post_tags_tag", "post_tags", ["tag"], schema=S)
    _post_child(
        "post_mentions",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.id"], name=op.f("fk_post_mentions_user_id"), ondelete="CASCADE"
        ),
        key=("post_id", "user_id"),
    )
    op.create_index("ix_post_mentions_user_id", "post_mentions", ["user_id"], schema=S)


def downgrade() -> None:
    for table in ("post_mentions", "post_tags", "post_media"):
        op.drop_table(table, schema=S)
    op.drop_constraint(op.f("ck_post_likes_kind"), "post_likes", schema=S)
    op.drop_column("post_likes", "kind", schema=S)
    # What the old shape cannot hold safely goes: private words must not become public, nor drafts appear.
    op.execute(
        "delete from app.posts where community_id is not null or event_id is not null "
        "or status <> 'published' and not (status = 'scheduled' and published_at <= now()) "
        "or char_length(body) not between 1 and 1000"
    )
    for name in ("kind", "status", "one_place", "dated", "body_length"):
        op.drop_constraint(op.f(f"ck_posts_{name}"), "posts", schema=S)
    op.create_check_constraint(
        op.f("ck_posts_body_length"), "posts", "char_length(body) between 1 and 1000", schema=S
    )
    for index in ("ix_posts_published", "ix_posts_community_published", "ix_posts_event_published"):
        op.drop_index(index, table_name="posts", schema=S)
    for column in ("kind", "title", "status", *TIMES, "community_id", "event_id", "link_url"):
        op.drop_column("posts", column, schema=S)
