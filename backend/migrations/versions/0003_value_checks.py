"""The database refuses roles, session end reasons, link purposes and documents the code does not know

Values are written out here on purpose: a migration describes the database as it was when written, whatever
the enums say later.
"""

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

S = "app"
CHECKS = [
    (
        "user_roles",
        "role",
        "role in ('reader', 'author', 'moderator', 'editor', 'administrator', 'super_administrator')",
    ),
    (
        "sessions",
        "revoked_reason",
        "revoked_reason is null or revoked_reason in ('logout', 'ended_by_owner', 'reuse', "
        "'password_changed', 'password_reset', 'email_claimed')",
    ),
    ("user_tokens", "purpose", "purpose in ('verify_email', 'reset_password')"),
    ("legal_consents", "document", "document in ('terms', 'privacy')"),
]


def upgrade() -> None:
    for table, name, condition in CHECKS:
        op.create_check_constraint(op.f(f"ck_{table}_{name}"), table, condition, schema=S)


def downgrade() -> None:
    for table, name, _ in CHECKS:
        op.drop_constraint(op.f(f"ck_{table}_{name}"), table, schema=S, type_="check")
