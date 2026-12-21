"""Community stories, stories with a picture, video or text, and which stories were seen.

Stories that exist stay as they are: personal ones that share a work.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0030"
down_revision = "0029"
branch_labels = None
depends_on = None

S = "app"
OLD_TYPES = "content_type in ('image/jpeg', 'image/png', 'image/webp')"
NEW_TYPES = "content_type in ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm')"
OLD_PURPOSES = "purpose in ('post', 'event_cover', 'event_gallery', 'community_avatar', 'community_cover')"
NEW_PURPOSES = OLD_PURPOSES[:-1] + ", 'story')"


def _checks(purposes: str, types: str) -> None:
    for name, rule in (("purpose", purposes), ("content_type", types)):
        op.drop_constraint(op.f(f"ck_media_{name}"), "media", schema=S, type_="check")
        op.create_check_constraint(op.f(f"ck_media_{name}"), "media", rule, schema=S)


def upgrade() -> None:
    _checks(NEW_PURPOSES, NEW_TYPES)
    op.alter_column("stories", "work_id", nullable=True, schema=S)
    op.add_column("stories", sa.Column("community_id", sa.Uuid()), schema=S)
    op.add_column("stories", sa.Column("media_id", sa.Uuid()), schema=S)
    op.add_column(
        "stories",
        sa.Column("texts", postgresql.JSONB(), server_default=sa.text("'[]'"), nullable=False),
        schema=S,
    )
    op.add_column(
        "stories", sa.Column("background", sa.String(10), server_default="plum", nullable=False), schema=S
    )
    op.add_column("stories", sa.Column("edited_at", sa.DateTime(timezone=True)), schema=S)
    op.create_foreign_key(
        op.f("fk_stories_community_id_communities"),
        "stories",
        "communities",
        ["community_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        op.f("fk_stories_media_id_media"),
        "stories",
        "media",
        ["media_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
    )
    op.create_check_constraint(
        op.f("ck_stories_content"),
        "stories",
        "work_id is not null or media_id is not null or jsonb_array_length(texts) > 0",
        schema=S,
    )
    op.create_index("ix_stories_community_id", "stories", ["community_id"], schema=S)
    op.create_index("uq_stories_media_id", "stories", ["media_id"], unique=True, schema=S)
    op.create_table(
        "story_views",
        sa.Column("story_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["story_id"], ["app.stories.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("story_id", "user_id"),
        schema=S,
    )
    op.create_index("ix_story_views_user_id", "story_views", ["user_id"], schema=S)


def downgrade() -> None:
    op.drop_table("story_views", schema=S)
    # The old shape holds only personal shares of a work: the rest cannot be kept.
    op.execute("delete from app.stories where work_id is null or community_id is not null")
    op.drop_index("uq_stories_media_id", table_name="stories", schema=S)
    op.drop_index("ix_stories_community_id", table_name="stories", schema=S)
    op.drop_constraint(op.f("ck_stories_content"), "stories", schema=S, type_="check")
    for column in ("edited_at", "background", "texts", "media_id", "community_id"):
        op.drop_column("stories", column, schema=S)
    op.alter_column("stories", "work_id", nullable=False, schema=S)
    op.execute("delete from app.media where purpose = 'story'")
    _checks(OLD_PURPOSES, OLD_TYPES)
