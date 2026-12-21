"""Communities, their members and pictures."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "communities",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.String(100), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("summary", sa.String(240), server_default="", nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("category", sa.String(60), server_default="", nullable=False),
        sa.Column("tags", postgresql.ARRAY(sa.String(40)), server_default=sa.text("'{}'"), nullable=False),
        sa.Column("rules", sa.Text(), server_default="", nullable=False),
        sa.Column("language", sa.String(12), server_default="uk", nullable=False),
        sa.Column("privacy", sa.String(10), server_default="public", nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("privacy in ('public', 'private', 'hidden')", name=op.f("ck_communities_privacy")),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["app.users.id"], name=op.f("fk_communities_owner_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_communities")),
        sa.UniqueConstraint("slug", name=op.f("uq_communities_slug")),
        schema=S,
    )
    op.create_index(op.f("ix_communities_owner_id"), "communities", ["owner_id"], schema=S)
    op.create_index("ix_communities_created", "communities", [sa.text("created_at desc")], schema=S)

    op.create_table(
        "community_members",
        sa.Column("community_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(10), server_default="member", nullable=False),
        sa.Column("status", sa.String(10), server_default="active", nullable=False),
        sa.Column("joined_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "role in ('owner', 'admin', 'moderator', 'member')", name=op.f("ck_community_members_role")
        ),
        sa.CheckConstraint(
            "status in ('active', 'pending', 'invited', 'blocked')", name=op.f("ck_community_members_status")
        ),
        sa.ForeignKeyConstraint(
            ["community_id"],
            ["app.communities.id"],
            name=op.f("fk_community_members_community_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.id"], name=op.f("fk_community_members_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("community_id", "user_id", name=op.f("pk_community_members")),
        schema=S,
    )
    op.create_index("ix_community_members_user_id", "community_members", ["user_id"], schema=S)

    op.create_table(
        "community_images",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("community_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("content_type", sa.String(20), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.CheckConstraint("kind in ('avatar', 'cover')", name=op.f("ck_community_images_kind")),
        sa.CheckConstraint(
            "content_type in ('image/jpeg', 'image/png', 'image/webp')",
            name=op.f("ck_community_images_content_type"),
        ),
        sa.ForeignKeyConstraint(
            ["community_id"],
            ["app.communities.id"],
            name=op.f("fk_community_images_community_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_community_images")),
        schema=S,
    )
    op.create_index(
        "uq_community_images_kind", "community_images", ["community_id", "kind"], unique=True, schema=S
    )


def downgrade() -> None:
    op.drop_table("community_images", schema=S)
    op.drop_table("community_members", schema=S)
    op.drop_table("communities", schema=S)
