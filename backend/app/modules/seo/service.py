"""The public pages. Each one is read as a stranger would read it, through the same services as the API,
so nothing appears here that a visitor could not open."""

import json
from datetime import datetime
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape as xml_escape

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFound
from app.modules.communities import service as communities
from app.modules.communities.models import CommunityPrivacy
from app.modules.contests import service as contests
from app.modules.events import service as events
from app.modules.events.models import EventFormat, EventPrivacy, EventStatus
from app.modules.events.repository import Filters
from app.modules.publications import covers
from app.modules.publications import service as publications
from app.modules.publications.models import Category, Work, WorkFormat
from app.modules.seo.html import SITE_NAME, Page, link, linked, listing, paragraphs, summary, tag, text
from app.modules.seo.repository import UNLISTED_RUBRIC, SeoRepository

SITEMAP_LIMIT = 50_000
# How much of a list one page carries. The sitemap names everything.
LISTED = 100

# The application shows the same titles: frontend/src/shared/seo/titles.ts.
HOME_TITLE = f"{SITE_NAME} — читати й публікувати твори українською"
READ_TITLE = "Читати вірші, прозу та книги українською"
CONTESTS_TITLE = "Літературні конкурси"
EVENTS_TITLE = "Літературні події"
# Titles of the rubrics people search for. Their copy: frontend/src/shared/content/rubrics.json.
RUBRICS: dict[str, Any] = json.loads(Path(__file__).with_name("rubrics.json").read_text(encoding="utf-8"))[
    "rubrics"
]
TAGLINE = (
    "Український літературний простір: читай вірші, прозу та книги сучасних авторів і публікуй свої твори "
    "безплатно. Конкурси, події та спільноти."
)
# What a work is called in its title, by the rubric at the top. The others say nothing about the kind.
KINDS = {
    "poetry": "вірш",
    "prose": "проза",
    "essay": "есе",
    "criticism": "критика",
    "fanfiction": "фанфік",
    "drama": "драматургія",
    "translation": "переклад",
}

# The text of the legal pages. The application carries a copy: frontend/src/shared/content/legal.json.
LEGAL: dict[str, Any] = json.loads(Path(__file__).with_name("legal.json").read_text(encoding="utf-8"))
# The invitation to authors. Its copy: frontend/src/shared/content/publish.json.
PUBLISH: dict[str, Any] = json.loads(Path(__file__).with_name("publish.json").read_text(encoding="utf-8"))


def _crumbs(site: str, *steps: tuple[str, str]) -> dict[str, Any]:
    return {
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": position, "name": name, "item": f"{site}{path}"}
            for position, (name, path) in enumerate(steps, 1)
        ],
    }


def _person(site: str, name: str, slug: str) -> dict[str, Any]:
    return {"@type": "Person", "name": name, "url": f"{site}/authors/{slug}"}


def _day(value: datetime | None) -> str:
    return f'<time datetime="{value.isoformat()}">{value:%d.%m.%Y}</time>' if value else ""


def _work_line(work: Work) -> str:
    by = link(f"/authors/{work.author.slug}", work.author.alias)
    return f"{link(f'/works/{work.slug}', work.title)} — {by}{tag('p', work.excerpt)}"


def _legal_links() -> str:
    return " ".join(link(page["path"], page["title"]) for page in LEGAL["documents"].values())


def _sections(found: dict[str, Any]) -> str:
    return "".join(
        tag("h2", section["title"])
        + "".join(
            f"<p>{linked(block)}</p>" if isinstance(block, str) else listing([linked(item) for item in block])
            for block in section["blocks"]
        )
        for section in found["sections"]
    )


async def legal(site: str, name: str) -> Page:
    found = LEGAL["documents"][name]
    return Page(
        path=found["path"],
        title=found["title"],
        description=found["description"],
        body=f"<main><article><h1>{text(found['title'])}</h1><p>Редакція від {text(LEGAL['date'])}</p>"
        f"<p>{linked(found['intro'])}</p>{_sections(found)}</article><nav>{_legal_links()}</nav></main>",
        data=[_crumbs(site, (SITE_NAME, "/"), (found["title"], found["path"]))],
    )


async def publish(site: str) -> Page:
    return Page(
        path=PUBLISH["path"],
        title=PUBLISH["title"],
        description=PUBLISH["description"],
        body=f"<main><article><h1>{text(PUBLISH['title'])}</h1><p>{linked(PUBLISH['intro'])}</p>"
        f"<p>{link('/register', 'Зареєструватися')}</p>{_sections(PUBLISH)}</article></main>",
        data=[_crumbs(site, (SITE_NAME, "/"), (PUBLISH["title"], PUBLISH["path"]))],
    )


async def home(session: AsyncSession, site: str) -> Page:
    works, _, _ = await publications.home(session)
    return Page(
        path="/",
        title=HOME_TITLE,
        description=TAGLINE,
        body=f"<main><h1>{SITE_NAME}</h1>{tag('p', TAGLINE)}<h2>Нові твори</h2>"
        f"{listing([_work_line(work) for work in works])}"
        f"<nav>{link('/read', 'Читати')} {link(PUBLISH['path'], PUBLISH['title'])} "
        f"{link('/contests', 'Конкурси')} "
        f"{link('/events', 'Події')} {_legal_links()}</nav></main>",
        data=[
            {"@type": "WebSite", "name": SITE_NAME, "url": f"{site}/", "inLanguage": "uk"},
            {"@type": "Organization", "name": SITE_NAME, "url": f"{site}/", "logo": f"{site}/mark.svg"},
        ],
    )


def _rubric_links(categories: list[Category]) -> str:
    return " ".join(link(f"/read/{category.slug}", category.label) for category in categories)


async def catalogue(session: AsyncSession, site: str) -> Page:
    works, _ = await publications.catalogue(session, limit=LISTED)
    categories, counts = await publications.categories(session)
    rubrics = [c for c in categories if c.parent_id is None and c.id != UNLISTED_RUBRIC and counts.get(c.id)]
    return Page(
        path="/read",
        title=READ_TITLE,
        description="Нові твори українською: вірші, проза, статті та книги.",
        body=f"<main><h1>Читати</h1><nav>{_rubric_links(rubrics)}</nav>"
        f"{listing([_work_line(work) for work in works])}</main>",
        data=[_crumbs(site, (SITE_NAME, "/"), ("Читати", "/read"))],
    )


async def rubric(session: AsyncSession, site: str, slug: str) -> Page:
    """A page of its own for a rubric or a genre: «вірші про кохання» is what people type."""
    categories, counts = await publications.categories(session)
    found = next((c for c in categories if c.slug == slug), None)
    if found is None:
        raise NotFound("Рубрику не знайдено.")
    works, _ = await publications.catalogue(session, category_id=found.id, limit=LISTED)
    path = f"/read/{found.slug}"
    words = RUBRICS.get(found.slug) or {
        "title": f"{found.label} — читати українською",
        "description": f"{found.label}: твори сучасних українських авторів на {SITE_NAME}.",
    }
    parent = next((c for c in categories if c.id == found.parent_id), None)
    near = [c for c in categories if c.parent_id == found.id and counts.get(c.id)]
    steps = [(SITE_NAME, "/"), ("Читати", "/read")]
    if parent:
        steps.append((parent.label, f"/read/{parent.slug}"))
        near = [parent]
    return Page(
        path=path,
        title=words["title"],
        description=words["description"],
        # An empty page and the posts about the site itself are nothing to search for.
        index=bool(counts.get(found.id)) and UNLISTED_RUBRIC not in (found.id, found.parent_id),
        body=f"<main><h1>{text(found.label)}</h1>{tag('p', words['description'])}"
        f"<nav>{_rubric_links(near)} {link('/read', 'Усі твори')}</nav>"
        f"{listing([_work_line(work) for work in works])}</main>",
        data=[_crumbs(site, *steps, (found.label, path))],
    )


async def _work(session: AsyncSession, slug: str) -> Work:
    found = await publications.public_work(session, slug)
    if found is None:
        raise NotFound("Твір не знайдено.")
    return found


def _title(work: Work) -> str:
    """«Вечірній трамвай — вірш, Леся»: people search for a kind of writing as well as for a name."""
    rubric = (work.category.parent_id or work.category.id) if work.category else ""
    kind = "книга" if work.format == WorkFormat.BOOK else KINDS.get(rubric)
    return f"{work.title} — {f'{kind}, ' if kind else ''}{work.author.alias}"


async def work(session: AsyncSession, site: str, slug: str) -> Page:
    found = await _work(session, slug)
    path = f"/works/{found.slug}"
    book = found.format == WorkFormat.BOOK
    chapters = [
        link(f"{path}/chapters/{c.position}", c.title or f"Розділ {c.position}")
        for c in found.chapters
        if c.status == "published"
    ]
    about = summary(found.summary or found.excerpt)
    return Page(
        path=path,
        title=_title(found),
        description=about,
        kind="book" if book else "article",
        image=covers.url(found.cover),
        body=f"<main><article><h1>{text(found.title)}</h1>"
        f"<p>{link(f'/authors/{found.author.slug}', found.author.alias)} · {_day(found.published_at)}</p>"
        f"{paragraphs(found.summary)}{paragraphs(found.body)}{listing(chapters)}</article></main>",
        data=[
            {
                "@type": "Book" if book else "CreativeWork",
                "name": found.title,
                "headline": found.title,
                "description": about,
                "author": _person(site, found.author.alias, found.author.slug),
                "datePublished": found.published_at,
                "dateModified": found.updated_at,
                "inLanguage": "uk",
                "url": f"{site}{path}",
            },
            _crumbs(site, (SITE_NAME, "/"), ("Читати", "/read"), (found.title, path)),
        ],
    )


async def chapter(session: AsyncSession, site: str, slug: str, position: int) -> Page:
    found = await publications.public_chapter(session, slug, position)
    book = found.work
    author = (await _work(session, slug)).author
    name = found.title or f"Розділ {found.position}"
    path = f"/works/{book.slug}/chapters/{found.position}"
    return Page(
        path=path,
        title=f"{name} — {book.title}",
        description=summary(found.body),
        kind="article",
        body=f"<main><article><h1>{text(name)}</h1>"
        f"<p>{link(f'/works/{book.slug}', book.title)} · {link(f'/authors/{author.slug}', author.alias)}</p>"
        f"{paragraphs(found.body)}</article></main>",
        data=[
            {
                "@type": "Chapter",
                "name": name,
                "position": found.position,
                "isPartOf": {"@type": "Book", "name": book.title, "url": f"{site}/works/{book.slug}"},
                "author": _person(site, author.alias, author.slug),
                "inLanguage": "uk",
                "url": f"{site}{path}",
            },
            _crumbs(site, (SITE_NAME, "/"), (book.title, f"/works/{book.slug}"), (name, path)),
        ],
    )


async def author(session: AsyncSession, site: str, slug: str) -> Page:
    profile = await publications.author(session, slug)
    works, _ = await publications.catalogue(session, author_id=profile.user_id, limit=LISTED)
    path = f"/authors/{profile.slug}"
    person = _person(site, profile.alias, profile.slug)
    if profile.bio:
        person["description"] = summary(profile.bio)
    return Page(
        path=path,
        title=profile.alias,
        description=summary(profile.bio) or f"Твори автора {profile.alias} на {SITE_NAME}.",
        kind="profile",
        body=f"<main><h1>{text(profile.alias)}</h1>{paragraphs(profile.bio)}"
        f"{listing([_work_line(work) for work in works])}</main>",
        data=[person, _crumbs(site, (SITE_NAME, "/"), (profile.alias, path))],
    )


async def contest_list(session: AsyncSession, site: str) -> Page:
    rows, _ = await contests.listing(session, None, phase=None, mine=False, limit=LISTED, offset=0)
    items = [f"{link(f'/contests/{c.slug}', c.title)}{tag('p', summary(c.description))}" for c in rows]
    return Page(
        path="/contests",
        title=CONTESTS_TITLE,
        description="Літературні конкурси: прийом творів, голосування та переможці.",
        body=f"<main><h1>Конкурси</h1>{listing(items)}</main>",
        data=[_crumbs(site, (SITE_NAME, "/"), ("Конкурси", "/contests"))],
    )


async def contest(session: AsyncSession, site: str, slug: str) -> Page:
    found = await contests.get(session, None, slug)
    entries, _ = await contests.entries(session, None, slug, LISTED, 0)
    path = f"/contests/{found.slug}"
    dates = "".join(
        f"<p>{label}: {_day(value)}</p>"
        for label, value in (
            ("Прийом з", found.submissions_open_at),
            ("Прийом до", found.submissions_close_at),
            ("Голосування до", found.voting_close_at),
        )
        if value
    )
    works = "".join(
        f"<article><h3>{text(entry.title)}</h3>"
        + (f"<p>{link(f'/authors/{entry.author.slug}', entry.author.alias)}</p>" if entry.author else "")
        + f"{paragraphs(entry.body)}</article>"
        for entry in entries
    )
    return Page(
        path=path,
        title=found.title,
        description=summary(found.description),
        body=f"<main><h1>{text(found.title)}</h1>{dates}{paragraphs(found.description)}{works}</main>",
        data=[_crumbs(site, (SITE_NAME, "/"), ("Конкурси", "/contests"), (found.title, path))],
    )


async def event_list(session: AsyncSession, site: str) -> Page:
    rows, _ = await events.listing(
        session, None, filters=Filters(), community="", mine=False, favourite=False, limit=LISTED, offset=0
    )
    items = [f"{link(f'/events/{e.slug}', e.title)} {_day(e.starts_at)}{tag('p', e.summary)}" for e in rows]
    return Page(
        path="/events",
        title=EVENTS_TITLE,
        description="Літературні події: зустрічі, читання, майстерні.",
        body=f"<main><h1>Події</h1>{listing(items)}</main>",
        data=[_crumbs(site, (SITE_NAME, "/"), ("Події", "/events"))],
    )


async def event(session: AsyncSession, site: str, slug: str) -> Page:
    found = await events.get(session, None, slug)
    path = f"/events/{found.slug}"
    organizer = found.organizer
    about = summary(found.summary or found.description)
    place: list[dict[str, Any]] = []
    if found.format != EventFormat.ONLINE and found.location:
        place.append({"@type": "Place", "name": found.location, "address": found.location})
    if found.format != EventFormat.OFFLINE:
        place.append({"@type": "VirtualLocation", "url": f"{site}{path}"})
    attendance = {EventFormat.ONLINE: "Online", EventFormat.OFFLINE: "Offline"}.get(found.format, "Mixed")
    cancelled = found.status == EventStatus.CANCELLED
    data: dict[str, Any] = {
        "@type": "Event",
        "name": found.title,
        "description": about,
        "startDate": found.starts_at,
        "endDate": found.ends_at,
        "eventStatus": f"https://schema.org/Event{'Cancelled' if cancelled else 'Scheduled'}",
        "eventAttendanceMode": f"https://schema.org/{attendance}EventAttendanceMode",
        "location": place,
        "organizer": _person(site, organizer.alias, organizer.slug),
        "url": f"{site}{path}",
    }
    if found.cover_url:
        data["image"] = f"{site}{found.cover_url}"
    return Page(
        path=path,
        title=found.title,
        description=about,
        image=found.cover_url,
        # Known by its link only: readable, but not for search engines.
        index=found.privacy != EventPrivacy.UNLISTED,
        body=f"<main><article><h1>{text(found.title)}</h1>"
        f"{'<p>Подію скасовано.</p>' if cancelled else ''}"
        f"<p>{_day(found.starts_at)} – {_day(found.ends_at)}</p>{tag('p', found.location)}"
        f"<p>{link(f'/authors/{organizer.slug}', organizer.alias)}</p>"
        f"{paragraphs(found.summary)}{paragraphs(found.description)}</article></main>",
        data=[data, _crumbs(site, (SITE_NAME, "/"), ("Події", "/events"), (found.title, path))],
    )


async def community(session: AsyncSession, site: str, slug: str) -> Page:
    found = await communities.get(session, None, slug)
    if found.privacy != CommunityPrivacy.PUBLIC:
        raise NotFound("Спільноту не знайдено.")
    path = f"/communities/{found.slug}"
    about = summary(found.summary or found.description)
    return Page(
        path=path,
        title=found.name,
        description=about,
        image=found.cover_url or found.avatar_url,
        body=f"<main><h1>{text(found.name)}</h1>{paragraphs(found.summary)}{paragraphs(found.description)}"
        f"{paragraphs(found.rules)}</main>",
        data=[
            {"@type": "Organization", "name": found.name, "description": about, "url": f"{site}{path}"},
            _crumbs(site, (SITE_NAME, "/"), (found.name, path)),
        ],
    )


def missing(path: str) -> Page:
    return Page(path=path, title="Сторінку не знайдено", index=False)


# The sitemap


def _urlset(site: str, rows: list[tuple[str, datetime | None]]) -> str:
    urls = "".join(
        f"<url><loc>{xml_escape(site + path)}</loc>"
        f"{f'<lastmod>{changed.date().isoformat()}</lastmod>' if changed else ''}</url>"
        for path, changed in rows
    )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>'
    )


async def sitemap(session: AsyncSession, site: str) -> str:
    """One file while everything fits, else an index of files."""
    repository = SeoRepository(session)
    total = await repository.count()
    if total <= SITEMAP_LIMIT:
        return _urlset(site, await repository.addresses(0, SITEMAP_LIMIT))
    files = "".join(
        f"<sitemap><loc>{xml_escape(site)}/sitemap-{number}.xml</loc></sitemap>"
        for number in range(1, (total - 1) // SITEMAP_LIMIT + 2)
    )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{files}</sitemapindex>'
    )


async def sitemap_part(session: AsyncSession, site: str, number: int) -> str:
    rows = (
        await SeoRepository(session).addresses((number - 1) * SITEMAP_LIMIT, SITEMAP_LIMIT)
        if number > 0
        else []
    )
    if not rows:
        raise NotFound("Такої частини карти сайту немає.")
    return _urlset(site, rows)
