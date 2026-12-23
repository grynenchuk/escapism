"""pictures and voice messages in private conversations"""

import sqlalchemy as sa
from alembic import op

revision = "0051"
down_revision = "0050"
branch_labels = None
depends_on = None

S = "app"
PURPOSES = (
    "'post', 'event_cover', 'event_gallery', 'community_avatar', 'community_cover', 'story', 'profile_photo'"
)
TYPES = "'image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'"
SOUNDS = "'audio/webm', 'audio/ogg', 'audio/mp4'"


def _check(table: str, name: str, condition: str) -> None:
    op.drop_constraint(op.f(name), table, schema=S, type_="check")
    op.create_check_constraint(op.f(name), table, condition, schema=S)


def upgrade() -> None:
    _check("media", "ck_media_purpose", f"purpose in ({PURPOSES}, 'message')")
    _check("media", "ck_media_content_type", f"content_type in ({TYPES}, {SOUNDS})")
    op.add_column("messages", sa.Column("attachment_id", sa.Uuid()), schema=S)
    op.add_column("messages", sa.Column("attachment_seconds", sa.Integer()), schema=S)
    op.create_foreign_key(
        op.f("fk_messages_attachment_id_media"),
        "messages",
        "media",
        ["attachment_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
    )
    op.create_unique_constraint(op.f("uq_messages_attachment_id"), "messages", ["attachment_id"], schema=S)
    _check(
        "messages",
        "ck_messages_body_length",
        "char_length(body) <= 2000 and (body <> '' or attachment_id is not null)",
    )


def downgrade() -> None:
    # A message that was only its file cannot be kept without it.
    op.execute("delete from app.messages where body = ''")
    _check("messages", "ck_messages_body_length", "char_length(body) between 1 and 2000")
    op.drop_column("messages", "attachment_seconds", schema=S)
    op.drop_column("messages", "attachment_id", schema=S)
    op.execute(
        "delete from app.media_blobs "
        "where key in (select storage_key from app.media where purpose = 'message')"
    )
    op.execute("delete from app.media where purpose = 'message'")
    _check("media", "ck_media_content_type", f"content_type in ({TYPES})")
    _check("media", "ck_media_purpose", f"purpose in ({PURPOSES})")
