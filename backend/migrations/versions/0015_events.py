"""Events, their participants, favourites and pictures."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.String(100), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("summary", sa.String(240), server_default="", nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("category", sa.String(60), server_default="", nullable=False),
        sa.Column("tags", postgresql.ARRAY(sa.String(40)), server_default=sa.text("'{}'"), nullable=False),
        sa.Column("type", sa.String(12), server_default="other", nullable=False),
        sa.Column("status", sa.String(10), server_default="draft", nullable=False),
        sa.Column("privacy", sa.String(10), server_default="public", nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("timezone", sa.String(64), server_default="Europe/Kyiv", nullable=False),
        sa.Column("format", sa.String(8), server_default="offline", nullable=False),
        sa.Column("location", sa.String(300), server_default="", nullable=False),
        sa.Column("online_url", sa.String(500), server_default="", nullable=False),
        sa.Column("organizer_id", sa.Uuid(), nullable=False),
        sa.Column("community_id", sa.Uuid(), nullable=True),
        sa.Column("capacity", sa.Integer(), nullable=True),
        sa.Column("registration_mode", sa.String(10), server_default="open", nullable=False),
        sa.Column("registration_opens_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("registration_closes_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("terms", sa.Text(), server_default="", nullable=False),
        sa.Column("price_minor", sa.Integer(), nullable=True),
        sa.Column("currency", sa.String(3), server_default="UAH", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "type in ('social', 'meetup', 'competition', 'tournament', 'hackathon', 'workshop', "
            "'conference', 'exhibition', 'educational', 'community', 'other')",
            name=op.f("ck_events_type"),
        ),
        sa.CheckConstraint(
            "status in ('draft', 'published', 'cancelled', 'archived')", name=op.f("ck_events_status")
        ),
        sa.CheckConstraint("privacy in ('public', 'unlisted', 'community')", name=op.f("ck_events_privacy")),
        sa.CheckConstraint("format in ('offline', 'online', 'hybrid')", name=op.f("ck_events_format")),
        sa.CheckConstraint(
            "registration_mode in ('open', 'approval', 'invite')", name=op.f("ck_events_registration_mode")
        ),
        sa.CheckConstraint("ends_at > starts_at", name=op.f("ck_events_ends_after_start")),
        sa.CheckConstraint(
            "registration_closes_at > registration_opens_at", name=op.f("ck_events_registration_window")
        ),
        sa.CheckConstraint(
            "status = 'draft' or (starts_at is not null and ends_at is not null)",
            name=op.f("ck_events_published_has_dates"),
        ),
        sa.CheckConstraint("capacity > 0", name=op.f("ck_events_capacity")),
        sa.CheckConstraint("price_minor >= 0", name=op.f("ck_events_price")),
        sa.ForeignKeyConstraint(
            ["organizer_id"], ["app.users.id"], name=op.f("fk_events_organizer_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["community_id"],
            ["app.communities.id"],
            name=op.f("fk_events_community_id"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_events")),
        sa.UniqueConstraint("slug", name=op.f("uq_events_slug")),
        schema=S,
    )
    op.create_index(op.f("ix_events_organizer_id"), "events", ["organizer_id"], schema=S)
    op.create_index(op.f("ix_events_community_id"), "events", ["community_id"], schema=S)
    op.create_index("ix_events_status_starts", "events", ["status", "starts_at"], schema=S)

    op.create_table(
        "event_participants",
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
        sa.Column("joined_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "status in ('going', 'waitlist', 'pending', 'invited')",
            name=op.f("ck_event_participants_status"),
        ),
        sa.ForeignKeyConstraint(
            ["event_id"], ["app.events.id"], name=op.f("fk_event_participants_event_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.id"], name=op.f("fk_event_participants_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("event_id", "user_id", name=op.f("pk_event_participants")),
        schema=S,
    )
    op.create_index("ix_event_participants_user_id", "event_participants", ["user_id"], schema=S)

    op.create_table(
        "event_favourites",
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(
            ["event_id"], ["app.events.id"], name=op.f("fk_event_favourites_event_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.id"], name=op.f("fk_event_favourites_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("event_id", "user_id", name=op.f("pk_event_favourites")),
        schema=S,
    )
    op.create_index("ix_event_favourites_user_id", "event_favourites", ["user_id"], schema=S)

    op.create_table(
        "event_images",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.Column("content_type", sa.String(20), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.CheckConstraint("kind in ('cover', 'gallery')", name=op.f("ck_event_images_kind")),
        sa.CheckConstraint(
            "content_type in ('image/jpeg', 'image/png', 'image/webp')",
            name=op.f("ck_event_images_content_type"),
        ),
        sa.ForeignKeyConstraint(
            ["event_id"], ["app.events.id"], name=op.f("fk_event_images_event_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_event_images")),
        schema=S,
    )
    op.create_index(op.f("ix_event_images_event_id"), "event_images", ["event_id"], schema=S)
    op.create_index(
        "uq_event_images_cover",
        "event_images",
        ["event_id"],
        unique=True,
        schema=S,
        postgresql_where=sa.text("kind = 'cover'"),
    )


def downgrade() -> None:
    op.drop_table("event_images", schema=S)
    op.drop_table("event_favourites", schema=S)
    op.drop_table("event_participants", schema=S)
    op.drop_table("events", schema=S)
