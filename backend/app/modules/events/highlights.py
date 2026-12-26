"""The event of the day, of the week, of the month, or of any other period.

Administrators choose; each period has one event, and a new choice replaces the old one. Only what everyone
may see is put forward.
"""

import uuid
from calendar import monthrange
from collections.abc import Sequence
from datetime import date, timedelta

from sqlalchemy import ColumnElement, case, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.events import service as events
from app.modules.events.models import Event, EventHighlight, EventPrivacy, EventStatus, HighlightKind
from app.modules.events.schemas import HighlightCreate, HighlightOut
from app.modules.events.visibility import organizer_is_active
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require
from app.modules.wallet.rewards import ZONE, today

SHOWN = 6
LONGEST = timedelta(days=92)
AHEAD = timedelta(days=366)


def period(kind: HighlightKind, day: date, ends: date | None) -> tuple[date, date]:
    """The first and the last day of the period this day belongs to."""
    if kind is HighlightKind.WEEK:
        monday = day - timedelta(days=day.weekday())
        return monday, monday + timedelta(days=6)
    if kind is HighlightKind.MONTH:
        return day.replace(day=1), day.replace(day=monthrange(day.year, day.month)[1])
    return day, ends or day


async def _rows(
    session: AsyncSession, viewer: User | None, *where: ColumnElement[bool], limit: int
) -> list[HighlightOut]:
    order = {kind.value: place for place, kind in enumerate(HighlightKind)}
    found = (
        await session.execute(
            select(EventHighlight, Event)
            .join(Event, Event.id == EventHighlight.event_id)
            .where(*where)
            .order_by(case(order, value=EventHighlight.kind), EventHighlight.starts, EventHighlight.id)
            .limit(limit)
        )
    ).all()
    return await _out(session, viewer, [(row, event) for row, event in found])


async def _out(
    session: AsyncSession, viewer: User | None, found: Sequence[tuple[EventHighlight, Event]]
) -> list[HighlightOut]:
    views = await events.views(session, [event for _, event in found], viewer)
    return [
        HighlightOut(
            id=row.id,
            kind=HighlightKind(row.kind),
            starts=row.starts,
            ends=row.ends,
            label=row.label,
            note=row.note,
            event=view,
        )
        for (row, _), view in zip(found, views, strict=True)
    ]


async def shown(session: AsyncSession, viewer: User | None) -> list[HighlightOut]:
    """What is put forward today, for everyone."""
    return await _rows(
        session,
        viewer,
        EventHighlight.starts <= today(),
        EventHighlight.ends >= today(),
        Event.status == EventStatus.PUBLISHED,
        Event.privacy == EventPrivacy.PUBLIC,
        organizer_is_active(),
        limit=SHOWN,
    )


async def of_event(session: AsyncSession, actor: User, slug: str) -> list[HighlightOut]:
    """The present and coming periods of one event."""
    require(permissions_of(actor), Permission.EVENT_MANAGE_ANY)
    return await _rows(session, actor, Event.slug == slug, EventHighlight.ends >= today(), limit=100)


async def add(session: AsyncSession, actor: User, slug: str, body: HighlightCreate) -> HighlightOut:
    require(permissions_of(actor), Permission.EVENT_MANAGE_ANY)
    event = await events.visible(session, actor, slug)
    custom = body.kind is HighlightKind.CUSTOM
    label = body.label.strip() if custom else ""
    if custom and (not label or body.starts is None or body.ends is None):
        raise Invalid("Для свого періоду потрібні підпис, перший і останній день.", "incomplete_period")
    starts, ends = period(body.kind, body.starts or today(), body.ends if custom else None)
    if ends < starts:
        raise Invalid("Останній день не може бути раніше за перший.", "bad_period")
    if ends - starts > LONGEST:
        raise Invalid("Період може тривати щонайбільше три місяці.", "too_long")
    if ends < today():
        raise Conflict("Цей період уже минув.", "past_period")
    if starts > today() + AHEAD:
        raise Invalid("Обрати наперед можна щонайбільше на рік.", "too_far")
    if event.status != EventStatus.PUBLISHED or event.privacy != EventPrivacy.PUBLIC:
        raise Conflict("Обрати можна лише опубліковану подію, відкриту для всіх.", "not_public")
    if event.ends_at and event.ends_at.astimezone(ZONE).date() < max(starts, today()):
        raise Conflict("Подія завершиться раніше, ніж почнеться цей період.", "event_over")

    # One change at a time: two administrators choosing the same day end with one event, not an error.
    await session.execute(text("select pg_advisory_xact_lock(hashtextextended('event_highlights', 0))"))
    row = None
    if not custom:
        row = await session.scalar(
            select(EventHighlight).where(EventHighlight.kind == body.kind, EventHighlight.starts == starts)
        )
    if row is None:
        row = EventHighlight(kind=body.kind, starts=starts, ends=ends)
        session.add(row)
    row.event_id, row.label, row.note = event.id, label, body.note.strip()
    row.chosen_by, row.created_at = actor.id, func.now()
    audit.record(
        session,
        actor,
        "event.highlight",
        "event",
        event.id,
        event.title,
        kind=str(body.kind),
        starts=str(starts),
    )
    await session.commit()
    await session.refresh(row)
    return (await _out(session, actor, [(row, event)]))[0]


async def remove(session: AsyncSession, actor: User, highlight_id: uuid.UUID) -> None:
    require(permissions_of(actor), Permission.EVENT_MANAGE_ANY)
    row = await session.get(EventHighlight, highlight_id)
    if row is None:
        raise NotFound("Цього вибору вже немає.")
    event = await session.get_one(Event, row.event_id)
    audit.record(
        session,
        actor,
        "event.highlight_remove",
        "event",
        event.id,
        event.title,
        kind=row.kind,
        starts=str(row.starts),
    )
    await session.delete(row)
    await session.commit()
