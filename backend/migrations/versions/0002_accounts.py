"""Accounts: users, profiles, roles, consents, sessions, one-time tokens, audit log"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

S = "app"
NOW = sa.func.now()


def _created() -> sa.Column[sa.DateTime]:
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False)


def _updated() -> sa.Column[sa.DateTime]:
    return sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False)


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("password_hash", sa.Text(), nullable=True),
        sa.Column("google_sub", sa.String(255), nullable=True),
        sa.Column("status", sa.String(12), server_default="active", nullable=False),
        sa.Column("status_reason", sa.String(500), nullable=True),
        sa.Column("status_changed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        _created(),
        _updated(),
        sa.CheckConstraint("status in ('active', 'suspended', 'deactivated')", name=op.f("ck_users_status")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.UniqueConstraint("google_sub", name=op.f("uq_users_google_sub")),
        schema=S,
    )
    op.create_index("uq_users_email_lower", "users", [sa.text("lower(email)")], unique=True, schema=S)

    op.create_table(
        "user_roles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(30), nullable=False),
        sa.Column("granted_by", sa.Uuid(), nullable=True),
        _created(),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.id"], name=op.f("fk_user_roles_user_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["granted_by"], ["app.users.id"], name=op.f("fk_user_roles_granted_by"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("user_id", "role", name=op.f("pk_user_roles")),
        schema=S,
    )
    op.create_index("ix_user_roles_role", "user_roles", ["role"], schema=S)
    op.create_index(op.f("ix_user_roles_granted_by"), "user_roles", ["granted_by"], schema=S)

    op.create_table(
        "profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.String(90), nullable=False),
        sa.Column("alias", sa.String(60), nullable=False),
        sa.Column("is_public", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("author_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("comments_restricted_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("publishing_right", sa.String(20), nullable=True),
        sa.Column("publishing_right_granted_by", sa.Uuid(), nullable=True),
        sa.Column("publishing_right_granted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("publishing_restricted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("publishing_restriction_reason", sa.String(500), nullable=True),
        _created(),
        _updated(),
        sa.CheckConstraint(
            "publishing_right is null or publishing_right in ('existing_author', 'approved')",
            name=op.f("ck_profiles_publishing_right"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.id"], name=op.f("fk_profiles_user_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["publishing_right_granted_by"],
            ["app.users.id"],
            name=op.f("fk_profiles_publishing_right_granted_by"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_profiles")),
        sa.UniqueConstraint("slug", name=op.f("uq_profiles_slug")),
        schema=S,
    )
    op.create_index(
        op.f("ix_profiles_publishing_right_granted_by"), "profiles", ["publishing_right_granted_by"], schema=S
    )

    op.create_table(
        "legal_consents",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("document", sa.String(20), nullable=False),
        sa.Column("version", sa.String(20), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.id"], name=op.f("fk_legal_consents_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", "document", "version", name=op.f("pk_legal_consents")),
        schema=S,
    )

    op.create_table(
        "sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("refresh_hash", sa.String(64), nullable=False),
        sa.Column("previous_hash", sa.String(64), nullable=True),
        sa.Column("rotated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("user_agent", sa.String(300), server_default="", nullable=False),
        _created(),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_reason", sa.String(30), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.id"], name=op.f("fk_sessions_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sessions")),
        sa.UniqueConstraint("refresh_hash", name=op.f("uq_sessions_refresh_hash")),
        schema=S,
    )
    op.create_index(op.f("ix_sessions_user_id"), "sessions", ["user_id"], schema=S)
    op.create_index("ix_sessions_previous_hash", "sessions", ["previous_hash"], schema=S)

    op.create_table(
        "user_tokens",
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("purpose", sa.String(20), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        _created(),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.id"], name=op.f("fk_user_tokens_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("token_hash", name=op.f("pk_user_tokens")),
        schema=S,
    )
    op.create_index(op.f("ix_user_tokens_user_id"), "user_tokens", ["user_id"], schema=S)

    op.create_table(
        "audit_log",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=False), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("actor_label", sa.String(320), nullable=False),
        sa.Column("action", sa.String(60), nullable=False),
        sa.Column("target_type", sa.String(30), nullable=False),
        sa.Column("target_id", sa.String(60), nullable=False),
        sa.Column("target_label", sa.String(200), server_default="", nullable=False),
        sa.Column("details", postgresql.JSONB(), server_default=sa.text("'{}'"), nullable=False),
        _created(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_audit_log")),
        schema=S,
    )
    op.create_index("ix_audit_log_created_at", "audit_log", [sa.text("created_at desc")], schema=S)
    op.create_index("ix_audit_log_actor_id", "audit_log", ["actor_id"], schema=S)
    op.create_index("ix_audit_log_target", "audit_log", ["target_type", "target_id"], schema=S)


def downgrade() -> None:
    for table in (
        "audit_log",
        "user_tokens",
        "sessions",
        "legal_consents",
        "profiles",
        "user_roles",
        "users",
    ):
        op.drop_table(table, schema=S)
