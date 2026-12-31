"""Server-made pages: the text is there without JavaScript, nothing private is, and what people wrote
cannot turn into markup."""

import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import select

from app.modules.publications.models import Category, Chapter, Work, WorkStatus
from app.modules.seo.repository import SeoRepository
from tests.api.conftest import World
from tests.api.test_author_page import seed_author
from tests.api.test_communities import API, community, person
from tests.api.test_contests import contest, enter, move_to, someone
from tests.api.test_events import published

SHELL = """<!doctype html><html lang="uk"><head><meta charset="utf-8" /><title>Old</title>
<script type="module" src="/assets/index-abc.js"></script></head><body><div id="root"></div></body></html>"""
HOSTILE = '</script><script>alert(1)</script> "&\\1'


@pytest.fixture(autouse=True)
def shell(world: World, tmp_path: Path) -> Path:
    path = tmp_path / "index.html"
    path.write_text(SHELL, encoding="utf-8")
    world.settings.shell_source = str(path)
    return path


async def html(world: World, path: str, status: int = 200) -> str:
    response = await world.client.get(path)
    assert response.status_code == status, f"{path}: {response.status_code} {response.text}"
    assert response.headers["content-type"].startswith("text/html")
    assert "/assets/index-abc.js" in response.text and "<title>Old</title>" not in response.text
    return response.text


def structured(page: str) -> list[dict[str, object]]:
    found = re.findall(r'<script data-seo type="application/ld\+json">(.*?)</script>', page, re.S)
    return [json.loads(block) for block in found]


async def test_a_work_reads_without_scripts_and_cannot_inject(world: World) -> None:
    author, _ = await seed_author(world)
    async with world.database.session() as session:
        me = (await world.client.get(f"{API}/me")).json()
        when = datetime.now(UTC) - timedelta(days=1)
        book = Work(
            author_id=uuid.UUID(me["id"]),
            format="book",
            status=WorkStatus.PUBLISHED,
            slug="kniha",
            title=HOSTILE,
            summary="Про книгу",
            body="Перший рядок\nдругий <b>рядок</b>",
            published_at=when,
        )
        book.chapters = [
            Chapter(position=1, title="Початок", body="Текст розділу", status="published"),
            Chapter(position=2, title="Ще ні", body="НЕОПУБЛІКОВАНЕ", status="draft"),
        ]
        session.add(book)
        await session.commit()

    page = await html(world, "/works/kniha")
    assert "<script>alert" not in page and "<b>рядок" not in page
    assert "Перший рядок<br>другий &lt;b&gt;рядок" in page
    assert structured(page)[0]["name"] == HOSTILE and structured(page)[0]["@type"] == "Book"
    assert '<link data-seo rel="canonical" href="https://site.test/works/kniha">' in page
    assert "noindex" not in page and "Ще ні" not in page
    assert "Текст розділу" in await html(world, "/works/kniha/chapters/1")
    for path in ("/works/kniha/chapters/2", "/works/kniha/chapters/x", "/works/nothing", "/authors/nobody"):
        lost = await html(world, path, 404)
        assert "НЕОПУБЛІКОВАНЕ" not in lost and 'content="noindex"' in lost
    assert "Вечірній трамвай" in await html(world, f"/authors/{author}")
    assert "Вечірній трамвай" in await html(world, "/read")
    home = await html(world, "/")
    assert "Вечірній трамвай" in home and "Чернетка" not in home
    head = await world.client.head("/works/kniha")
    assert head.status_code == 200

    sitemap = (await world.client.get("/sitemap.xml")).text
    assert "https://site.test/works/kniha/chapters/1<" in sitemap
    assert f"https://site.test/authors/{author}<" in sitemap
    assert (
        "chapters/2" not in sitemap
        and "chornetka" not in sitemap.lower()
        and "Чернетка".lower() not in sitemap
    )

    # The author closes their profile: everything of theirs goes.
    assert (await world.client.patch(f"{API}/me", json={"is_public": False})).status_code == 200
    for path in ("/works/kniha", "/works/kniha/chapters/1", f"/authors/{author}"):
        await html(world, path, 404)
    assert "/works/" not in (await world.client.get("/sitemap.xml")).text


async def test_only_what_a_stranger_may_open(world: World) -> None:
    await seed_author(world)
    public = await community(world.client, name="Відкрита спільнота")
    private = await community(world.client, name="Закрита спільнота", privacy="private")
    open_event = await published(world.client, title="Відкрите читання")
    unlisted = await published(world.client, title="Читання за посиланням", privacy="unlisted")
    closed = await published(
        world.client, title="Закрите читання", privacy="community", community_id=private["id"]
    )

    assert "Відкрита спільнота" in await html(world, f"/communities/{public['slug']}")
    assert "Закрита спільнота" not in await html(world, f"/communities/{private['slug']}", 404)
    assert "Закрите читання" not in await html(world, f"/events/{closed}", 404)
    page = await html(world, f"/events/{open_event}")
    assert "noindex" not in page and structured(page)[0]["@type"] == "Event"
    linked = await html(world, f"/events/{unlisted}")
    assert "Читання за посиланням" in linked and 'content="noindex"' in linked

    listed = await html(world, "/events")
    assert "Відкрите читання" in listed
    assert "за посиланням" not in listed and "Закрите читання" not in listed

    sitemap = (await world.client.get("/sitemap.xml")).text
    assert f"/events/{open_event}<" in sitemap and f"/communities/{public['slug']}<" in sitemap
    for hidden in (unlisted, closed, private["slug"]):
        assert hidden not in sitemap


async def test_contests_show_their_entries_and_never_drafts(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    draft = await contest(world, world.client, publish=False, title="Ще не оголошений")
    slug = await contest(world, world.client)
    async with someone(world, "a@example.com", "Автор") as writer:
        await enter(writer, slug, "Мій вірш </h3><script>")
    await move_to(world, slug, "voting")

    page = await html(world, f"/contests/{slug}")
    assert "Мій вірш &lt;/h3&gt;&lt;script&gt;" in page and "<p>Рядок</p>" in page
    assert "Ще не оголошений" not in await html(world, "/contests")
    assert "Ще не оголошений" not in await html(world, f"/contests/{draft}", 404)
    sitemap = (await world.client.get("/sitemap.xml")).text
    assert f"/contests/{slug}<" in sitemap and draft not in sitemap


async def test_authors_find_where_to_publish(world: World) -> None:
    page = await html(world, "/publish")
    assert "<title data-seo>Опублікувати свій твір онлайн — Escapism</title>" in page
    assert "<h2>Як опублікувати твір</h2>" in page and "](" not in page and "noindex" not in page
    home = await html(world, "/")
    assert "<title data-seo>Escapism — читати й публікувати твори українською</title>" in home
    assert 'href="/publish"' in home


async def test_the_sitemap_names_the_sections_once(world: World) -> None:
    await seed_author(world)
    sitemap = (await world.client.get("/sitemap.xml")).text
    for path in ("/", "/read", "/publish", "/contests", "/events"):
        assert sitemap.count(f"<loc>https://site.test{path}</loc>") == 1
    async with world.database.session() as session:
        repository = SeoRepository(session)
        total = await repository.count()
        whole = await repository.addresses(0, total)
        assert len(whole) == total
        # Cut anywhere, the parts make up the same list.
        parts = [row for at in range(0, total, 3) for row in await repository.addresses(at, 3)]
        assert parts == whole


async def test_a_title_names_the_kind_of_work(world: World) -> None:
    await seed_author(world)
    async with world.database.session() as session:
        work = await session.scalar(select(Work).where(Work.title == "Вечірній трамвай"))
        assert work is not None
        slug, alias = work.slug, work.author.alias
        rubric = await session.get(Category, "poetry")
        if rubric is None:
            session.add(Category(id="poetry", slug="poetry", label="Поезія"))
            await session.flush()
        work.category_id = "poetry"
        await session.commit()
    page = await html(world, f"/works/{slug}")
    assert f"<title data-seo>Вечірній трамвай — вірш, {alias} — Escapism</title>" in page


async def test_rules_for_crawlers(world: World, shell: Path) -> None:
    rules = (await world.client.get("/robots.txt")).text
    everyone, training = rules.split("\n\n")[:2]
    assert "Disallow: /account" in everyone and "Disallow: /api/" in everyone
    assert "Allow: /api/v1/works" in everyone
    assert "User-agent: GPTBot" in training and "Disallow: /" in training
    assert "OAI-SearchBot" not in rules
    assert "Sitemap: https://site.test/sitemap.xml" in rules
    assert "https://site.test/read" in (await world.client.get("/llms.txt")).text
    assert (await world.client.get("/sitemap-9.xml")).status_code == 404
    # Without a shell the web server is left to serve its own.
    world.settings.shell_source = str(shell.with_name("gone.html"))
    assert (await world.client.get("/")).status_code == 503


async def test_a_rubric_has_a_page_of_its_own(world: World) -> None:
    await seed_author(world)
    async with world.database.session() as session:
        work = await session.scalar(select(Work).where(Work.title == "Вечірній трамвай"))
        assert work is not None
        work.category_id = "poetry-love"
        await session.commit()

    page = await html(world, "/read/poetry-love")
    assert "<title data-seo>Вірші про кохання українською — Escapism</title>" in page
    assert '<link data-seo rel="canonical" href="https://site.test/read/poetry-love">' in page
    assert "Вечірній трамвай" in page and "Море" not in page and "noindex" not in page
    assert 'href="/read/poetry"' in page
    # The rubric holds the works of its genres.
    assert "Вечірній трамвай" in await html(world, "/read/poetry")
    assert 'href="/read/poetry"' in await html(world, "/read")
    assert 'content="noindex"' in await html(world, "/read/poetry-sonnet-nobody-wrote", 404)
    assert 'content="noindex"' in await html(world, "/read/poetry-haiku")

    sitemap = (await world.client.get("/sitemap.xml")).text
    assert "https://site.test/read/poetry<" in sitemap
    assert "https://site.test/read/poetry-love<" in sitemap
    assert "/read/poetry-haiku<" not in sitemap and "/read/general" not in sitemap

    words = Path(__file__).parents[2] / "app/modules/seo/rubrics.json"
    copy = Path(__file__).parents[3] / "frontend/src/shared/content/rubrics.json"
    if copy.exists():
        assert json.loads(copy.read_text(encoding="utf-8")) == json.loads(words.read_text(encoding="utf-8"))
