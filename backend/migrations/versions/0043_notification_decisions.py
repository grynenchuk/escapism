# ruff: noqa: SIM905
"""notifications about requests, decisions and honours

A decision may come from the platform itself (no actor), and what it was about may be gone by the time it is
read, so the name, the reason and the address are kept with the notification.
"""

import sqlalchemy as sa
from alembic import op

revision = "0043"
down_revision = "0042"
branch_labels = None
depends_on = None

S = "app"
OLD_KINDS = (
    "like reply follow mention community_invite event_invite team_invite event_changed event_cancelled "
    "contest_results contest_published contest_closing contest_joined contest_full contest_changed "
    "contest_cancelled contest_judge_invite contest_judging duel_challenge duel_update"
).split()
NEW_KINDS = (
    "request_new request_approved request_rejected member_removed invite_accepted invite_declined "
    "role_changed honour_granted honour_revoked moderation moderation_lifted sparks_adjusted auction_won"
).split()
OLD_CATEGORIES = (
    "mentions replies reactions follows invitations event_updates contest_results contest_news "
    "contest_updates judging duels"
).split()
NEW_CATEGORIES = "requests decisions honours".split()


def _replace_check(table: str, column: str, values: list[str]) -> None:
    name = op.f(f"ck_{table}_{column}")
    op.drop_constraint(name, table, schema=S, type_="check")
    listed = ", ".join(f"'{value}'" for value in values)
    op.create_check_constraint(name, table, f"{column} in ({listed})", schema=S)


def upgrade() -> None:
    op.alter_column("notifications", "actor_id", existing_type=sa.Uuid(), nullable=True, schema=S)
    for name, length in (("subject", 200), ("note", 500), ("link", 200)):
        op.add_column(
            "notifications", sa.Column(name, sa.String(length), server_default="", nullable=False), schema=S
        )
    _replace_check("notifications", "kind", OLD_KINDS + NEW_KINDS)
    _replace_check("notification_preferences", "category", OLD_CATEGORIES + NEW_CATEGORIES)


def downgrade() -> None:
    new_kinds = ", ".join(f"'{value}'" for value in NEW_KINDS)
    new_categories = ", ".join(f"'{value}'" for value in NEW_CATEGORIES)
    op.execute(f"delete from {S}.notifications where kind in ({new_kinds}) or actor_id is null")
    op.execute(f"delete from {S}.notification_preferences where category in ({new_categories})")
    _replace_check("notifications", "kind", OLD_KINDS)
    _replace_check("notification_preferences", "category", OLD_CATEGORIES)
    for name in ("link", "note", "subject"):
        op.drop_column("notifications", name, schema=S)
    op.alter_column("notifications", "actor_id", existing_type=sa.Uuid(), nullable=False, schema=S)
