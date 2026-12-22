"""What a member has read in each thread of a community's chat, for unread counts."""

import sqlalchemy as sa
from alembic import op

revision = "0032"
down_revision = "0031"
branch_labels = None
depends_on = None

S = "app"


def upgrade() -> None:
    op.create_table(
        "community_topic_reads",
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            [f"{S}.community_topics.id"],
            name=op.f("fk_community_topic_reads_topic_id_community_topics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            [f"{S}.users.id"],
            name=op.f("fk_community_topic_reads_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("topic_id", "user_id", name=op.f("pk_community_topic_reads")),
        schema=S,
    )
    op.create_index(
        "ix_community_topic_reads_user_id", "community_topic_reads", ["user_id"], schema=S
    )


def downgrade() -> None:
    op.drop_table("community_topic_reads", schema=S)
