"""Test communities and events for a developer's own computer, run after the test authors exist.

Made by the same services as real ones. Something the owner already has, by name, is left as it is.
Refuses to run anywhere but a local development or test site.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.communities import service as communities
from app.modules.communities.schemas import CommunityCreate
from app.modules.events import service as events
from app.modules.events.models import EventFormat, EventType
from app.modules.events.repository import Filters
from app.modules.events.schemas import EventCreate
from app.modules.users import service as users
from app.modules.users.seed import require_local

# (owner's address, name, summary, category)
COMMUNITIES = [
    (
        "olena.kuzmenko@example.com",
        "Вечірні читання",
        "Читаємо вголос і говоримо про прочитане.",
        "Читання",
    ),
    ("dmytro.ko@example.com", "Майстерня прози", "Розбираємо чернетки одне одного.", "Проза"),
]
# (community's number, title, summary, type, format, days from now)
EVENTS = [
    (0, "Зимові вірші вголос", "Вечір поезії біля вікна.", EventType.MEETUP, EventFormat.OFFLINE, 7),
    (
        1,
        "Як закінчити оповідання",
        "Практична зустріч про фінали.",
        EventType.WORKSHOP,
        EventFormat.ONLINE,
        14,
    ),
]


async def seed(session: AsyncSession, settings: Settings) -> tuple[int, int]:
    """Returns (communities created, events created)."""
    require_local(settings)
    made_communities = made_events = 0
    for number, (email, name, summary, category) in enumerate(COMMUNITIES):
        owner = await users.by_email(session, email)
        if owner is None:
            continue
        own, _ = await communities.listing(session, owner, q=name, category="", mine=True, limit=1, offset=0)
        if own:
            community = own[0]
        else:
            body = CommunityCreate(name=name, summary=summary, description=summary, category=category)
            community = await communities.create(session, owner, body)
            made_communities += 1
        for at, title, about, type, format, days in EVENTS:
            if at != number:
                continue
            found, _ = await events.listing(
                session,
                owner,
                filters=Filters(q=title),
                community="",
                mine=True,
                favourite=False,
                limit=1,
                offset=0,
            )
            if found:
                continue
            starts = datetime.now(UTC).replace(hour=16, minute=0, second=0, microsecond=0)
            starts += timedelta(days=days)
            online = format != EventFormat.OFFLINE
            event = await events.create(
                session,
                owner,
                EventCreate(
                    title=title,
                    summary=about,
                    description=about,
                    category=category,
                    type=type,
                    format=format,
                    location="" if online else "Львів, вул. Вірменська, 1",
                    online_url="https://example.com/meeting" if online else None,
                    community_id=community.id,
                    starts_at=starts,
                    ends_at=starts + timedelta(hours=2),
                    capacity=20,
                ),
            )
            await events.publish(session, owner, event.slug)
            made_events += 1
    return made_communities, made_events
