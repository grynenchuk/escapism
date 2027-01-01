import asyncio
from typing import Any

from alembic import context
from sqlalchemy import Connection, text

import app.modules.achievements.models
import app.modules.analytics.models
import app.modules.auction.models
import app.modules.audit.models
import app.modules.auth.models
import app.modules.awards.models
import app.modules.certificates.models
import app.modules.chatroom.models
import app.modules.communities.models
import app.modules.contests.models
import app.modules.decor.models
import app.modules.discipline.models
import app.modules.duels.models
import app.modules.editorial.models
import app.modules.events.models
import app.modules.feedback.models
import app.modules.follows.models
import app.modules.jobs.models
import app.modules.media.models
import app.modules.premium.models
import app.modules.publications.models
import app.modules.reactions.models
import app.modules.referrals.models
import app.modules.shop.models
import app.modules.showcase.models
import app.modules.simulator.models
import app.modules.social.models
import app.modules.spotlight.models
import app.modules.stories.models
import app.modules.titles.models
import app.modules.users.models
import app.modules.wallet.models  # noqa: F401  (each registers its tables)
from app.core.config import get_settings
from app.infrastructure.database import SCHEMA, Base, Database


def only_ours(name: str | None, kind: str, _: Any) -> bool:
    # Autogeneration never looks at, and so never proposes changes to, the legacy tables.
    return kind != "schema" or name == SCHEMA


def migrate(connection: Connection) -> None:
    # Alembic keeps its own table in the schema, so the schema has to exist first.
    connection.execute(text(f"create schema if not exists {SCHEMA}"))
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        version_table_schema=SCHEMA,
        include_schemas=True,
        include_name=only_ours,
        compare_server_default=True,
    )
    with context.begin_transaction():
        context.run_migrations()
    connection.commit()


async def main() -> None:
    database = Database(get_settings().database_url, pool_size=1)
    try:
        async with database.engine.connect() as connection:
            await connection.run_sync(migrate)
    finally:
        await database.close()


if context.is_offline_mode():
    raise SystemExit("Offline migrations are not supported.")
asyncio.run(main())
