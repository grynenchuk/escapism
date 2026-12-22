"""How the site behaves for people: errors in their browsers, the speed of pages, searches, and the time the
API takes. Nothing here says who: no account, visitor digest or address is kept."""

import hashlib
import re
from datetime import timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import Float, cast, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.analytics.models import ClientError, PageTiming, SearchTerm
from app.modules.analytics.period import Period
from app.modules.analytics.tracking import today

# Diagnostics are about the present; older rows are removed.
KEEP_DAYS = 90
# A request slower than this is worth a look.
SLOW_MS = 1000
# Milliseconds, except CLS, which is kept a thousand times larger.
METRICS = ("lcp", "inp", "cls", "ttfb")

PERSONAL = (
    (re.compile(r"[^\s@/]+@[^\s@/]+"), "…"),
    (re.compile(r"(https?://[^\s?#]+)[?#]\S*"), r"\1"),
    (re.compile(r"[A-Za-z0-9_-]{24,}"), "…"),
    (re.compile(r"\d{6,}"), "…"),
)


def scrubbed(text: str, limit: int) -> str:
    """Without what may identify a person or open something: addresses, query strings, tokens, numbers."""
    for pattern, replacement in PERSONAL:
        text = pattern.sub(replacement, text)
    return " ".join(text.split())[:limit]


def searchable(query: str) -> str:
    """The query as it is counted; empty for one too short to mean anything or that looks personal."""
    text = " ".join(query.lower().split())[:80]
    if len(text) < 2 or "@" in text or sum(sign.isdigit() for sign in text) >= 7:
        return ""
    return text


async def record_error(session: AsyncSession, message: str, source: str, section: str, browser: str) -> None:
    message, source = scrubbed(message, 300), scrubbed(source, 120)
    if not message:
        return
    mark = hashlib.sha256("\n".join((message, source, section, browser)).encode()).hexdigest()[:32]
    added = insert(ClientError).values(
        day=today(),
        fingerprint=mark,
        message=message,
        source=source,
        section=section,
        browser=browser,
    )
    await session.execute(
        added.on_conflict_do_update(
            index_elements=["day", "fingerprint"], set_={"times": ClientError.times + 1}
        )
    )


async def record_timings(session: AsyncSession, section: str, device: str, values: dict[str, int]) -> None:
    day = today()
    rows = [
        {"day": day, "section": section, "device": device, "metric": name, "value": value}
        for name, value in values.items()
    ]
    if rows:
        await session.execute(insert(PageTiming), rows)


async def record_search(session: AsyncSession, scope: str, query: str, found: bool) -> None:
    text = searchable(query)
    if not text:
        return
    missed = 0 if found else 1
    added = insert(SearchTerm).values(day=today(), scope=scope, query=text, times=1, empty=missed)
    await session.execute(
        added.on_conflict_do_update(
            index_elements=["day", "scope", "query"],
            set_={"times": SearchTerm.times + 1, "empty": SearchTerm.empty + missed},
        )
    )


async def purge(session: AsyncSession) -> None:
    before = today() - timedelta(days=KEEP_DAYS)
    for model in (ClientError, PageTiming, SearchTerm):
        await session.execute(delete(model).where(model.day < before))


# Reading


async def errors(session: AsyncSession, period: Period) -> tuple[int, list[dict[str, Any]]]:
    during = ClientError.day.between(period.start, period.end)
    total = await session.scalar(select(func.coalesce(func.sum(ClientError.times), 0)).where(during))
    times = func.sum(ClientError.times).label("times")
    rows = await session.execute(
        select(
            ClientError.message,
            ClientError.source,
            ClientError.section,
            ClientError.browser,
            times,
            func.max(ClientError.day).label("last_day"),
        )
        .where(during)
        .group_by(ClientError.message, ClientError.source, ClientError.section, ClientError.browser)
        .order_by(times.desc(), ClientError.message)
        .limit(30)
    )
    return int(total or 0), [dict(row._mapping) for row in rows]


async def speed(session: AsyncSession, period: Period, by_section: bool) -> list[dict[str, Any]]:
    """The value three quarters of loads were no worse than, as web vitals are judged."""
    p75 = func.percentile_cont(0.75).within_group(cast(PageTiming.value, Float))
    keys = [PageTiming.section, PageTiming.metric] if by_section else [PageTiming.metric]
    rows = await session.execute(
        select(*keys, p75.label("p75"), func.count().label("samples"))
        .where(PageTiming.day.between(period.start, period.end))
        .group_by(*keys)
        .order_by(*keys)
    )
    return [{**row._mapping, "p75": round(row.p75)} for row in rows]


async def searches(session: AsyncSession, period: Period, missed: bool) -> list[dict[str, Any]]:
    times = func.sum(SearchTerm.times).label("times")
    empty = func.sum(SearchTerm.empty).label("empty")
    query = (
        select(SearchTerm.scope, SearchTerm.query, times, empty)
        .where(SearchTerm.day.between(period.start, period.end))
        .group_by(SearchTerm.scope, SearchTerm.query)
    )
    if missed:
        query = query.having(empty > 0).order_by(empty.desc(), SearchTerm.query)
    else:
        query = query.order_by(times.desc(), SearchTerm.query)
    return [dict(row._mapping) for row in await session.execute(query.limit(30))]


# The time the API takes: counters in Redis, a hash per day, so a request costs no database write.


async def count_request(redis: Redis, route: str, ms: float, status: int) -> None:
    key = f"api:{today().isoformat()}"
    pipe = redis.pipeline(transaction=False)
    pipe.hincrby(key, f"{route}|n", 1)
    pipe.hincrby(key, f"{route}|ms", round(ms))
    if ms >= SLOW_MS:
        pipe.hincrby(key, f"{route}|slow", 1)
    if status >= 500:
        pipe.hincrby(key, f"{route}|failed", 1)
    pipe.expire(key, KEEP_DAYS * 86400)
    await pipe.execute()


async def requests(redis: Redis, period: Period) -> list[dict[str, Any]]:
    start = max(period.start, today() - timedelta(days=KEEP_DAYS))
    pipe = redis.pipeline(transaction=False)
    for offset in range((period.end - start).days + 1):
        pipe.hgetall(f"api:{(start + timedelta(days=offset)).isoformat()}")
    totals: dict[str, dict[str, int]] = {}
    for day in await pipe.execute():
        for field, value in day.items():
            route, _, name = (field.decode() if isinstance(field, bytes) else field).rpartition("|")
            found = totals.setdefault(route, {"n": 0, "ms": 0, "slow": 0, "failed": 0})
            found[name] += int(value)
    rows = [
        {
            "route": route,
            "calls": found["n"],
            "average_ms": round(found["ms"] / found["n"]),
            "slow": found["slow"],
            "failed": found["failed"],
        }
        for route, found in totals.items()
        if found["n"]
    ]
    # By the time spent in all: what is both slow and often asked comes first.
    spent = {route: found["ms"] for route, found in totals.items()}
    rows.sort(key=lambda row: (-spent[str(row["route"])], str(row["route"])))
    return rows[:30]
