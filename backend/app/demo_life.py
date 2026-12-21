"""Test communities, events, contests and posts between the test accounts, with placeholder pictures.

Part of `app.demo`: run on a developer's own computer only. Everything is looked up by its name first, so
running it again adds only what is missing.
"""

import io
import uuid
from datetime import UTC, datetime, timedelta

from PIL import Image, ImageDraw
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.communities import service as communities
from app.modules.communities.models import Community, CommunityImage, CommunityImageKind
from app.modules.communities.schemas import CommunityCreate
from app.modules.contests import service as contests
from app.modules.contests.models import Contest, ContestEntry, ContestQualification
from app.modules.contests.repository import ContestRepository
from app.modules.contests.schemas import Ballot, ConfirmResults, ContestCreate, EntryCreate
from app.modules.events import service as events
from app.modules.events import team
from app.modules.events.models import (
    Event,
    EventFormat,
    EventImage,
    EventType,
    ImageKind,
    TeamRole,
)
from app.modules.events.schemas import EventCreate, TeamInvitation
from app.modules.follows import service as follows
from app.modules.media import service as media
from app.modules.publications import covers
from app.modules.publications.models import Work
from app.modules.social import posts
from app.modules.social.models import Post, PostKind, ReactionKind
from app.modules.social.schemas import PostCreate
from app.modules.users.models import User

Colour = tuple[int, int, int]

PALETTE: list[tuple[Colour, Colour]] = [
    ((43, 45, 92), (214, 112, 92)),
    ((16, 76, 84), (232, 190, 120)),
    ((74, 34, 74), (232, 150, 160)),
    ((24, 56, 40), (190, 205, 140)),
    ((92, 40, 32), (240, 180, 90)),
    ((30, 40, 66), (130, 176, 210)),
]

# (name, summary, category, tags, rules)
COMMUNITIES = [
    ("Вечірні читання", "Читаємо вголос і говоримо про прочитане.", "Читання", ["читання"], "Без спойлерів."),
    (
        "Майстерня прози",
        "Розбираємо чернетки одне одного.",
        "Проза",
        ["проза"],
        "Критикуємо текст, не людину.",
    ),
    ("Клуб верлібру", "Поезія без рими, але з серцем.", "Поезія", ["поезія"], "Один вірш на тиждень."),
    ("Світотворці", "Фентезі, міфи й вигадані мапи.", "Фентезі", ["фентезі"], "Ділимося мапами й легендами."),
]

# (title, summary, type, format, days from now, community's number)
EVENTS = [
    ("Зимові вірші вголос", "Вечір поезії біля вікна.", EventType.MEETUP, EventFormat.OFFLINE, 7, 0),
    (
        "Як закінчити оповідання",
        "Практична зустріч про фінали.",
        EventType.WORKSHOP,
        EventFormat.ONLINE,
        14,
        1,
    ),
    ("Відкритий мікрофон верлібру", "Читають усі охочі.", EventType.MEETUP, EventFormat.HYBRID, 3, 2),
    (
        "Мапа як початок роману",
        "Малюємо світ і пишемо перший абзац.",
        EventType.WORKSHOP,
        EventFormat.ONLINE,
        21,
        3,
    ),
    ("Обмін книжками", "Принесіть книжку, заберіть іншу.", EventType.OTHER, EventFormat.OFFLINE, 30, 0),
]

LINES = [
    ("Перший сніг", "Сніг лягає на підвіконня,\nначе лист без адреси."),
    ("Ліхтар", "Один ліхтар на всю вулицю,\nі того досить, щоб повернутися."),
    ("Чай", "Чашка холоне поволі.\nЯ все ще чекаю на твоє слово."),
    ("Потяг", "За вікном біжать поля,\nа думка стоїть на станції."),
    ("Мапа", "Я малюю річку там,\nде її не вистачає."),
]


def picture(number: int, width: int = 1600, height: int = 900) -> bytes:
    """A plain generated placeholder: a gradient with a moon over a hill."""
    top, bottom = PALETTE[number % len(PALETTE)]
    image = Image.new("RGB", (width, height))
    draw = ImageDraw.Draw(image)
    for y in range(height):
        mix = y / (height - 1)
        colour = tuple(round(a + (b - a) * mix) for a, b in zip(top, bottom, strict=True))
        draw.line([(0, y), (width - 1, y)], fill=colour)
    size = min(width, height)
    left = width * (0.55 + 0.05 * (number % 4))
    draw.ellipse([left, height * 0.15, left + size * 0.22, height * 0.15 + size * 0.22], fill=(245, 233, 200))
    draw.ellipse([-width * 0.3, height * 0.72, width * 1.2, height * 1.7], fill=(24, 22, 30))
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


async def _covers(session: AsyncSession, people: list[User], settings: Settings) -> None:
    """A cover for every test work that has none."""
    by_id = {user.id: user for user in people}
    rows = list(await session.scalars(select(Work).where(Work.cover.is_(None)).order_by(Work.slug)))
    for number, work in enumerate(rows):
        if owner := by_id.get(work.author_id):
            await covers.put(session, owner, work.id, picture(number, 800, 1200), settings.media_dir)


async def _communities(session: AsyncSession, owners: list[User], everyone: list[User]) -> list[Community]:
    made = []
    for number, (name, summary, category, tags, rules) in enumerate(COMMUNITIES):
        community = await session.scalar(select(Community).where(Community.name == name))
        if community is None:
            body = CommunityCreate(
                name=name,
                summary=summary,
                description=f"{summary}\n\nЦе тестова спільнота з прикладом опису.",
                category=category,
                tags=tags,
                rules=rules,
            )
            await communities.create(session, owners[number], body)
            community = await session.scalar(select(Community).where(Community.name == name))
        assert community is not None
        owner = next(user for user in everyone if user.id == community.owner_id)
        for user in everyone:
            if user.id != owner.id:
                await communities.join(session, user, community.slug)
        for at, kind in enumerate(CommunityImageKind):
            found = await session.scalar(
                select(CommunityImage.id).where(
                    CommunityImage.community_id == community.id, CommunityImage.kind == kind
                )
            )
            if found is None:
                size = (512, 512) if kind == CommunityImageKind.AVATAR else (1600, 600)
                await communities.set_image(
                    session, owner, community.slug, kind, "image/png", picture(number + at, *size)
                )
        made.append(community)
    return made


async def _events(session: AsyncSession, groups: list[Community], everyone: list[User]) -> list[Event]:
    made = []
    for number, (title, summary, type, format, days, group) in enumerate(EVENTS):
        community = groups[group]
        owner = next(user for user in everyone if user.id == community.owner_id)
        event = await session.scalar(select(Event).where(Event.title == title))
        if event is None:
            starts = datetime.now(UTC).replace(hour=16, minute=0, second=0, microsecond=0)
            starts += timedelta(days=days)
            body = EventCreate(
                title=title,
                summary=summary,
                description=f"{summary}\n\nЦе тестова подія з прикладом опису й програми.",
                category=community.category,
                type=type,
                format=format,
                location="" if format == EventFormat.ONLINE else "Львів, вул. Вірменська, 1",
                online_url=None if format == EventFormat.OFFLINE else "https://example.com/meeting",
                community_id=community.id,
                starts_at=starts,
                ends_at=starts + timedelta(hours=2),
                capacity=20,
            )
            created = await events.create(session, owner, body)
            await events.publish(session, owner, created.slug)
            event = await session.scalar(select(Event).where(Event.title == title))
        assert event is not None
        owner = next(user for user in everyone if user.id == event.organizer_id)
        guests = [user for user in everyone if user.id != owner.id]
        for user in guests[: 3 + number]:
            await events.take_part(session, user, event.slug)
        await events.add_favourite(session, guests[0], event.slug)
        pictures = set(await session.scalars(select(EventImage.kind).where(EventImage.event_id == event.id)))
        if ImageKind.COVER not in pictures:
            await events.add_image(session, owner, event.slug, ImageKind.COVER, "image/png", picture(number))
        if ImageKind.GALLERY not in pictures:
            for extra in (2, 4):
                await events.add_image(
                    session, owner, event.slug, ImageKind.GALLERY, "image/png", picture(number + extra)
                )
        if not await team.members(session, owner, event.slug):
            # A test author: only public profiles can be found by their address.
            helper = next(user for user in everyone[2:] if user.id != owner.id)
            invitation = TeamInvitation(user_slug=helper.profile.slug, role=TeamRole.MODERATOR)
            await team.invite(session, owner, event.slug, invitation)
            await team.answer(session, helper, event.slug, TeamRole.MODERATOR, True)
        made.append(event)
    return made


# (title, description, stage)
CONTESTS = [
    ("Зимовий верлібр", "Вірші без рими про зиму. Прийом творів триває.", "submissions"),
    ("Одне місто", "Мініатюри про місто, яке ви любите. Триває голосування.", "voting"),
    ("Осінні листи", "Конкурс листів, яких не надіслали. Переможців визначено.", "finished"),
]


async def may_organise(session: AsyncSession, curator: User, entrants: list[User]) -> None:
    """What the rules ask for a followers' contest: a confirmed organiser, and entrants who follow."""
    repository = ContestRepository(session)
    if await repository.organizer_level(curator.id) is None:
        session.add(
            ContestQualification(
                user_id=curator.id,
                kind="organizer",
                level="senior",
                status="active",
                message="",
                note="Тестові дані",
            )
        )
        await session.commit()
    for user in entrants:
        if user.id != curator.id:
            await follows.follow(session, user, curator.profile.slug)


async def _contests(session: AsyncSession, curator: User, authors: list[User], voters: list[User]) -> None:
    for number, (title, description, stage) in enumerate(CONTESTS):
        if await session.scalar(select(Contest.id).where(Contest.title == title)) is not None:
            continue
        now = datetime.now(UTC)
        body = ContestCreate(
            title=title,
            description=f"{description}\n\nЦе тестовий конкурс.",
            submissions_open_at=now - timedelta(days=10),
            submissions_close_at=now + timedelta(days=5 + number),
            voting_close_at=now + timedelta(days=12 + number),
        )
        await may_organise(session, curator, authors[:5])
        slug = (await contests.create(session, curator, body)).slug
        await contests.publish(session, curator, slug)
        for at, user in enumerate(authors[:5]):
            name, text = LINES[(at + number) % len(LINES)]
            await contests.add_entry(session, user, slug, EntryCreate(title=name, body=text))
        if stage == "submissions":
            continue

        contest = await session.scalar(select(Contest).where(Contest.slug == slug))
        assert contest is not None
        # Test data only: the dates are moved back instead of waiting for them.
        contest.submissions_close_at = now - timedelta(days=3)
        await session.commit()
        entries = list(
            await session.scalars(
                select(ContestEntry)
                .where(ContestEntry.contest_id == contest.id)
                .order_by(ContestEntry.created_at)
            )
        )
        for at, voter in enumerate(voters):
            others: list[uuid.UUID] = [entry.id for entry in entries if entry.author_id != voter.id]
            # Most readers favour the first entry, so the finished contest has a clear winner.
            start = 0 if at < len(voters) - 2 else 1
            first, second, third = others[start : start + 3]
            await contests.vote(session, voter, slug, Ballot(first=first, second=second, third=third))
        if stage == "finished":
            contest = await session.scalar(select(Contest).where(Contest.slug == slug))
            assert contest is not None
            contest.voting_close_at = now - timedelta(days=1)
            await session.commit()
            await contests.close_voting(session, contest.id)
            await session.commit()
            proposed = await contests.decisions(session, curator, slug)
            if proposed.decisions:
                confirmation = ConfirmResults(decisions=proposed.decisions)
                await contests.confirm(session, curator, slug, confirmation)


async def _posts(
    session: AsyncSession, groups: list[Community], gatherings: list[Event], everyone: list[User]
) -> None:
    for number, community in enumerate(groups):
        if await session.scalar(select(Post.id).where(Post.community_id == community.id).limit(1)):
            continue
        owner = next(user for user in everyone if user.id == community.owner_id)
        others = [user for user in everyone if user.id != owner.id]
        # Only posts from public profiles are seen by others; the reader (second) has none.
        writers = [user for user in others if user.id != everyone[1].id]
        picture_id = (await media.upload(session, owner, "image/png", picture(number + 3))).id
        await posts.create(
            session,
            owner,
            PostCreate(
                community=community.slug,
                kind=PostKind.ANNOUNCEMENT,
                title="Ласкаво просимо",
                body="Вітаємо в спільноті! Тут тестові дописи з картинками-заглушками.",
                media_ids=[picture_id],
            ),
        )
        post = await posts.create(
            session,
            writers[number],
            PostCreate(community=community.slug, body="Поділіться, що читаєте цього тижня?"),
        )
        await posts.create(
            session, writers[number + 1], PostCreate(parent_id=post.id, body="Перечитую улюблене.")
        )
        for user, kind in zip(
            others, (ReactionKind.LIKE, ReactionKind.LOVE, ReactionKind.SUPPORT), strict=False
        ):
            await posts.react(session, user, post.id, kind)

    for gathering in gatherings:
        if await session.scalar(select(Post.id).where(Post.event_id == gathering.id).limit(1)):
            continue
        owner = next(user for user in everyone if user.id == gathering.organizer_id)
        await posts.create(
            session,
            owner,
            PostCreate(
                event=gathering.slug,
                kind=PostKind.ANNOUNCEMENT,
                title="Перед зустріччю",
                body="Візьміть із собою один короткий текст.",
            ),
        )


async def seed(
    session: AsyncSession, settings: Settings, author: User, reader: User, friends: list[User]
) -> None:
    everyone = [author, reader, *friends]
    writers = [author, *friends]
    await _covers(session, everyone, settings)
    groups = await _communities(session, [friends[0], author, friends[1], friends[2]], everyone)
    gatherings = await _events(session, groups, everyone)
    await _contests(session, friends[0], [*friends[1:], author], [reader, *writers])
    await _posts(session, groups, gatherings, everyone)
