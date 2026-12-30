# ruff: noqa: SIM905
"""whoever made a story is told of its likes and comments, and whoever is answered under it

Revision ID: 0078
Revises: 0077
"""

from alembic import op

revision = "0078"
down_revision = "0077"
branch_labels = None
depends_on = None

S = "app"
OLD_KINDS = (
    "like reply follow mention community_invite event_invite team_invite event_changed event_cancelled "
    "contest_results contest_published contest_closing contest_joined contest_full contest_changed "
    "contest_cancelled contest_judge_invite contest_judging duel_challenge duel_update request_new "
    "request_approved request_rejected member_removed invite_accepted invite_declined role_changed "
    "honour_granted honour_revoked moderation moderation_lifted sparks_adjusted auction_won "
    "complaint_decided suggestion_answered editorial_new editorial_note editorial_proposal system_alert "
    "user_registered"
).split()
NEW_KINDS = ["story_like", "story_comment", "story_reply"]


def _listed(values: list[str]) -> str:
    return ", ".join(f"'{value}'" for value in values)


def _replace_kinds(values: list[str]) -> None:
    name = op.f("ck_notifications_kind")
    op.drop_constraint(name, "notifications", schema=S, type_="check")
    op.create_check_constraint(name, "notifications", f"kind in ({_listed(values)})", schema=S)


def upgrade() -> None:
    _replace_kinds(OLD_KINDS + NEW_KINDS)


def downgrade() -> None:
    op.execute(f"delete from {S}.notifications where kind in ({_listed(NEW_KINDS)})")
    _replace_kinds(OLD_KINDS)
