"""Things the test accounts have not touched yet, so there is something left to do by hand: a contest to
enter, one to vote in, events to sign up for and communities to join.

Part of `app.demo`. The reader and the test author are deliberately left out of all of it, apart from the
invitations waiting for the author's answer.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.demo_life import LINES, may_organise, picture
from app.modules.communities import service as communities
from app.modules.communities.models import Community, CommunityImageKind, CommunityPrivacy
from app.modules.communities.schemas import CommunityCreate
from app.modules.contests import service as contests
from app.modules.contests.models import Contest, ContestEntry
from app.modules.contests.schemas import Ballot, ContestCreate, EntryCreate
from app.modules.events import service as events
from app.modules.events import team
from app.modules.events.models import (
    Event,
    EventFormat,
    EventType,
    ImageKind,
    RegistrationMode,
    TeamRole,
)
from app.modules.events.schemas import EventCreate, TeamInvitation
from app.modules.users.models import User

# (title, description, takes entries or votes)
CONTESTS = [
    ("Весняна проба пера", "Подайте свій вірш чи мініатюру: прийом відкритий.", "submissions"),
    ("Нічне місто", "Прочитайте роботи й оберіть три найкращі: триває голосування.", "voting"),
]

# (title, summary, who may sign up, places, how many friends are already in)
EVENTS = [
    ("Відкрита зустріч читачів", "Записатися може кожен.", RegistrationMode.OPEN, 20, 2),
    ("Камерна майстерня", "Місця зайняті: можна стати в чергу.", RegistrationMode.OPEN, 2, 2),
    ("Клуб критиків", "Участь після схвалення організатором.", RegistrationMode.APPROVAL, 12, 1),
    ("Вечір за запрошенням", "Тестовий автор уже має запрошення.", RegistrationMode.INVITE, 10, 1),
]

# (name, summary, privacy)
COMMUNITIES = [
    ("Поетичні п’ятниці", "Вступити можна одразу.", CommunityPrivacy.PUBLIC),
    ("Кімната редакторів", "Вступ за заявкою.", CommunityPrivacy.PRIVATE),
    ("Товариство перекладачів", "Тестовий автор уже має запрошення.", CommunityPrivacy.HIDDEN),
]


async def _contests(session: AsyncSession, friends: list[User]) -> None:
    curator, writers = friends[0], friends[1:]
    for number, (title, description, stage) in enumerate(CONTESTS):
        if await session.scalar(select(Contest.id).where(Contest.title == title)) is not None:
            continue
        now = datetime.now(UTC)
        # Long terms, so there is still time to try it weeks after seeding.
        body = ContestCreate(
            title=title,
            description=f"{description}\n\nЦе тестовий конкурс.",
            submissions_open_at=now - timedelta(days=5),
            submissions_close_at=now + timedelta(days=30),
            voting_close_at=now + timedelta(days=60),
        )
        await may_organise(session, curator, writers[:5])
        slug = (await contests.create(session, curator, body)).slug
        await contests.publish(session, curator, slug)
        for at, user in enumerate(writers[:5]):
            name, text = LINES[(at + number + 2) % len(LINES)]
            await contests.add_entry(session, user, slug, EntryCreate(title=name, body=text))
        if stage != "voting":
            continue

        contest = await session.scalar(select(Contest).where(Contest.slug == slug))
        assert contest is not None
        # Test data only: submissions are closed early instead of waiting for the date.
        contest.submissions_close_at = now - timedelta(days=1)
        await session.commit()
        entries = list(
            await session.scalars(
                select(ContestEntry)
                .where(ContestEntry.contest_id == contest.id)
                .order_by(ContestEntry.created_at)
            )
        )
        for voter in writers[:3]:
            first, second, third = [entry.id for entry in entries if entry.author_id != voter.id][:3]
            await contests.vote(session, voter, slug, Ballot(first=first, second=second, third=third))


async def _events(session: AsyncSession, author: User, friends: list[User]) -> None:
    organizer, guests = friends[0], friends[1:]
    for number, (title, summary, mode, places, taken) in enumerate(EVENTS):
        if await session.scalar(select(Event.id).where(Event.title == title)) is not None:
            continue
        starts = datetime.now(UTC).replace(hour=16, minute=0, second=0, microsecond=0)
        starts += timedelta(days=35 + number)
        body = EventCreate(
            title=title,
            summary=summary,
            description=f"{summary}\n\nЦе тестова подія.",
            category="Читання",
            type=EventType.MEETUP,
            format=EventFormat.ONLINE,
            online_url="https://example.com/meeting",
            registration_mode=mode,
            starts_at=starts,
            ends_at=starts + timedelta(hours=2),
            capacity=places,
        )
        slug = (await events.create(session, organizer, body)).slug
        await events.publish(session, organizer, slug)
        await events.add_image(session, organizer, slug, ImageKind.COVER, "image/png", picture(number + 1))
        for guest in guests[:taken]:
            if mode == RegistrationMode.INVITE:
                await events.invite(session, organizer, slug, guest.profile.slug)
            await events.take_part(session, guest, slug)
        if mode == RegistrationMode.INVITE:
            await events.invite(session, organizer, slug, author.profile.slug)
        if number == 0:
            # A place in the team, waiting for the author's answer.
            invitation = TeamInvitation(user_slug=author.profile.slug, role=TeamRole.CO_ORGANIZER)
            await team.invite(session, organizer, slug, invitation)


async def _communities(session: AsyncSession, author: User, friends: list[User]) -> None:
    owner = friends[1]
    for number, (name, summary, privacy) in enumerate(COMMUNITIES):
        if await session.scalar(select(Community.id).where(Community.name == name)) is not None:
            continue
        body = CommunityCreate(
            name=name,
            summary=summary,
            description=f"{summary}\n\nЦе тестова спільнота.",
            category="Читання",
            privacy=privacy,
        )
        slug = (await communities.create(session, owner, body)).slug
        await communities.set_image(
            session, owner, slug, CommunityImageKind.COVER, "image/png", picture(number + 2, 1600, 600)
        )
        if privacy == CommunityPrivacy.HIDDEN:
            await communities.invite(session, owner, slug, author.profile.slug)


async def seed(session: AsyncSession, author: User, friends: list[User]) -> None:
    await _contests(session, friends)
    await _events(session, author, friends)
    await _communities(session, author, friends)
