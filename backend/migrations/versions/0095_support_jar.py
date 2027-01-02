"""the Monobank jar among the ways to support the site

Revision ID: 0095
Revises: 0094
"""

import sqlalchemy as sa
from alembic import op

revision = "0095"
down_revision = "0094"
branch_labels = None
depends_on = None

S = "app"
URL = "https://send.monobank.ua/jar/7MmEGyV1Ar"


def upgrade() -> None:
    # Administrators edit the list: a jar they have added already stays as they wrote it.
    op.execute(
        sa.text(
            f"insert into {S}.support_methods (id, position, name, description, url) "
            f"select gen_random_uuid(), (select coalesce(max(position), -1) + 1 from {S}.support_methods), "
            ":name, :description, :url "
            f"where not exists (select 1 from {S}.support_methods where url = :url)"
        ).bindparams(
            sa.bindparam("name", "Банка Monobank", sa.String),
            sa.bindparam("description", "Будь-яка сума допомагає Escapism жити й розвиватися.", sa.String),
            sa.bindparam("url", URL, sa.String),
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(f"delete from {S}.support_methods where url = :url").bindparams(
            sa.bindparam("url", URL, sa.String)
        )
    )
