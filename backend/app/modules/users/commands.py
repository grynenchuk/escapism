"""Account commands for the server's operator.

python -m app.modules.users.commands grant-super <email>
"""

import argparse
import asyncio

from app.core.config import get_settings
from app.infrastructure.database import Database
from app.modules.users import service
from app.modules.users.permissions import roles_of


async def grant_super(email: str) -> None:
    database = Database(get_settings().database_url, pool_size=1)
    try:
        async with database.session() as session:
            user = await service.grant_super(session, email)
            print(f"{user.email}: {', '.join(roles_of(user))}")
    finally:
        await database.close()


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.modules.users.commands")
    commands = parser.add_subparsers(dest="command", required=True)
    grant = commands.add_parser("grant-super", help="make an existing account a super administrator")
    grant.add_argument("email")
    arguments = parser.parse_args()
    if arguments.command == "grant-super":
        asyncio.run(grant_super(arguments.email))


if __name__ == "__main__":
    main()
