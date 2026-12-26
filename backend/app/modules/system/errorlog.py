"""Errors the server writes to its log, gathered in Redis so that an administrator sees them without the
server's console. The same failure is one row with a count. Nothing personal is kept: messages are
scrubbed as browser errors are."""

import hashlib
import logging
import re
import traceback
from datetime import UTC, datetime, timedelta
from typing import Any

from redis import Redis
from redis.asyncio import Redis as AsyncRedis

from app.modules.analytics.diagnostics import scrubbed

KEEP = timedelta(days=14)
# The rows, by the time each was last seen.
INDEX = "errlog"
# One entry per failure, to count how many happened lately.
RECENT = "errlog:recent"
SHOWN = 30


def _row(fingerprint: str) -> str:
    return f"errlog:{fingerprint}"


def described(record: logging.LogRecord) -> tuple[str, str]:
    """What failed and where: the message with the exception's kind, and the deepest line of our own code."""
    message, place = record.getMessage(), f"{record.name}:{record.lineno}"
    if record.exc_info and record.exc_info[1] is not None:
        error = record.exc_info[1]
        message = f"{message}: {type(error).__name__}: {error}"
        frames = traceback.extract_tb(error.__traceback__)
        ours = [
            f
            for f in frames
            if "/app/" in f.filename.replace("\\", "/") and "site-packages" not in f.filename
        ]
        if frames:
            deepest = (ours or frames)[-1]
            path = deepest.filename.replace("\\", "/").split("/app/")[-1]
            place = f"{path}:{deepest.lineno}"
    return scrubbed(message, 300), place


class ErrorLog(logging.Handler):
    """Never raises and never waits long: losing a row is better than failing what is being served."""

    def __init__(self, redis: Redis):
        super().__init__(logging.ERROR)
        self.redis = redis

    def emit(self, record: logging.LogRecord) -> None:
        try:
            message, place = described(record)
            now = datetime.now(UTC)
            # Numbers differ from case to case of one failure.
            mark = hashlib.sha256(f"{place}\n{re.sub(r'[0-9]+', 'N', message)}".encode()).hexdigest()[:24]
            pipe = self.redis.pipeline(transaction=False)
            pipe.hset(_row(mark), mapping={"message": message, "place": place, "last": now.isoformat()})
            pipe.hsetnx(_row(mark), "first", now.isoformat())
            pipe.hincrby(_row(mark), "times", 1)
            pipe.expire(_row(mark), KEEP)
            pipe.zadd(INDEX, {mark: now.timestamp()})
            pipe.zremrangebyscore(INDEX, 0, (now - KEEP).timestamp())
            pipe.zadd(RECENT, {f"{mark}:{now.timestamp()}": now.timestamp()})
            pipe.zremrangebyscore(RECENT, 0, (now - timedelta(days=1)).timestamp())
            pipe.expire(RECENT, timedelta(days=1))
            pipe.execute()
        except Exception:
            self.handleError(record)

    def handleError(self, record: logging.LogRecord) -> None:
        # Redis being down is reported by its own check; a traceback per error would only bury the log.
        pass


def install(redis_url: str) -> None:
    client = Redis.from_url(redis_url, socket_connect_timeout=0.3, socket_timeout=0.3)
    logging.getLogger().addHandler(ErrorLog(client))


async def recent_count(redis: AsyncRedis, within: timedelta = timedelta(hours=1)) -> int:
    return int(await redis.zcount(RECENT, (datetime.now(UTC) - within).timestamp(), "+inf"))


def _text(value: Any) -> str:
    return value.decode() if isinstance(value, bytes) else str(value)


async def latest(redis: AsyncRedis) -> list[dict[str, Any]]:
    found = []
    for mark in await redis.zrevrange(INDEX, 0, SHOWN - 1):
        row = {_text(k): _text(v) for k, v in (await redis.hgetall(_row(_text(mark)))).items()}
        if row:
            found.append(row)
    return found


async def clear(redis: AsyncRedis) -> None:
    marks = [_row(_text(mark)) for mark in await redis.zrange(INDEX, 0, -1)]
    await redis.delete(INDEX, RECENT, *marks)
