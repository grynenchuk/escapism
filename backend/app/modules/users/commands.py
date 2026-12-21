"""Account commands for the server's operator.

python -m app.modules.users.commands grant-super <email>
python -m app.modules.users.commands seed-test-accounts     (local development only)
python -m app.modules.users.commands seed-test-works        (local development only)
"""

import argparse
import asyncio

from app.core.config import get_settings
from app.core.errors import AppError
from app.infrastructure.database import Database
from app.modules.users import seed, service
from app.modules.users.permissions import roles_of


async def grant_super(email: str) -> None:
    database = Database(get_settings().database_url, pool_size=1)
    try:
        async with database.session() as session:
            user = await service.grant_super(session, email)
            print(f"{user.email}: {', '.join(roles_of(user))}")
    finally:
        await database.close()


async def seed_test_accounts() -> None:
    settings = get_settings()
    database = Database(settings.database_url, pool_size=1)
    try:
        async with database.session() as session:
            for account, new in await seed.seed(session, settings):
                state = "created" if new else "already there"
                print(f"{account.email}: {', '.join(sorted(account.roles))} ({state})")
    except AppError as error:
        raise SystemExit(error.message) from error
    finally:
        await database.close()


async def seed_test_works() -> None:
    from app.modules.events import seed as events_seed
    from app.modules.publications import seed as works_seed

    settings = get_settings()
    database = Database(settings.database_url, pool_size=1)
    try:
        async with database.session() as session:
            authors, works = await works_seed.seed(session, settings)
            print(f"authors created: {authors}, works created: {works}")
            communities, events = await events_seed.seed(session, settings)
            print(f"communities created: {communities}, events created: {events}")
    except AppError as error:
        raise SystemExit(error.message) from error
    finally:
        await database.close()


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.modules.users.commands")
    commands = parser.add_subparsers(dest="command", required=True)
    grant = commands.add_parser("grant-super", help="make an existing account a super administrator")
    grant.add_argument("email")
    commands.add_parser("seed-test-accounts", help="one account per role, on a local site only")
    commands.add_parser(
        "seed-test-works", help="test authors, works, communities and events, local site only"
    )
    arguments = parser.parse_args()
    if arguments.command == "grant-super":
        asyncio.run(grant_super(arguments.email))
    elif arguments.command == "seed-test-accounts":
        asyncio.run(seed_test_accounts())
    elif arguments.command == "seed-test-works":
        asyncio.run(seed_test_works())


if __name__ == "__main__":
    main()
