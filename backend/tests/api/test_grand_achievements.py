"""Achievements for what people do besides publishing, and the job that counts them."""

import httpx
from sqlalchemy import func, select, update

from app.modules.achievements import rules
from app.modules.achievements.models import Achievement
from app.modules.achievements.signals import REFRESH_JOB
from app.modules.jobs.models import Job, JobStatus
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_honours import OTHER_POEM, POEM, earned, honours, publish, writer
from tests.api.test_reader_achievements import REMARK, numbers, say, work_slug

CHAT = f"{API}/chat/channels/general/messages"


async def count_now(world: World) -> int:
    """Runs the waiting counts as if their time had come."""
    async with world.database.session() as session:
        due = (
            update(Job)
            .where(Job.kind == REFRESH_JOB, Job.status == JobStatus.PENDING)
            .values(run_after=func.now())
            .returning(Job.id)
        )
        found = list(await session.scalars(due))
        await session.commit()
    world.announced.sent.extend(found)
    await world.run_jobs()
    return len(found)


async def ok(response: httpx.Response) -> None:
    assert response.is_success, response.text


async def test_every_rule_names_known_numbers_and_stands_alone(world: World) -> None:
    async with world.database.session() as session:
        rows = list(await session.scalars(select(Achievement)))
    assert len(rows) > 300
    for row in rows:
        assert row.conditions and all(c["metric"] in rules.METRICS for c in row.conditions), row.code
        assert row.title and row.description and row.meaning, row.code
    for unique in ([r.title for r in rows], [str(r.conditions) for r in rows]):
        assert not {one for one in unique if unique.count(one) > 1}


async def test_what_a_reader_does_is_counted_a_little_later(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    slug = await work_slug(world, await publish(world.client, POEM))
    await publish(world.client, OTHER_POEM)
    async with world.other_client() as reader:
        fan = await person(world, reader, "r@example.com", "Роман")
        for _ in range(2):
            await ok(await reader.put(f"{API}/works/{slug}/like"))
            await ok(await reader.put(f"{API}/works/{slug}/save"))
        await ok(await reader.put(f"{API}/follows/{me['slug']}"))
        await say(reader, body=REMARK, work_slug=slug)
        await ok(await reader.post(CHAT, json={"body": "Вітаю!"}))
        await ok(await world.client.put(f"{API}/follows/{fan['slug']}"))
        await count_now(world)
        saved = await numbers(world, reader)
        names = ("likes_given", "saves", "following", "friends", "chat_days", "visits", "best_work")
        assert [saved[name] for name in names] == [1, 1, 1, 1, 1, 1, 0]
        assert {"Тепле серце", "Закладка", "Рибалка рибалку", "Усім привіт!"} <= earned(
            await honours(reader, fan["slug"])
        )
        # Nothing new has happened, so nothing waits.
        assert await count_now(world) == 0
    saved = await numbers(world, world.client)
    mine = ("commenters", "best_work", "friends", "likes_given", "miniatures", "poem_day")
    assert [saved[name] for name in mine] == [1, 1, 1, 0, 2, 2]


async def test_ones_own_works_earn_nothing_from_oneself(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    slug = await work_slug(world, await publish(world.client, POEM))
    await ok(await world.client.put(f"{API}/works/{slug}/like"))
    await ok(await world.client.put(f"{API}/works/{slug}/save"))
    await say(world.client, body=REMARK, work_slug=slug)
    await count_now(world)
    saved = await numbers(world, world.client)
    for name in ("likes_given", "saves", "commenters", "best_work", "replies"):
        assert saved[name] == 0, name


async def test_letters_and_conversations(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    async with world.other_client() as other:
        await person(world, other, "r@example.com", "Роман")
        opened = await other.post(f"{API}/conversations", json={"slug": me["slug"]})
        await ok(opened)
        url = f"{API}/conversations/{opened.json()['id']}/messages"
        await ok(await other.post(url, json={"body": "Привіт"}))
        await count_now(world)
        assert (await numbers(world, other))["dialogues"] == 0  # nobody has answered yet
        await ok(await world.client.post(url, json={"body": "Вітаю"}))
        await ok(await world.client.post(f"{API}/me/rewards/letter", json={"envelope": 1}))
        await world.client.get(f"{API}/me/honours")
        saved = await numbers(world, world.client)
        assert (saved["dialogues"], saved["letters"]) == (1, 1)
