# ruff: noqa: SIM905
"""editors' notes and proposed versions, with the author's consent; alerts about the server"""

import sqlalchemy as sa
from alembic import op

revision = "0058"
down_revision = "0057"
branch_labels = None
depends_on = None

S = "app"
OLD_KINDS = (
    "like reply follow mention community_invite event_invite team_invite event_changed event_cancelled "
    "contest_results contest_published contest_closing contest_joined contest_full contest_changed "
    "contest_cancelled contest_judge_invite contest_judging duel_challenge duel_update request_new "
    "request_approved request_rejected member_removed invite_accepted invite_declined role_changed "
    "honour_granted honour_revoked moderation moderation_lifted sparks_adjusted auction_won "
    "complaint_decided suggestion_answered"
).split()
NEW_KINDS = "editorial_new editorial_note editorial_proposal system_alert".split()


def _listed(values: list[str]) -> str:
    return ", ".join(f"'{value}'" for value in values)


def _replace_kinds(values: list[str]) -> None:
    name = op.f("ck_notifications_kind")
    op.drop_constraint(name, "notifications", schema=S, type_="check")
    op.create_check_constraint(name, "notifications", f"kind in ({_listed(values)})", schema=S)


def _common() -> list[sa.Column]:  # type: ignore[type-arg]
    return [
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("editor_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    ]


def _keys(table: str) -> list[sa.Constraint]:
    return [
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{table}")),
        sa.ForeignKeyConstraint(
            ["work_id"], [f"{S}.works.id"], name=op.f(f"fk_{table}_work_id_works"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["editor_id"], [f"{S}.users.id"], name=op.f(f"fk_{table}_editor_id_users"), ondelete="CASCADE"
        ),
    ]


def upgrade() -> None:
    op.add_column(
        "profiles",
        sa.Column("editorial_ok", sa.Boolean(), server_default=sa.false(), nullable=False),
        schema=S,
    )
    op.create_table(
        "editorial_notes",
        *_common(),
        sa.Column("quote", sa.String(500), server_default="", nullable=False),
        sa.Column("body", sa.String(1000), nullable=False),
        *_keys("editorial_notes"),
        schema=S,
    )
    op.create_table(
        "editorial_proposals",
        *_common(),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("base_body", sa.Text(), nullable=False),
        sa.Column("comment", sa.String(1000), server_default="", nullable=False),
        sa.Column("status", sa.String(8), server_default="pending", nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "status in ('pending', 'accepted', 'declined')", name=op.f("ck_editorial_proposals_status")
        ),
        *_keys("editorial_proposals"),
        schema=S,
    )
    for table in ("editorial_notes", "editorial_proposals"):
        for column in ("work_id", "editor_id"):
            op.create_index(op.f(f"ix_{table}_{column}"), table, [column], schema=S)
    op.create_index(
        "uq_editorial_proposals_pending",
        "editorial_proposals",
        ["work_id"],
        unique=True,
        schema=S,
        postgresql_where=sa.text("status = 'pending'"),
    )
    _replace_kinds(OLD_KINDS + NEW_KINDS)


def downgrade() -> None:
    op.execute(f"delete from {S}.notifications where kind in ({_listed(NEW_KINDS)})")
    _replace_kinds(OLD_KINDS)
    op.drop_table("editorial_proposals", schema=S)
    op.drop_table("editorial_notes", schema=S)
    op.drop_column("profiles", "editorial_ok", schema=S)
