"""The administration panel: hidden works, the days people were active, views of works, a journal that
cannot be rewritten.

Nothing earlier is filled in: there is no record of who was active or who read what before this.
"""

import sqlalchemy as sa
from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.add_column("works", sa.Column("hidden_at", sa.DateTime(timezone=True)), schema=S)
    op.add_column("works", sa.Column("hidden_reason", sa.String(500)), schema=S)
    op.add_column("works", sa.Column("hidden_by", sa.Uuid()), schema=S)
    op.create_foreign_key(
        "fk_works_hidden_by", "works", "users", ["hidden_by"], ["id"],
        source_schema=S, referent_schema=S, ondelete="SET NULL",
    )  # fmt: skip
    op.create_index("ix_works_hidden_by", "works", ["hidden_by"], schema=S)

    op.create_table(
        "activity_days",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], [f"{S}.users.id"], name="fk_activity_days_user_id", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", "day", name="pk_activity_days"),
        schema=S,
    )
    op.create_index("ix_activity_days_day", "activity_days", ["day"], schema=S)

    op.create_table(
        "work_views",
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("visitor", sa.String(32), nullable=False),
        sa.Column("user_id", sa.Uuid()),
        sa.ForeignKeyConstraint(
            ["work_id"], [f"{S}.works.id"], name="fk_work_views_work_id", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], [f"{S}.users.id"], name="fk_work_views_user_id", ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("work_id", "day", "visitor", name="pk_work_views"),
        schema=S,
    )
    op.create_index("ix_work_views_day", "work_views", ["day"], schema=S)
    op.create_index("ix_work_views_user_id", "work_views", ["user_id"], schema=S)

    op.create_index("ix_audit_log_action", "audit_log", ["action", sa.text("created_at desc")], schema=S)
    op.create_index("ix_users_created_at", "users", ["created_at"], schema=S)

    # Entries are added and read. The application never changes one; now the database refuses too.
    op.execute(
        f"""
        create function {S}.audit_log_is_final() returns trigger language plpgsql as $$
        begin
            raise exception 'audit log entries are never changed or removed';
        end $$
        """
    )
    op.execute(
        f"create trigger audit_log_final before update or delete on {S}.audit_log "
        f"for each row execute function {S}.audit_log_is_final()"
    )


def downgrade() -> None:
    op.execute(f"drop trigger audit_log_final on {S}.audit_log")
    op.execute(f"drop function {S}.audit_log_is_final()")
    op.drop_index("ix_users_created_at", "users", schema=S)
    op.drop_index("ix_audit_log_action", "audit_log", schema=S)
    op.drop_table("work_views", schema=S)
    op.drop_table("activity_days", schema=S)
    op.drop_index("ix_works_hidden_by", "works", schema=S)
    op.drop_constraint("fk_works_hidden_by", "works", schema=S, type_="foreignkey")
    op.drop_column("works", "hidden_reason", schema=S)
    op.drop_column("works", "hidden_at", schema=S)
    op.drop_column("works", "hidden_by", schema=S)
