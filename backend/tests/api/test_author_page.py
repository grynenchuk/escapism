"""The author page's works: search, rubric filter, sort, paging, and the rubrics it offers."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.modules.publications.models import Category, Work, WorkStatus
from tests.api.conftest import World

API = "/api/v1"


async def seed_author(world: World) -> tuple[str, str]:
    """A public author with three published works in two rubrics and one draft. Returns (slug, user id)."""
    me = await world.register("marta@example.com", alias="Марта Вітер")
    response = await world.client.patch(f"{API}/me", json={"is_public": True})
    assert response.status_code == 200, response.text
    slug = response.json()["slug"]
    tag = uuid.uuid4().hex[:8]
    async with world.database.session() as session:
        first = Category(id=f"a-{tag}", slug=f"a-{tag}", label="Поезія", parent_id=None, position=1)
        second = Category(id=f"b-{tag}", slug=f"b-{tag}", label="Проза", parent_id=None, position=2)
        session.add_all([first, second])
        base = datetime(2026, 12, 1, tzinfo=UTC)
        rows = [
            ("Вечірній трамвай", first.id, 0, WorkStatus.PUBLISHED),
            ("Море", second.id, 1, WorkStatus.PUBLISHED),
            ("Між рядками тиші", first.id, 2, WorkStatus.PUBLISHED),
            ("Чернетка", first.id, 3, WorkStatus.DRAFT),
        ]
        for title, category_id, days, status in rows:
            session.add(
                Work(
                    author_id=uuid.UUID(me["id"]),
                    category_id=category_id,
                    format="article",
                    status=status,
                    slug=f"{title.lower().replace(' ', '-')}-{tag}",
                    title=title,
                    summary="Опис.",
                    body="Текст.",
                    excerpt="Початок.",
                    word_count=10,
                    published_at=base + timedelta(days=days),
                )
            )
        await session.commit()
    return slug, first.id


async def test_the_author_page_lists_published_works_and_offers_their_rubrics(world: World) -> None:
    slug, _ = await seed_author(world)
    page = (await world.client.get(f"{API}/authors/{slug}")).json()
    assert page["works"]["total"] == 3  # the draft is not public
    assert {row["label"]: row["work_count"] for row in page["categories"]} == {"Поезія": 2, "Проза": 1}


async def test_filters_search_sort_and_paging_work_on_the_whole_list(world: World) -> None:
    slug, poetry = await seed_author(world)
    base = f"{API}/authors/{slug}"

    by_rubric = (await world.client.get(base, params={"category_id": poetry})).json()
    assert by_rubric["works"]["total"] == 2

    found = (await world.client.get(base, params={"q": "трамвай"})).json()
    assert [item["title"] for item in found["works"]["items"]] == ["Вечірній трамвай"]

    oldest = (await world.client.get(base, params={"sort": "oldest"})).json()
    assert [item["title"] for item in oldest["works"]["items"]] == [
        "Вечірній трамвай",
        "Море",
        "Між рядками тиші",
    ]

    second_page = (await world.client.get(base, params={"limit": 1, "offset": 1})).json()
    assert [item["title"] for item in second_page["works"]["items"]] == ["Море"]
    assert second_page["works"]["total"] == 3


async def test_several_words_are_found_together_and_a_named_work_comes_first(world: World) -> None:
    slug, _ = await seed_author(world)
    base = f"{API}/authors/{slug}"
    async with world.database.session() as session:
        works = {work.title: work for work in await session.scalars(select(Work))}
        works["Море"].body = "Коли ти поруч, простір губить тло."
        works["Між рядками тиші"].body = "Коли мовчиш, поруч тиша, і ти далеко."
        await session.commit()

    async def found(q: str) -> list[str]:
        page = (await world.client.get(base, params={"q": q})).json()
        return [item["title"] for item in page["works"]["items"]]

    # The words scattered over the other text are no match.
    assert await found("коли ти поруч") == ["Море"]
    # A word of the title comes before a newer work that only has it in the text.
    assert await found("тиша") == ["Між рядками тиші"]
    assert await found("трамваї") == ["Вечірній трамвай"]


async def test_the_link_to_a_social_network_is_shown_and_can_be_taken_away(world: World) -> None:
    slug, _ = await seed_author(world)
    refused = await world.client.patch(f"{API}/me", json={"social_url": "javascript:alert(1)"})
    assert refused.status_code == 422, refused.text
    saved = await world.client.patch(f"{API}/me", json={"social_url": "t.me/marta"})
    assert saved.json()["social_url"] == "https://t.me/marta"
    assert (await world.client.get(f"{API}/authors/{slug}")).json()["social_url"] == "https://t.me/marta"
    await world.client.patch(f"{API}/me", json={"social_url": ""})
    assert (await world.client.get(f"{API}/authors/{slug}")).json()["social_url"] == ""
