"""One store for uploaded pictures. Event and community pictures move into it."""

import sqlalchemy as sa
from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None

S = "app"
MOVED = ("event_images", "community_images")
TYPES = "content_type in ('image/jpeg', 'image/png', 'image/webp')"
PURPOSES = "'post', 'event_cover', 'event_gallery', 'community_avatar', 'community_cover'"


def upgrade() -> None:
    op.create_table(
        "media",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=True),
        sa.Column("purpose", sa.String(20), nullable=False),
        sa.Column("content_type", sa.String(20), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("storage_key", sa.String(64), nullable=False),
        sa.Column("thumb_key", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(f"purpose in ({PURPOSES})", name=op.f("ck_media_purpose")),
        sa.CheckConstraint(TYPES, name=op.f("ck_media_content_type")),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["app.users.id"], name=op.f("fk_media_owner_id"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_media")),
        schema=S,
    )
    op.create_index("ix_media_owner_created", "media", ["owner_id", "created_at"], schema=S)
    op.create_table(
        "media_blobs",
        sa.Column("key", sa.String(64), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_media_blobs")),
        schema=S,
    )

    # A moved picture keeps its id, so the addresses that were given out stay the same.
    op.execute(
        "insert into app.media (id, owner_id, purpose, content_type, size, storage_key) "
        "select i.id, e.organizer_id, 'event_' || i.kind, i.content_type, octet_length(i.data), "
        "i.id::text from app.event_images i join app.events e on e.id = i.event_id"
    )
    op.execute(
        "insert into app.media (id, owner_id, purpose, content_type, size, storage_key) "
        "select i.id, (select m.user_id from app.community_members m "
        "where m.community_id = i.community_id and m.role = 'owner' limit 1), "
        "'community_' || i.kind, i.content_type, octet_length(i.data), i.id::text "
        "from app.community_images i"
    )
    for table in MOVED:
        op.execute(f"insert into app.media_blobs (key, data) select id::text, data from app.{table}")
        op.add_column(table, sa.Column("media_id", sa.Uuid(), nullable=True), schema=S)
        op.execute(f"update app.{table} set media_id = id")
        op.alter_column(table, "media_id", nullable=False, schema=S)
        op.create_foreign_key(
            op.f(f"fk_{table}_media_id"),
            table,
            "media",
            ["media_id"],
            ["id"],
            source_schema=S,
            referent_schema=S,
        )
        op.create_index(op.f(f"ix_{table}_media_id"), table, ["media_id"], schema=S)
        op.drop_column(table, "content_type", schema=S)
        op.drop_column(table, "data", schema=S)


def downgrade() -> None:
    for table in MOVED:
        op.add_column(table, sa.Column("content_type", sa.String(20), nullable=True), schema=S)
        op.add_column(table, sa.Column("data", sa.LargeBinary(), nullable=True), schema=S)
        op.execute(
            f"update app.{table} i set content_type = m.content_type, data = b.data "
            "from app.media m join app.media_blobs b on b.key = m.storage_key where m.id = i.media_id"
        )
        for column in ("content_type", "data"):
            op.alter_column(table, column, nullable=False, schema=S)
        op.create_check_constraint(op.f(f"ck_{table}_content_type"), table, TYPES, schema=S)
        op.drop_column(table, "media_id", schema=S)
    op.drop_table("media_blobs", schema=S)
    op.drop_table("media", schema=S)
