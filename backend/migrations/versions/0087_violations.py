"""warnings and points for breaking the rules"""

import sqlalchemy as sa
from alembic import op

revision = "0087"
down_revision = "0086"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "violations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("points", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("issued_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("points between 0 and 5", name=op.f("ck_violations_points")),
        sa.ForeignKeyConstraint(
            ["user_id"], [f"{S}.users.id"], name=op.f("fk_violations_user_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["issued_by"], [f"{S}.users.id"], name=op.f("fk_violations_issued_by_users"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_violations")),
        schema=S,
    )
    op.create_index("ix_violations_user_created", "violations", ["user_id", "created_at"], schema=S)


def downgrade() -> None:
    op.drop_table("violations", schema=S)
