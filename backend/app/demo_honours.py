"""Works, achievements, awards, a title and a certificate for the test user. Local computers only.

    python -m app.demo_honours      (after seed-test-accounts)

The test user becomes an author with a public page, so the honours have somewhere to be seen. Everything
is looked up first, so running it again adds only what is missing. `seed-test-accounts` turns the account
back into a private reader; running this again restores it.
"""

import asyncio
import random
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.text import count_words, excerpt
from app.modules.achievements import service as honours
from app.modules.achievements.repository import AchievementRepository
from app.modules.awards import service as awards
from app.modules.awards.models import AwardKind
from app.modules.awards.schemas import AwardIn
from app.modules.certificates import service as certificates
from app.modules.certificates.schemas import CertificateIssue
from app.modules.publications.models import Work, WorkFormat, WorkStatus
from app.modules.titles import service as titles
from app.modules.titles.schemas import TitleGrant
from app.modules.users import service as users
from app.modules.users.models import Role, User
from app.modules.users.seed import accounts, require_local

POEMS = 12
STORIES = 3
# Added after the first set, so a database seeded before keeps its works and only gains the rest.
MORE_POEMS = 40
MORE_STORIES = 8
# The newest works are a day apart, so there is a run of days in progress.
STREAK = 20
STORY_WORDS = 1800

WORDS = (  # noqa: SIM905 - a readable line of words
    "вечір місто дощ ліхтар вікно лист стежка море тиша ранок сніг вогонь книга голос дорога сад "
    "ріка зірка поріг чай трамвай осінь весна пам'ять крило берег дзвін хмара камінь трава світло "
    "пише чекає несе шукає тримає вертає знає кличе світить мовчить росте пливе сниться горить "
    "тихий давній теплий синій перший далекий прозорий гіркий щедрий легкий"
).split()

# (kind, place, title, description)
AWARDS = [
    (AwardKind.PLACE, 1, "Переможець «Тестових читань»", "Перше місце серед віршів."),
    (AwardKind.JURY, None, "Відзнака журі за образність", "За точні й живі образи."),
    (AwardKind.DEBUT, None, "Дебют року", "Найпомітніший перший рік на платформі."),
    (AwardKind.PLACE, 1, "Переможець «Зимового слова»", "Перше місце за оповідь про зиму."),
    (AwardKind.PLACE, 2, "Срібло «Весняних читань»", "Друге місце серед поетів."),
    (AwardKind.PLACE, 3, "Бронза «Нічного міста»", "Третє місце у прозовому конкурсі."),
    (AwardKind.FINALIST, None, "Фіналіст «Листів у нікуди»", "Увійшов до фінального списку."),
    (AwardKind.AUDIENCE, None, "Симпатії читачів", "Текст, який читачі радили одне одному."),
    (AwardKind.DISCOVERY, None, "Відкриття сезону", "Новий голос, який почули."),
    (AwardKind.CONTRIBUTION, None, "За внесок у спільноту", "За підтримку інших авторів."),
    (AwardKind.LAUREATE, None, "Лауреат премії «Перо»", "Річна премія редакції."),
]


def _text(name: str, words: int, line: int) -> str:
    """Made-up text, the same on every run and different for every work."""
    chooser = random.Random(name)
    chosen = [chooser.choice(WORDS) for _ in range(words)]
    return "\n".join(" ".join(chosen[at : at + line]).capitalize() for at in range(0, words, line))


async def _account(session: AsyncSession, key: str) -> User:
    account = next(item for item in accounts() if item.key == key)
    user = await users.by_email(session, account.email)
    if user is None:
        raise LookupError(f"no {account.email}: run seed-test-accounts first")
    return user


async def _works(session: AsyncSession, author: User) -> None:
    now = datetime.now(UTC)
    rows = [("poetry", f"Тестовий вірш № {n}", 48, 6) for n in range(1, POEMS + 1)]
    rows += [("prose", f"Тестова оповідь № {n}", STORY_WORDS, 14) for n in range(1, STORIES + 1)]
    rows += [("poetry", f"Тестовий вірш № {POEMS + n}", 48, 6) for n in range(1, MORE_POEMS + 1)]
    rows += [
        ("prose", f"Тестова оповідь № {STORIES + n}", STORY_WORDS, 14) for n in range(1, MORE_STORIES + 1)
    ]
    for at, (category, title, words, line) in enumerate(rows):
        slug = f"testuser-{category}-{at + 1}"
        if await session.scalar(select(Work.id).where(Work.slug == slug)) is not None:
            continue
        body = _text(slug, words, line)
        work = Work(
            author_id=author.id,
            category_id=category,
            format=WorkFormat.POST.value,
            status=WorkStatus.PUBLISHED,
            slug=slug,
            title=title,
            summary="Тестовий твір для перевірки відзнак.",
            body=body,
            excerpt=excerpt(body),
            word_count=count_words(body),
            # A run of recent days, then the rest spread over a year for the activity chart.
            published_at=now - timedelta(days=at if at < STREAK else STREAK + (at - STREAK) * 8, hours=1),
        )
        session.add(work)
        await session.flush()
        await honours.work_changed(session, work.id)
        await session.commit()


async def _honours(session: AsyncSession, admin: User, author: User) -> None:
    slug = author.profile.slug

    have = {award.title for award in await awards.of_user(session, author.id)}
    for kind, place, title, description in AWARDS:
        if title not in have:
            award = AwardIn(
                author_slug=slug,
                kind=kind,
                place=place,
                title=title,
                description=description,
                certificate=True,
            )
            await awards.grant(session, admin, award)

    # A title that was revoked by hand is given again; one still held is left alone.
    honorary = next(t for t in await titles.listing(session, admin) if t.kind == "honorary" and t.is_active)
    if not any(t.name == honorary.name and t.active for t in await titles.held(session, author.id)):
        grant = TitleGrant(author_slug=slug, reason="Тестові дані", primary=True)
        await titles.grant(session, admin, honorary.id, grant)

    for achievement in await AchievementRepository(session).definitions():
        if await honours.earned_title(session, author.id, achievement.id):
            body = CertificateIssue(author_slug=slug, achievement_id=achievement.id)
            await certificates.issue(session, admin, body)
            break


async def seed(session: AsyncSession, settings: Settings) -> str:
    """Returns the address of the test user's page."""
    require_local(settings)
    author = await _account(session, "test_user")
    admin = await _account(session, "administrator")
    await users.provision(session, author, "test-user", {Role.READER, Role.AUTHOR}, public=True)
    await _works(session, author)
    await honours.refresh(session, author.id)
    await session.commit()
    await _honours(session, admin, author)
    return f"{settings.site_url.rstrip('/')}/authors/test-user?tab=honours"


async def main() -> None:
    from app.core.config import get_settings
    from app.infrastructure.database import Database

    settings = get_settings()
    database = Database(settings.database_url, pool_size=1)
    try:
        async with database.session() as session:
            print(await seed(session, settings))
    finally:
        await database.close()


if __name__ == "__main__":
    asyncio.run(main())
