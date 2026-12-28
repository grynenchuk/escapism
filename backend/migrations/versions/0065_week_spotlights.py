"""The author of the week and the new voice, chosen by readers. The auction sells another place.

Revision ID: 0065
Revises: 0064
"""

import sqlalchemy as sa
from alembic import op

revision = "0065"
down_revision = "0064"
branch_labels = None
depends_on = None

S = "app"
OLD = "Стань автором тижня, разів: "
NEW = "Стань автором тижня або виграй тиждень на видноті, разів: "


def upgrade() -> None:
    op.create_table(
        "week_spotlights",
        sa.Column("week", sa.Date(), nullable=False),
        sa.Column("author_id", sa.Uuid()),
        sa.Column("voice_id", sa.Uuid()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        *(
            sa.ForeignKeyConstraint(
                [column],
                [f"{S}.users.id"],
                name=op.f(f"fk_week_spotlights_{column}_users"),
                ondelete="SET NULL",
            )
            for column in ("author_id", "voice_id")
        ),
        sa.PrimaryKeyConstraint("week", name=op.f("pk_week_spotlights")),
        schema=S,
    )
    for column in ("author_id", "voice_id"):
        op.create_index(op.f(f"ix_week_spotlights_{column}"), "week_spotlights", [column], schema=S)
    _reword(OLD, NEW)


def downgrade() -> None:
    _reword(NEW, OLD)
    op.drop_table("week_spotlights", schema=S)


def _reword(before: str, after: str) -> None:
    op.execute(
        sa.text(
            f"update {S}.achievements set description = replace(description, :before, :after) "
            "where starts_with(description, :before)"
        ).bindparams(before=before, after=after)
    )
