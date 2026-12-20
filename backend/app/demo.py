"""Activity between the test accounts, so every part of the site has something to look at.

Run after the test accounts and test works, on a developer's own computer only. It writes through the same
service functions as the site does, so notifications, rewards and counters are what real use would give.
The activity is written once; stories live a day, so running it again brings back the ones that expired.
"""

import asyncio
import io
import uuid
from datetime import UTC, datetime, timedelta

from PIL import Image, ImageDraw
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.text import count_words, excerpt
from app.modules.contests.models import Contest, ContestEntry, ContestJudge, ContestScore, ContestVote
from app.modules.follows import service as follows
from app.modules.publications import chapters, covers
from app.modules.publications import service as publications
from app.modules.publications.models import Work, WorkFormat, WorkStatus
from app.modules.shop import service as shop
from app.modules.shop.models import Access, Category
from app.modules.social import service as social
from app.modules.stories import service as stories
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.seed import require_local
from app.modules.wallet import rewards
from app.modules.wallet import service as wallet
from app.modules.wallet.models import TransactionKind
from app.modules.wallet.repository import WalletRepository

DONE = "demo:v1"

AUTHOR = "author@example.com"
READER = "reader@example.com"
# Public test authors, made by the test works seed.
FRIENDS = ["olena.kuzmenko@example.com", "mariia.savka@example.com", "ivan.petruk@example.com"]

BOOK = "demo-knyha-z-rozdilamy"
POSTS = [
    (
        "demo-ranok-u-misti",
        "Ранок у місті",
        "poetry",
        "Місто прокидається повільно,\nяк кіт на теплому підвіконні.",
    ),
    (
        "demo-lyst-do-sebe",
        "Лист до себе",
        "essay",
        "Я пишу собі з минулого грудня.\nНе поспішай: все важливе ще чекає.",
    ),
]
CHAPTERS = [
    ("Перший лист", "Конверт прийшов без марки. Усередині був лише квиток на потяг, якого немає в розкладі."),
    ("Станція", "Потяг зупинився там, де закінчувалися рейки. Провідниця сказала: далі пішки."),
    ("Чернетка розділу", "Цей розділ ще не опублікований: читачі його не бачать."),
]


def _picture(top: tuple[int, int, int], bottom: tuple[int, int, int]) -> bytes:
    """A plain generated cover: a gradient with a moon over a hill."""
    image = Image.new("RGB", (800, 1200))
    draw = ImageDraw.Draw(image)
    for y in range(1200):
        mix = y / 1199
        draw.line(
            [(0, y), (799, y)], fill=tuple(round(a + (b - a) * mix) for a, b in zip(top, bottom, strict=True))
        )
    draw.ellipse([500, 180, 680, 360], fill=(245, 233, 200))
    draw.ellipse([-300, 850, 1000, 1700], fill=(24, 22, 30))
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


async def _user(session: AsyncSession, email: str) -> User:
    user = await users.by_email(session, email)
    if user is None:
        raise LookupError(f"no {email}: run seed-test-accounts and seed-test-works first")
    return user


async def _works(session: AsyncSession, author: User, settings: Settings) -> None:
    now = datetime.now(UTC)
    rows = [(BOOK, "Квиток в один бік", "prose", WorkFormat.BOOK, "")]
    rows += [(slug, title, category, WorkFormat.POST, body) for slug, title, category, body in POSTS]
    for at, (slug, title, category, format, body) in enumerate(rows):
        if await session.scalar(select(Work.id).where(Work.slug == slug)) is not None:
            continue
        session.add(
            Work(
                author_id=author.id,
                category_id=category,
                format=format.value,
                status=WorkStatus.PUBLISHED,
                slug=slug,
                title=title,
                summary="Тестовий твір для перевірки сайту.",
                body=body,
                excerpt=excerpt(body),
                word_count=count_words(body),
                published_at=now - timedelta(hours=at + 1),
            )
        )
    await session.commit()

    book_id = await session.scalar(select(Work.id).where(Work.slug == BOOK))
    assert book_id is not None
    if not await chapters.listing(session, author, book_id):
        for at, (title, body) in enumerate(CHAPTERS):
            chapter = await chapters.create(session, author, book_id, title)
            await chapters.update(session, author, book_id, chapter.id, title=None, body=body)
            if at < len(CHAPTERS) - 1:
                await chapters.set_published(session, author, book_id, chapter.id, True)

    colours = [((43, 45, 92), (214, 112, 92)), ((16, 76, 84), (232, 190, 120))]
    for slug, (top, bottom) in zip((BOOK, POSTS[0][0]), colours, strict=True):
        work = await session.scalar(select(Work).where(Work.slug == slug))
        assert work is not None
        if work.cover is None:
            await covers.put(session, author, work.id, _picture(top, bottom), settings.media_dir)

    for slug in (BOOK, POSTS[0][0]):
        work_id = await session.scalar(select(Work.id).where(Work.slug == slug))
        assert work_id is not None
        await publications.set_pinned(session, author, work_id, True)


async def _social(session: AsyncSession, author: User, reader: User, friends: list[User]) -> None:
    olena, mariia, ivan = friends
    for follower in (reader, *friends):
        await follows.follow(session, follower, author.profile.slug)
    for friend in friends:
        await follows.follow(session, author, friend.profile.slug)
        await follows.follow(session, reader, friend.profile.slug)

    post = await social.create(
        session, author, "Дописую третій розділ. Чи читали б ви далі?", None, BOOK, None, None
    )
    topic = await social.create(
        session, olena, "Яка книжка тримала вас до ранку?", None, None, None, "Нічне читання"
    )
    comment = await social.create(
        session,
        mariia,
        "Дуже атмосферний початок, квиток без розкладу зачепив.",
        None,
        BOOK,
        "квиток на потяг, якого немає в розкладі",
        None,
    )
    await social.create(session, ivan, "Звісно! Чекаю на продовження.", post.id, None)
    await social.create(session, author, "Дякую, це надихає писати далі.", comment.id, None)
    await social.create(session, author, "Та, де дощ не закінчується до останньої сторінки.", topic.id, None)
    for liker in (reader, *friends):
        await social.like(session, liker, post.id)
    await social.like(session, author, comment.id)

    talks = [
        (
            olena,
            ["Привіт! Прочитала твою книжку, маю питання про фінал.", "Привіт! Питай.", "Чому саме потяг?"],
        ),
        (reader, ["Доброго дня! Коли новий розділ?", "Уже за кілька днів."]),
        (ivan, ["Надішли, будь ласка, чернетку на читання."]),
    ]
    for other, lines in talks:
        opened = await social.open_with(session, other, author.profile.slug)
        for at, line in enumerate(lines):
            await social.send(session, other if at % 2 == 0 else author, opened.id, line)


async def _stories(session: AsyncSession, author: User, friends: list[User]) -> None:
    olena, mariia, ivan = friends
    live = {story.user_id for story in await stories.active(session, 200)}
    if author.id not in live:
        story = await stories.create(session, author, BOOK, "Новий розділ уже тут")
        for friend in friends:
            await stories.like(session, friend, story.id, True)
        await stories.comment(session, olena, story.id, "Обкладинка чудова!")
        await stories.comment(session, ivan, story.id, "Зберіг, щоб прочитати ввечері.")
    for friend, slug, caption in (
        (olena, "seed-lysty-do-moria", "Трохи моря посеред зими"),
        (mariia, "seed-mizh-riadkamy-tyshi", ""),
    ):
        if friend.id not in live:
            story = await stories.create(session, friend, slug, caption)
            await stories.like(session, author, story.id, True)


async def _economy(session: AsyncSession, author: User, reader: User) -> None:
    for user in (author, reader):
        await wallet.apply(
            session, user.id, 3000, TransactionKind.ADMIN_GRANT, "admin", f"{DONE}:grant", "Для перевірки"
        )
        await session.commit()
        await rewards.claim_daily(session, user)
        await rewards.play_lottery(session, user)
        await rewards.spin_wheel(session, user, uuid.uuid5(uuid.NAMESPACE_URL, f"{DONE}:{user.id}"))

        worn: dict[Category, str | None] = {}
        for item in (await shop.catalogue(session, user)).items:
            if (
                item.access == Access.PAID
                and not item.owned
                and Category(item.category) not in worn
                and item.price <= 400
            ):
                await shop.purchase(session, user, item.id, item.price)
                worn[Category(item.category)] = item.slug
            if len(worn) == 3:
                break
        await shop.wear(session, user, worn)


async def _contests(session: AsyncSession, author: User, friends: list[User]) -> None:
    """One contest at each stage. Their ids are fixed, so a later run adds only what is missing."""
    now = datetime.now(UTC)
    olena, mariia, ivan = friends
    rows = [
        ("running", "Зимова коротка проза", "Тепло посеред холоду", 300, now + timedelta(days=10), False),
        ("judging", "Вірш про місто", "Місто, яке не спить", 200, now - timedelta(days=1), False),
        ("finished", "Осінні листи", "Лист, який так і не надіслали", 150, now - timedelta(days=20), True),
    ]
    entered = [
        (olena, "seed-inodi-odna-storinka"),
        (mariia, "seed-mizh-riadkamy-tyshi"),
        (ivan, "seed-vechir-u-lvovi"),
    ]
    for key, title, topic, prize, closes_at, completed in rows:
        contest_id = uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:contest:{key}")
        if await session.get(Contest, contest_id) is not None:
            continue
        session.add(
            Contest(
                id=contest_id,
                title=title,
                topic=topic,
                conditions="Один опублікований твір від учасника. Обсяг і форма довільні.",
                prize=prize,
                closes_at=closes_at,
                completed_at=closes_at + timedelta(days=5) if completed else None,
            )
        )
        await session.flush()
        for at, (friend, slug) in enumerate(entered):
            work_id = await session.scalar(select(Work.id).where(Work.slug == slug))
            assert work_id is not None
            session.add(
                ContestEntry(
                    contest_id=contest_id,
                    user_id=friend.id,
                    work_id=work_id,
                    place=at + 1 if completed else None,
                )
            )
    await session.commit()


async def _judging(session: AsyncSession) -> None:
    """Who judges and who votes. Added on its own, so contests seeded earlier get them too."""
    judge = await _user(session, "editor@example.com")
    fan = await _user(session, "testuser@example.com")
    for key, marks in (("running", ()), ("judging", (8, 9)), ("finished", (10, 8, 7))):
        contest_id = uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:contest:{key}")
        if await session.get(ContestJudge, (contest_id, judge.id)) is not None:
            continue
        session.add(ContestJudge(contest_id=contest_id, user_id=judge.id))
        entries = (
            await session.scalars(
                select(ContestEntry.id)
                .where(ContestEntry.contest_id == contest_id)
                .order_by(ContestEntry.place, ContestEntry.created_at, ContestEntry.id)
            )
        ).all()
        for entry_id, mark in zip(entries, marks, strict=False):
            session.add(ContestScore(entry_id=entry_id, judge_id=judge.id, score=mark))
        if key == "finished" and entries:
            session.add(ContestVote(contest_id=contest_id, user_id=fan.id, entry_id=entries[0]))
    await session.commit()


async def seed(session: AsyncSession, settings: Settings) -> bool:
    """Returns whether the activity was written now (stories are renewed either way)."""
    require_local(settings)
    author = await _user(session, AUTHOR)
    reader = await _user(session, READER)
    friends = [await _user(session, email) for email in FRIENDS]
    await _works(session, author, settings)

    new = await WalletRepository(session).by_key(author.id, DONE) is None
    if new:
        await _social(session, author, reader, friends)
        await _economy(session, author, reader)
        # The mark goes last, as an empty history row, so a run that failed half way is tried again.
        await wallet.apply(session, author.id, 1, TransactionKind.REWARD, "admin", DONE, "Тестові дані")
        await session.commit()
    await _stories(session, author, friends)
    await _contests(session, author, friends)
    await _judging(session)
    return new


async def main() -> None:
    from app.core.config import get_settings
    from app.infrastructure.database import Database

    settings = get_settings()
    database = Database(settings.database_url, pool_size=1)
    try:
        async with database.session() as session:
            new = await seed(session, settings)
            print("test activity written" if new else "test activity already there; stories checked")
    finally:
        await database.close()


if __name__ == "__main__":
    asyncio.run(main())
