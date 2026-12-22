"""a post may carry the outcome of a contest, once per community"""

import sqlalchemy as sa
from alembic import op

revision = "0046"
down_revision = "0045"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.add_column("posts", sa.Column("contest_id", sa.Uuid(), nullable=True), schema=S)
    op.create_foreign_key(
        op.f("fk_posts_contest_id_contests"),
        "posts",
        "contests",
        ["contest_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
        ondelete="SET NULL",
    )
    op.create_index(
        "uq_posts_contest_community",
        "posts",
        ["contest_id", "community_id"],
        unique=True,
        schema=S,
        postgresql_where=sa.text("contest_id is not null and status <> 'removed'"),
    )


def downgrade() -> None:
    op.drop_index("uq_posts_contest_community", "posts", schema=S)
    op.drop_constraint(op.f("fk_posts_contest_id_contests"), "posts", schema=S, type_="foreignkey")
    op.drop_column("posts", "contest_id", schema=S)
