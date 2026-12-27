"""The creators' mark, given by the server's operator.

python -m app.modules.titles.commands make-creator <email> [<email> ...] [--reason "..."]
"""

import argparse
import asyncio

# Loads every table: a notice about the mark refers to tables this module does not know.
import app.workers.handlers  # noqa: F401
from app.core.config import get_settings
from app.core.errors import AppError
from app.infrastructure.database import Database
from app.modules.titles import service


async def make_creators(emails: list[str], reason: str) -> None:
    database = Database(get_settings().database_url, pool_size=1)
    try:
        for email in emails:
            async with database.session() as session:
                try:
                    new = await service.make_creator(session, email, reason)
                    print(f"{email}: {'done' if new else 'already has it'}")
                except AppError as error:
                    print(f"{email}: {error.message}")
    finally:
        await database.close()


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.modules.titles.commands")
    commands = parser.add_subparsers(dest="command", required=True)
    make = commands.add_parser("make-creator", help="give the creators' mark to existing accounts")
    make.add_argument("emails", nargs="+")
    make.add_argument("--reason", default="За внесок у створення Escapism")
    arguments = parser.parse_args()
    asyncio.run(make_creators(arguments.emails, arguments.reason))


if __name__ == "__main__":
    main()
