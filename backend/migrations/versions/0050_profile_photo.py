"""a picture of one's own in the profile"""

import sqlalchemy as sa
from alembic import op

revision = "0050"
down_revision = "0049"
branch_labels = None
depends_on = None

S = "app"
OLD = "'post', 'event_cover', 'event_gallery', 'community_avatar', 'community_cover', 'story'"
NAME = "ck_media_purpose"


def _purposes(values: str) -> None:
    op.drop_constraint(op.f(NAME), "media", schema=S, type_="check")
    op.create_check_constraint(op.f(NAME), "media", f"purpose in ({values})", schema=S)


def upgrade() -> None:
    _purposes(f"{OLD}, 'profile_photo'")
    op.add_column("profiles", sa.Column("photo_id", sa.Uuid()), schema=S)
    op.create_foreign_key(
        op.f("fk_profiles_photo_id_media"),
        "profiles",
        "media",
        ["photo_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_profiles_photo_id"), "profiles", ["photo_id"], schema=S)


def downgrade() -> None:
    op.drop_index(op.f("ix_profiles_photo_id"), "profiles", schema=S)
    op.drop_column("profiles", "photo_id", schema=S)
    op.execute("update app.profiles set appearance = appearance - 'photo'")
    op.execute("delete from app.media where purpose = 'profile_photo'")
    _purposes(OLD)
