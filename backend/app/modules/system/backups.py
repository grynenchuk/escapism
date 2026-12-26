"""Copies of the database, made by an administrator: `pg_dump` in its own format, restored with
`pg_restore`. A copy holds everything, private messages and password hashes included, so only the highest
role may make or take one. Uploaded pictures are not in it."""

import asyncio
import logging
import os
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import make_url

from app.core.errors import Conflict, NotFound

logger = logging.getLogger(__name__)

# Only names given here are ever opened, so a request cannot reach another file.
NAME = re.compile(r"escapism-\d{8}-\d{6}\.dump")
TIMEOUT = 5 * 60

_running = asyncio.Lock()


@dataclass(frozen=True)
class Backup:
    name: str
    size: int
    created_at: datetime


class Failed(Conflict):
    pass


def _described(path: Path) -> Backup:
    found = path.stat()
    return Backup(path.name, found.st_size, datetime.fromtimestamp(found.st_mtime, UTC))


def listed(directory: Path) -> list[Backup]:
    """The newest first."""
    if not directory.is_dir():
        return []
    found = [_described(path) for path in directory.iterdir() if NAME.fullmatch(path.name)]
    return sorted(found, key=lambda backup: backup.name, reverse=True)


def path_of(directory: Path, name: str) -> Path:
    path = directory / name
    if not NAME.fullmatch(name) or not path.is_file():
        raise NotFound("Копію не знайдено.")
    return path


def _next(directory: Path) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    return directory / f"escapism-{datetime.now(UTC):%Y%m%d-%H%M%S}.dump"


async def create(database_url: str, directory: Path) -> Backup:
    if _running.locked():
        raise Conflict("Копія вже створюється.", "backup_running")
    async with _running:
        target = _next(directory)
        unfinished = target.with_suffix(".part")
        url = make_url(database_url)
        # The password goes in the environment: arguments are visible to everyone on the machine.
        environment = {**os.environ, "PGPASSWORD": url.password or ""}
        process = await asyncio.create_subprocess_exec(
            "pg_dump",
            "--format=custom",
            "--no-password",
            f"--host={url.host}",
            f"--port={url.port or 5432}",
            f"--username={url.username}",
            f"--file={unfinished}",
            str(url.database),
            env=environment,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            async with asyncio.timeout(TIMEOUT):
                _, complaint = await process.communicate()
            if process.returncode:
                logger.error("pg_dump failed: %s", complaint.decode(errors="replace")[-500:])
                raise Failed("Не вдалося створити копію. Подробиці в помилках сервера.", "backup_failed")
            # A copy appears under its name only when it is whole.
            unfinished.replace(target)
        except TimeoutError as error:
            process.kill()
            logger.error("pg_dump did not finish in %s seconds", TIMEOUT)
            raise Failed("Копіювання триває надто довго, його зупинено.", "backup_timeout") from error
        finally:
            unfinished.unlink(missing_ok=True)
        return _described(target)


def remove(directory: Path, name: str) -> None:
    path_of(directory, name).unlink()
