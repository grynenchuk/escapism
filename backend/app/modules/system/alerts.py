"""What an administrator should know about the server: room on the disk, the services, the worker, the
queue and the errors. The worker looks every few minutes and tells the administrators when something turns
worse or recovers, not every time it looks."""

import asyncio
import shutil
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Literal

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.jobs import service as jobs
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.system import errorlog
from app.modules.users import service as users
from app.modules.users.permissions import Permission

Level = Literal["ok", "warn", "bad"]
RANK: dict[str, int] = {"ok": 0, "warn": 1, "bad": 2}

# Shares of the disk that is taken.
DISK_WARN, DISK_BAD = 0.80, 0.90
HEARTBEAT = "heartbeat:worker"
# The worker beats every minute.
SILENT = timedelta(minutes=5)
ERRORS_BAD = 20
# What has stayed wrong is said again after this.
REMIND = timedelta(hours=24)
STATE = "alerts:state"


@dataclass(frozen=True)
class Check:
    code: str
    title: str
    level: Level
    detail: str


def _gb(size: float) -> str:
    return f"{size / 1024**3:.1f} ГБ"


def disk(path: Path) -> Check:
    """The disk the uploads are kept on; in Docker the database stands on the same one."""
    usage = shutil.disk_usage(path if path.exists() else Path("/"))
    taken = 1 - usage.free / usage.total
    level: Level = "bad" if taken >= DISK_BAD else "warn" if taken >= DISK_WARN else "ok"
    detail = f"Зайнято {taken:.0%}, вільно {_gb(usage.free)} з {_gb(usage.total)}."
    return Check("disk", "Місце на диску", level, detail)


async def beat(redis: Redis) -> None:
    await redis.set(HEARTBEAT, datetime.now(UTC).isoformat(), ex=timedelta(days=7))


async def worker(redis: Redis) -> Check:
    title = "Фоновий обробник"
    seen = await redis.get(HEARTBEAT)
    if seen is None:
        return Check("worker", title, "warn", "Ще не подавав сигналу.")
    ago = datetime.now(UTC) - datetime.fromisoformat(seen.decode() if isinstance(seen, bytes) else seen)
    if ago > SILENT:
        detail = f"Мовчить {int(ago.total_seconds() // 60)} хв: листи й відкладені дії не виконуються."
        return Check("worker", title, "bad", detail)
    return Check("worker", title, "ok", "Працює.")


async def queue(session: AsyncSession) -> Check:
    _, failed = await jobs.dead(session, 1)
    detail = f"Завдань зі збоєм: {failed}." if failed else "Збоїв немає."
    return Check("jobs", "Фонові завдання", "warn" if failed else "ok", detail)


async def errors(redis: Redis) -> Check:
    count = await errorlog.recent_count(redis)
    level: Level = "bad" if count >= ERRORS_BAD else "warn" if count else "ok"
    detail = f"За останню годину: {count}." if count else "За останню годину помилок не було."
    return Check("errors", "Помилки сервера", level, detail)


async def checks(session: AsyncSession, redis: Redis, media_dir: Path) -> list[Check]:
    found = [disk(media_dir)]
    try:
        async with asyncio.timeout(3):
            found.append(await worker(redis))
            found.append(await errors(redis))
    except Exception:
        found.append(Check("redis", "Redis", "bad", "Недоступний: черга й лічильники не працюють."))
    found.append(await queue(session))
    return found


async def watch(session: AsyncSession, redis: Redis, media_dir: Path) -> None:
    """Tells the administrators of what became worse, has stayed wrong for a day, or has recovered."""
    now = datetime.now(UTC)
    admins = await users.ids_with(session, Permission.JOBS_MANAGE)
    for check in await checks(session, redis, media_dir):
        stored = await redis.hget(STATE, check.code)
        level, _, said = (stored.decode() if isinstance(stored, bytes) else stored or "ok|").partition("|")
        worse = RANK[check.level] > RANK[level]
        still = check.level != "ok" and said != "" and now - datetime.fromisoformat(said) >= REMIND
        recovered = check.level == "ok" and level != "ok"
        if worse or still or recovered:
            said = now.isoformat()
            await notify(
                session,
                admins,
                None,
                NotificationKind.SYSTEM_ALERT,
                group=f"system:{check.code}:{check.level}",
                subject=f"{check.title}: відновлено" if recovered else check.title,
                note=check.detail,
                link="/admin/system",
            )
        await redis.hset(STATE, check.code, f"{check.level}|{said}")
    await session.commit()
