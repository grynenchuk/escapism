"""the work of the day and of the week, and the editors' marks on works"""

import sqlalchemy as sa
from alembic import op

revision = "0054"
down_revision = "0053"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "showcase_picks",
        sa.Column("kind", sa.String(8), nullable=False),
        sa.Column("starts", sa.Date(), nullable=False),
        sa.Column("work_id", sa.Uuid()),
        sa.Column("work_title", sa.String(180), server_default="", nullable=False),
        sa.Column("author", sa.String(180), server_default="", nullable=False),
        sa.Column("source", sa.String(10), nullable=False),
        sa.Column("chosen_by", sa.Uuid()),
        sa.Column("reason", sa.String(500), server_default="", nullable=False),
        *(
            sa.Column(name, sa.Integer(), server_default="0", nullable=False)
            for name in ("people", "likes", "comments", "saves", "reposts")
        ),
        sa.Column("score", sa.Float(), server_default="0", nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("kind", "starts", name=op.f("pk_showcase_picks")),
        sa.ForeignKeyConstraint(
            ["work_id"], [f"{S}.works.id"], name=op.f("fk_showcase_picks_work_id_works"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["chosen_by"],
            [f"{S}.users.id"],
            name=op.f("fk_showcase_picks_chosen_by_users"),
            ondelete="SET NULL",
        ),
        sa.CheckConstraint("kind in ('day', 'week')", name=op.f("ck_showcase_picks_kind")),
        sa.CheckConstraint("source in ('readers', 'editor')", name=op.f("ck_showcase_picks_source")),
        schema=S,
    )
    op.create_index("uq_showcase_picks_work", "showcase_picks", ["work_id", "kind"], unique=True, schema=S)
    op.create_index("ix_showcase_picks_chosen_by", "showcase_picks", ["chosen_by"], schema=S)
    op.create_table(
        "showcase_marks",
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("marked_by", sa.Uuid()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("work_id", name=op.f("pk_showcase_marks")),
        sa.ForeignKeyConstraint(
            ["work_id"], [f"{S}.works.id"], name=op.f("fk_showcase_marks_work_id_works"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["marked_by"],
            [f"{S}.users.id"],
            name=op.f("fk_showcase_marks_marked_by_users"),
            ondelete="SET NULL",
        ),
        sa.CheckConstraint("kind in ('chosen', 'excluded')", name=op.f("ck_showcase_marks_kind")),
        schema=S,
    )
    op.create_index("ix_showcase_marks_marked_by", "showcase_marks", ["marked_by"], schema=S)


def downgrade() -> None:
    op.drop_table("showcase_marks", schema=S)
    op.drop_table("showcase_picks", schema=S)
