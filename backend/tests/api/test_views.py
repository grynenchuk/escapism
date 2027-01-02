"""What counts as a view of a work: a card that was seen, an opening, or a mark; and what each means."""

import asyncio
import uuid
from pathlib import Path
from typing import Any

import httpx
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import func, select, text, update

from app.api.rate_limit import LIMITS
from app.modules.analytics.models import WorkView
from app.modules.analytics.tracking import today
from app.modules.publications.models import Work, WorkLike
from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_admin import BROWSER, boss, metric, slug_of, views
from tests.api.test_communities import API, person
from tests.api.test_honours import POEM, publish, writer
from tests.api.test_reader_achievements import numbers

# Found by its name: numbers change when branches are joined.
VERSIONS = Path(__file__).parents[2] / "migrations" / "versions"
REVISION = next(VERSIONS.glob("*_seen_works.py")).name.split("_")[0]


async def see(client: httpx.AsyncClient, *works: str, agent: str = BROWSER["User-Agent"]) -> None:
    """Reports the cards as the page does."""
    done = await client.post(f"{API}/views", json={"works": works}, headers={"User-Agent": agent})
    assert done.status_code == 204, done.text


async def opened(world: World, work: str) -> list[bool]:
    async with world.database.session() as session:
        rows = await session.scalars(select(WorkView.opened).where(WorkView.work_id == uuid.UUID(work)))
        return sorted(rows)


async def a_work(world: World, title: str = "Вірш") -> tuple[str, str]:
    """A work by the person on the world's own client, and its address."""
    work = await publish(world.client, POEM, title=title)
    return work, f"{API}/works/{await slug_of(world, work)}"


async def test_a_card_and_an_opening_on_one_day_are_one_view(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    first, first_url = await a_work(world)
    second, second_url = await a_work(world, "Другий")
    async with world.other_client() as reader:
        await person(world, reader, "r@example.com", "Роман")
        await see(reader, first, first)
        await see(reader, first)
        assert (await views(world, first), await opened(world, first)) == ((1, 1), [False])
        # The opening turns the view into a reading and adds none.
        assert (await reader.get(first_url, headers=BROWSER)).json()["view_count"] == 1
        assert (await views(world, first), await opened(world, first)) == ((1, 1), [True])
        # A card seen after the work was opened takes nothing back.
        await see(reader, first)
        assert (await views(world, first), await opened(world, first)) == ((1, 1), [True])

        # Another day is another view.
        async with world.database.session() as session:
            await session.execute(update(WorkView).values(day=WorkView.day - 1))
            await session.commit()
        await see(reader, first)
        assert await views(world, first) == (2, 2)

        # What a page asks for in advance is no view; the window with all of it is.
        assert (await reader.get(f"{second_url}/opening", headers=BROWSER)).status_code == 200
        assert (await reader.get(f"{second_url}?ahead=true", headers=BROWSER)).status_code == 200
        assert await views(world, second) == (0, 0)
        await reader.get(second_url, headers=BROWSER)
        assert (await views(world, second), await opened(world, second)) == ((1, 1), [True])


async def test_a_chapter_opened_counts_as_the_book_opened(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    book = (await world.client.post(f"{API}/me/works", json={"format": "book", "title": "Книжка"})).json()
    chapters = f"{API}/manage/works/{book['id']}/chapters"
    chapter = (await world.client.post(chapters, json={"title": "Перший"})).json()
    saved = await world.client.patch(f"{chapters}/{chapter['id']}", json={"body": POEM})
    assert saved.status_code == 200, saved.text
    assert (await world.client.post(f"{API}/manage/works/{book['id']}/publish")).status_code == 200
    url = f"{API}/works/{await slug_of(world, book['id'])}"
    async with world.other_client() as guest:
        await see(guest, book["id"])
        assert await opened(world, book["id"]) == [False]
        assert (await guest.get(f"{url}/chapters/1", headers=BROWSER)).status_code == 200
        assert (await guest.get(url, headers=BROWSER)).status_code == 200
    assert (await views(world, book["id"]), await opened(world, book["id"])) == ((1, 1), [True])


async def test_cards_seen_by_the_author_staff_and_bots_do_not_count(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    work, _ = await a_work(world)
    async with world.other_client() as staff, world.other_client() as guest:
        await boss(world, staff)
        await see(world.client, work)
        await see(staff, work)
        await see(guest, work, agent="Googlebot/2.1")
        await see(guest, work, agent="")
        assert await views(world, work) == (0, 0)
        await see(guest, work)
        assert await views(world, work) == (1, 1)


async def test_only_public_works_are_counted_and_the_rest_is_passed_over(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    shown, _ = await a_work(world)
    withdrawn, _ = await a_work(world, "Чернетка")
    hidden, _ = await a_work(world, "Прихований")
    assert (await world.client.post(f"{API}/manage/works/{withdrawn}/unpublish")).status_code == 200
    async with world.database.session() as session:
        await session.execute(update(Work).where(Work.id == uuid.UUID(hidden)).values(hidden_at=func.now()))
        await session.commit()
    async with world.other_client() as guest:
        await see(guest, withdrawn, hidden, str(uuid.uuid4()), shown)
        assert await views(world, shown) == (1, 1)
        assert await views(world, withdrawn) == (0, 0)
        assert await views(world, hidden) == (0, 0)

        # A closed profile closes its works.
        other, _ = await a_work(world, "Ще один")
        assert (await world.client.patch(f"{API}/me", json={"is_public": False})).status_code == 200
        await see(guest, other)
        assert await views(world, other) == (0, 0)


async def test_a_report_is_small_and_not_endless(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    async def status(works: list[Any]) -> int:
        return (await world.client.post(f"{API}/views", json={"works": works}, headers=BROWSER)).status_code

    assert await status([str(uuid.uuid4()) for _ in range(20)]) == 204
    assert await status([str(uuid.uuid4()) for _ in range(21)]) == 422
    assert await status([]) == 422
    assert await status(["вірш"]) == 422
    short = LIMITS["seen"]
    monkeypatch.setitem(LIMITS, "seen", tuple(type(limit)(1, limit.seconds) for limit in short))
    assert await status([str(uuid.uuid4())]) == 429


@pytest.mark.parametrize("mark", ["like", "tinder-like", "save", "repost"])
async def test_a_mark_without_a_view_is_a_view(world: World, mark: str) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    work, url = await a_work(world)
    async with world.other_client() as reader, world.other_client() as staff:
        await person(world, reader, "r@example.com", "Роман")
        await boss(world, staff)
        for _ in range(2):
            assert (await reader.put(f"{url}/{mark}")).status_code in (200, 204)
        assert (await views(world, work), await opened(world, work)) == ((1, 1), [False])
        # The staff's marks count, so their having seen the work does too.
        assert (await staff.put(f"{url}/{mark}")).status_code in (200, 204)
        assert await views(world, work) == (2, 2)
        # Opening it remains work for them, and for a reader the same view.
        for client in (reader, staff):
            await client.get(url, headers=BROWSER)
        assert (await views(world, work), await opened(world, work)) == ((2, 2), [False, True])


async def test_an_authors_own_like_is_a_view_but_no_audience(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    work, url = await a_work(world)
    for _ in range(2):
        assert (await world.client.put(f"{url}/like")).status_code == 204
        assert (await world.client.delete(f"{url}/like")).status_code == 204
    assert (await world.client.put(f"{url}/like")).status_code == 204
    assert await views(world, work) == (1, 1)
    mine = (await world.client.get(f"{API}/me/statistics")).json()
    assert mine["totals"]["views"] == 0
    await world.grant(me["id"], Role.ADMINISTRATOR)
    report = (await world.client.get(f"{API}/admin/dashboard")).json()
    assert metric(report, "views")["value"] == 0
    assert all(item["views"] == 0 for item in report["top_works"])


async def test_a_like_after_an_earlier_view_adds_none_unless_likes_would_get_ahead(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    work, url = await a_work(world)
    async with world.other_client() as reader:
        await person(world, reader, "r@example.com", "Роман")
        await see(reader, work)
        async with world.database.session() as session:
            await session.execute(update(WorkView).values(day=WorkView.day - 3))
            await session.commit()
        await reader.put(f"{url}/like")
        assert await views(world, work) == (1, 1)
        # A count from before views were recorded may hold none of this person's.
        await reader.delete(f"{url}/like")
        async with world.database.session() as session:
            await session.execute(update(Work).values(view_count=0))
            await session.commit()
        await reader.put(f"{url}/like")
        assert await views(world, work) == (1, 1)


async def test_statistics_tell_seeing_a_card_from_reading(world: World) -> None:
    await boss(world, world.client)
    async with world.other_client() as author, world.other_client() as reader, world.other_client() as guest:
        await writer(world, author, "a@example.com", "Ада")
        work = await publish(author, POEM)
        url = f"{API}/works/{await slug_of(world, work)}"
        await person(world, reader, "r@example.com", "Роман")
        await see(reader, work)
        await see(guest, work)

        async def read(path: str) -> dict[str, Any]:
            answer = await world.client.get(f"{API}/admin/analytics/{path}")
            assert answer.status_code == 200, answer.text
            return dict(answer.json())

        readers = await read("readers")
        assert (metric(readers, "views")["value"], metric(readers, "readers")["value"]) == (2, 0)
        summary = readers["summary"]
        assert (summary["members"], summary["new_members"], summary["one_work"]) == (0, 0, 0)
        assert (summary["member_views"], summary["guest_views"]) == (1, 1)
        row = (await read("works"))["items"][0]
        assert (row["views"], row["readers"]) == (2, 0)
        row = (await read("authors"))["items"][0]
        assert (row["views"], row["readers"]) == (2, 0)
        assert (await author.get(f"{API}/me/statistics")).json()["totals"]["views"] == 2

        # A report of reading without an opening changes nothing; after it the work is read.
        said = {"depth": 100, "seconds": 60}
        await reader.post(f"{url}/reading", json=said, headers=BROWSER)
        assert (await numbers(world, reader)).get("finished_works", 0) == 0
        await reader.get(url, headers=BROWSER)
        await reader.post(f"{url}/reading", json=said, headers=BROWSER)
        assert (await numbers(world, reader))["finished_works"] == 1
        readers = await read("readers")
        assert (metric(readers, "views")["value"], metric(readers, "readers")["value"]) == (2, 1)
        assert (readers["summary"]["members"], readers["summary"]["one_work"]) == (1, 1)
        row = (await read("works"))["items"][0]
        assert (row["views"], row["readers"]) == (2, 1)


async def test_the_migration_raises_views_to_likes_and_only_where_needed(
    world: World, alembic_config: Config
) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    fewer, fewer_url = await a_work(world)
    enough, enough_url = await a_work(world, "Другий")
    unloved, _ = await a_work(world, "Третій")
    async with world.other_client() as one, world.other_client() as two:
        await person(world, one, "r@example.com", "Роман")
        await person(world, two, "l@example.com", "Леся")
        for client in (one, two):
            await client.get(fewer_url, headers=BROWSER)
            assert (await client.put(f"{fewer_url}/like")).status_code == 204
        assert (await one.put(f"{enough_url}/like")).status_code == 204
    before = {fewer: 1, enough: 40, unloved: 3}
    async with world.database.session() as session:
        for work, count in before.items():
            await session.execute(
                update(Work)
                .where(Work.id == uuid.UUID(work))
                .values(view_count=count, updated_at=Work.updated_at)
            )
        assert await session.scalar(select(func.count()).select_from(WorkLike)) == 3
        edited = dict((await session.execute(select(Work.id, Work.updated_at))).tuples().all())
        await session.commit()

    # Alembic runs a loop of its own.
    await asyncio.to_thread(command.downgrade, alembic_config, f"{REVISION}-1")
    async with world.database.session() as session:
        # Only openings had a row, and only they stay.
        kept = (await session.execute(text("select work_id from app.work_views"))).scalars().all()
        assert set(kept) == {uuid.UUID(fewer)}
        await session.rollback()
    await asyncio.to_thread(command.upgrade, alembic_config, "head")

    async with world.database.session() as session:
        after = dict((await session.execute(select(Work.id, Work.view_count))).tuples().all())
        assert after == {uuid.UUID(fewer): 2, uuid.UUID(enough): 40, uuid.UUID(unloved): 3}
        # A view is not an edit.
        assert dict((await session.execute(select(Work.id, Work.updated_at))).tuples().all()) == edited
        rows = (await session.execute(select(WorkView.opened, WorkView.day))).tuples().all()
        assert rows == [(True, today()), (True, today())]
