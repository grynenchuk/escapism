# ruff: noqa: SIM905
"""complaints, suggestions and the "Підтримати" page"""

import sqlalchemy as sa
from alembic import op

revision = "0045"
down_revision = "0044"
branch_labels = None
depends_on = None

S = "app"
OLD_KINDS = (
    "like reply follow mention community_invite event_invite team_invite event_changed event_cancelled "
    "contest_results contest_published contest_closing contest_joined contest_full contest_changed "
    "contest_cancelled contest_judge_invite contest_judging duel_challenge duel_update request_new "
    "request_approved request_rejected member_removed invite_accepted invite_declined role_changed "
    "honour_granted honour_revoked moderation moderation_lifted sparks_adjusted auction_won"
).split()
NEW_KINDS = "complaint_decided suggestion_answered".split()


def _listed(values: list[str]) -> str:
    return ", ".join(f"'{value}'" for value in values)


def _replace_kinds(values: list[str]) -> None:
    name = op.f("ck_notifications_kind")
    op.drop_constraint(name, "notifications", schema=S, type_="check")
    op.create_check_constraint(name, "notifications", f"kind in ({_listed(values)})", schema=S)


def _id() -> sa.Column[sa.Uuid]:
    return sa.Column("id", sa.Uuid(), nullable=False)


def _text(name: str, length: int, default: str | None = "") -> sa.Column[str]:
    return sa.Column(name, sa.String(length), server_default=default, nullable=False)


def _created(name: str = "created_at") -> sa.Column[sa.DateTime]:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _user(table: str, column: str, ondelete: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"{S}.users.id"], name=op.f(f"fk_{table}_{column}_users"), ondelete=ondelete
    )


def upgrade() -> None:
    op.create_table(
        "complaints",
        _id(),
        sa.Column("reporter_id", sa.Uuid(), nullable=False),
        sa.Column("target_type", sa.String(10), nullable=False),
        sa.Column("target_id", sa.Uuid()),
        sa.Column("target_owner_id", sa.Uuid()),
        _text("target_label", 200, None),
        _text("excerpt", 500),
        _text("link", 200),
        _text("reason", 20, None),
        _text("details", 2000),
        _text("status", 10, "new"),
        _text("answer", 500),
        sa.Column("decided_by", sa.Uuid()),
        sa.Column("decided_at", sa.DateTime(timezone=True)),
        _created(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_complaints")),
        _user("complaints", "reporter_id", "CASCADE"),
        _user("complaints", "target_owner_id", "SET NULL"),
        _user("complaints", "decided_by", "SET NULL"),
        sa.CheckConstraint(
            "target_type in ('post', 'work', 'profile', 'general')",
            name=op.f("ck_complaints_target_type"),
        ),
        sa.CheckConstraint(
            "reason in ('spam', 'abuse', 'hate', 'plagiarism', 'adult', 'illegal', 'other')",
            name=op.f("ck_complaints_reason"),
        ),
        sa.CheckConstraint(
            "status in ('new', 'reviewing', 'resolved', 'rejected')", name=op.f("ck_complaints_status")
        ),
        schema=S,
    )
    op.create_index(
        "uq_complaints_open",
        "complaints",
        ["reporter_id", "target_type", "target_id"],
        unique=True,
        schema=S,
        postgresql_where=sa.text("status in ('new', 'reviewing') and target_id is not null"),
    )
    op.create_index("ix_complaints_status_created", "complaints", ["status", "created_at"], schema=S)
    op.create_index("ix_complaints_reporter_id", "complaints", ["reporter_id"], schema=S)
    op.create_index("ix_complaints_target", "complaints", ["target_type", "target_id"], schema=S)

    op.create_table(
        "suggestions",
        _id(),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("category", sa.String(10)),
        _text("topic", 120, None),
        _text("body", 3000, None),
        _text("status", 10, "new"),
        _text("reply", 500),
        sa.Column("replied_by", sa.Uuid()),
        sa.Column("replied_at", sa.DateTime(timezone=True)),
        _created(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_suggestions")),
        _user("suggestions", "author_id", "CASCADE"),
        _user("suggestions", "replied_by", "SET NULL"),
        sa.CheckConstraint(
            "category in ('feature', 'content', 'problem', 'event', 'other')",
            name=op.f("ck_suggestions_category"),
        ),
        sa.CheckConstraint(
            "status in ('new', 'reviewing', 'accepted', 'declined', 'done')",
            name=op.f("ck_suggestions_status"),
        ),
        schema=S,
    )
    op.create_index("ix_suggestions_status_created", "suggestions", ["status", "created_at"], schema=S)
    op.create_index("ix_suggestions_author_id", "suggestions", ["author_id"], schema=S)

    op.create_table(
        "support_page",
        sa.Column("id", sa.SmallInteger(), autoincrement=False, nullable=False),
        _text("title", 120, None),
        _text("body", 5000),
        _created("updated_at"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_support_page")),
        sa.CheckConstraint("id = 1", name=op.f("ck_support_page_single")),
        schema=S,
    )
    op.create_table(
        "support_methods",
        _id(),
        sa.Column("position", sa.Integer(), nullable=False),
        _text("name", 80, None),
        _text("description", 1000),
        _text("url", 500),
        _text("details", 1000),
        sa.Column("hidden", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_support_methods")),
        schema=S,
    )
    _replace_kinds(OLD_KINDS + NEW_KINDS)


def downgrade() -> None:
    op.execute(f"delete from {S}.notifications where kind in ({_listed(NEW_KINDS)})")
    _replace_kinds(OLD_KINDS)
    for table in ("support_methods", "support_page", "suggestions", "complaints"):
        op.drop_table(table, schema=S)
