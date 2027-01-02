"""Counts attempts in Redis. If Redis is unreachable, requests are let through: an outage must not lock
everyone out, and passwords are still slow to guess because of how they are hashed."""

import hashlib
import logging
from dataclasses import dataclass

from fastapi import Request
from redis.asyncio import Redis

from app.core.errors import RateLimited

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Limit:
    attempts: int
    seconds: int


LIMITS = {
    "login": (Limit(30, 900), Limit(10, 900)),  # by address of the device, then by account
    "register": (Limit(10, 3600), Limit(5, 3600)),
    "forgot": (Limit(10, 3600), Limit(3, 3600)),
    "token": (Limit(30, 3600), Limit(30, 3600)),
    "resend": (Limit(10, 3600), Limit(3, 3600)),
    "password": (Limit(20, 3600), Limit(10, 3600)),
    "comment": (Limit(120, 3600), Limit(60, 3600)),
    "upload": (Limit(60, 3600), Limit(40, 3600)),
    "pdf": (Limit(60, 3600), Limit(60, 3600)),
    "duel": (Limit(40, 3600), Limit(10, 3600)),
    "visit": (Limit(900, 3600), Limit(900, 3600)),
    "seen": (Limit(600, 3600), Limit(600, 3600)),
    "complaint": (Limit(30, 3600), Limit(10, 3600)),
    "suggestion": (Limit(20, 3600), Limit(5, 3600)),
    "mail_test": (Limit(5, 3600), Limit(5, 3600)),
    "report": (Limit(300, 3600), Limit(300, 3600)),
}


def client_address(request: Request) -> str:
    return request.client.host if request.client else "unknown"


async def check(redis: Redis, action: str, device: str, subject: str = "") -> None:
    by_device, by_subject = LIMITS[action]
    checks = [(f"device:{device}", by_device)]
    if subject:
        # Addresses are personal data; Redis gets a digest.
        digest = hashlib.sha256(subject.strip().lower().encode()).hexdigest()[:32]
        checks.append((f"subject:{digest}", by_subject))
    try:
        for key, limit in checks:
            name = f"limit:{action}:{key}"
            count = await redis.incr(name)
            if count == 1:
                await redis.expire(name, limit.seconds)
            if count > limit.attempts:
                raise RateLimited()
    except RateLimited:
        raise
    except Exception:
        logger.warning("rate limit not checked", exc_info=True, extra={"data": {"action": action}})
