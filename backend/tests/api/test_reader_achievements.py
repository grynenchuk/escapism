"""Achievements for reading, responding to others, judging and the rhythm of publishing."""

import uuid
from typing import Any

import httpx
from sqlalchemy import select

from app.modules.achievements.models import AuthorStats
from app.modules.publications.models import Work
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_contest_jury import jury_contest
from tests.api.test_contests import CONTESTS, contest, enter, move_to, someone, vote
from tests.api.test_duels import DUELS, challenge, fight, pair, verify
from tests.api.test_honours import OTHER_POEM, POEM, earned, honours, publish, writer

BROWSER = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0"}
REMARK = "Дуже влучний образ вечора, дякую за нього."


async def numbers(world: World, client: httpx.AsyncClient) -> dict[str, int]:
    """What is saved, without opening the page of honours, which would count again."""
    me = (await client.get(f"{API}/me")).json()
    async with world.database.session() as session:
        found = await session.scalar(
            select(AuthorStats.metrics).where(AuthorStats.user_id == uuid.UUID(me["id"]))
        )
    return found or {}


async def work_slug(world: World, work: str) -> str:
    async with world.database.session() as session:
        return str(await session.scalar(select(Work.slug).where(Work.id == uuid.UUID(work))))


async def say(client: httpx.AsyncClient, **values: Any) -> None:
    response = await client.post(f"{API}/posts", json=values)
    assert response.status_code == 201, response.text


async def test_three_works_in_a_day(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    await publish(world.client, POEM)
    await publish(world.client, OTHER_POEM)
    await publish(world.client, POEM, title="Копія")  # the same text is one work
    assert "Плідний день" not in earned(await honours(world.client, me["slug"]))
    await publish(world.client, "Третій текст має зовсім інші слова", title="Третій")
    assert "Плідний день" in earned(await honours(world.client, me["slug"]))
    saved = await numbers(world, world.client)
    assert (saved["best_day"], saved["longest_work"], saved["seasons"]) == (3, 8, 1)


async def test_reading_counts_works_of_others_read_to_the_end(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    slug = await work_slug(world, await publish(world.client, POEM))
    url = f"{API}/works/{slug}"
    async with world.other_client() as reader:
        await person(world, reader, "r@example.com", "Роман")
        for client in (reader, world.client):
            await client.get(url, headers=BROWSER)

        async def report(client: httpx.AsyncClient, depth: int, seconds: int) -> None:
            said = {"depth": depth, "seconds": seconds}
            done = await client.post(f"{url}/reading", json=said, headers=BROWSER)
            assert done.status_code == 204, done.text

        await report(reader, 100, 0)  # scrolled, not read
        await report(reader, 50, 0)
        assert (await numbers(world, reader)).get("finished_works", 0) == 0
        await report(reader, 40, 20)
        await report(reader, 100, 20)
        assert (await numbers(world, reader))["finished_works"] == 1
        await report(world.client, 100, 60)
        assert (await numbers(world, world.client))["finished_works"] == 0


async def test_remarks_quotes_and_reposts_count_works_of_others_once(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    slug = await work_slug(world, await publish(world.client, POEM))
    async with world.other_client() as reader:
        await person(world, reader, "r@example.com", "Роман")
        await say(reader, body="Гарно", work_slug=slug)
        assert (await numbers(world, reader))["reviewed_works"] == 0
        for _ in range(2):
            await say(reader, body=REMARK, work_slug=slug)
        saved = await numbers(world, reader)
        assert (saved["reviewed_works"], saved["quoted_works"]) == (1, 0)
        await say(reader, body=REMARK, work_slug=slug, quote="Тихий вечір пада")
        assert (await reader.put(f"{API}/works/{slug}/repost")).status_code == 204
        saved = await numbers(world, reader)
        assert (saved["reviewed_works"], saved["quoted_works"], saved["reposts"]) == (1, 1, 1)
    await say(world.client, body=REMARK, work_slug=slug)
    assert (await numbers(world, world.client))["reviewed_works"] == 0  # one's own work


async def test_votes_in_contests_and_duels_add_up(world: World) -> None:
    one, first, two, second = await pair(world)
    async with someone(world, "r@example.com", "Роман") as reader:
        me = (await reader.get(f"{API}/me")).json()
        await verify(world, me["id"])
        duel = await challenge(one, second["slug"])
        await fight(one, two, duel)
        voted = await reader.post(f"{DUELS}/{duel}/vote", json={"author_slug": first["slug"]})
        assert voted.status_code == 200, voted.text
        assert (await numbers(world, reader))["votes"] == 1

        slug = await contest(world, one)
        entry = await enter(two, slug, "Б")
        await move_to(world, slug, "voting")
        assert (await vote(reader, slug, entry)).status_code == 200
        assert (await numbers(world, reader))["votes"] == 2


async def test_a_judge_is_credited_once_for_each_entry(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    async with (
        someone(world, "judge@example.com", "Суддя") as judge,
        someone(world, "a@example.com", "Ада") as ada,
        someone(world, "b@example.com", "Боян") as boyan,
    ):
        slug = await jury_contest(world, judge)
        entries = [await enter(ada, slug, "А"), await enter(boyan, slug, "Б")]
        await move_to(world, slug, "voting")
        criteria = (await judge.get(f"{CONTESTS}/{slug}")).json()["criteria"]
        marks = {"marks": [1 for _ in criteria]}

        async def mark(entry: str, body: dict[str, Any]) -> None:
            done = await judge.put(f"{CONTESTS}/{slug}/judging/{entry}", json=body)
            assert done.status_code == 200, done.text

        await mark(entries[0], marks)
        await mark(entries[0], marks)
        await mark(entries[1], {"marks": [], "recused": True, "comment": "Знаю автора"})
        assert (await numbers(world, judge))["judged"] == 1
