"""Notifications of mentions, invitations, event changes and contest results, gathered into groups, and
each person's choice of which to get."""

import sqlalchemy as sa
from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

S = "app"
ABOUT = (("community_id", "communities"), ("event_id", "events"), ("contest_id", "contests"))
OLD_KINDS = "'like', 'reply', 'follow'"
KINDS = (
    f"{OLD_KINDS}, 'mention', 'community_invite', 'event_invite', 'team_invite', "
    "'event_changed', 'event_cancelled', 'contest_results'"
)
CATEGORIES = (
    "'mentions', 'replies', 'reactions', 'follows', 'invitations', 'event_updates', 'contest_results'"
)


def _kinds(values: str, length: int, old_length: int) -> None:
    op.drop_constraint(op.f("ck_notifications_kind"), "notifications", schema=S)
    op.alter_column(
        "notifications", "kind", type_=sa.String(length), existing_type=sa.String(old_length), schema=S
    )
    op.create_check_constraint(
        op.f("ck_notifications_kind"), "notifications", f"kind in ({values})", schema=S
    )


def upgrade() -> None:
    _kinds(KINDS, 40, 12)
    for column, target in ABOUT:
        op.add_column("notifications", sa.Column(column, sa.Uuid(), nullable=True), schema=S)
        op.create_foreign_key(
            op.f(f"fk_notifications_{column}"),
            "notifications",
            target,
            [column],
            ["id"],
            source_schema=S,
            referent_schema=S,
            ondelete="CASCADE",
        )
    op.add_column("notifications", sa.Column("group_key", sa.String(80), nullable=True), schema=S)
    op.execute(
        """
        update app.notifications n set group_key = case
            when n.kind = 'follow' then 'follow'
            when n.kind = 'like' then 'like:' || n.post_id
            else 'reply:' || coalesce(
                (select p.parent_id from app.posts p where p.id = n.post_id), n.post_id)
        end
        """
    )
    op.alter_column("notifications", "group_key", nullable=False, schema=S)
    op.create_index("ix_notifications_user_group", "notifications", ["user_id", "group_key"], schema=S)

    op.create_table(
        "notification_preferences",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("category", sa.String(20), nullable=False),
        sa.Column("channel", sa.String(10), nullable=False),
        sa.Column("frequency", sa.String(10), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["app.users.id"],
            name=op.f("fk_notification_preferences_user_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", "category", "channel", name=op.f("pk_notification_preferences")),
        sa.CheckConstraint(f"category in ({CATEGORIES})", name=op.f("ck_notification_preferences_category")),
        sa.CheckConstraint("channel in ('in_app')", name=op.f("ck_notification_preferences_channel")),
        sa.CheckConstraint(
            "frequency in ('instant', 'daily', 'off')",
            name=op.f("ck_notification_preferences_frequency"),
        ),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("notification_preferences", schema=S)
    op.execute(f"delete from app.notifications where kind not in ({OLD_KINDS})")
    op.drop_index("ix_notifications_user_group", table_name="notifications", schema=S)
    for column in ("group_key", *(name for name, _ in ABOUT)):
        op.drop_column("notifications", column, schema=S)
    _kinds(OLD_KINDS, 12, 40)
