"""The author of the week and the new voice: earned by readers' marks, and only once."""

from datetime import date, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import text

from app.modules.wallet.rewards import today
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_showcase import mark, publish, readers

__all__ = ["readers"]  # the fixture


async def author(world: World, client: httpx.AsyncClient, email: str, alias: str) -> str:
    me = await person(world, client, email, alias)
    assert (await client.patch(f"{API}/me", json={"is_public": True})).status_code == 200
    return str(me["slug"])


async def spotlight(world: World) -> tuple[Any, Any]:
    body = (await world.client.get(f"{API}/spotlight")).json()
    return tuple(body[one] and body[one]["slug"] for one in ("author", "voice"))


def weeks_later(monkeypatch: pytest.MonkeyPatch, weeks: int) -> None:
    day: date = today() + timedelta(weeks=weeks)
    monkeypatch.setattr("app.modules.spotlight.service.today", lambda: day)


async def test_the_best_of_last_week_are_chosen_and_keep_an_award(
    world: World, readers: list[httpx.AsyncClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    ada, bohdan = world.client, world.other_client()
    first = await author(world, ada, "a@example.com", "Ада")
    second = await author(world, bohdan, "b@example.com", "Богдан")
    # Four likes over two works are two for each; one repost for a single work is three.
    for title in ("Один", "Два"):
        await mark(readers[:2], await publish(ada, title), "like")
    await mark(readers[:1], await publish(bohdan, "Три"), "repost")

    assert await spotlight(world) == (None, None)  # this week was chosen by the empty one before it
    weeks_later(monkeypatch, 1)
    # Somebody who has the week does not take the other place too.
    assert await spotlight(world) == (second, first)
    assert await spotlight(world) == (second, first)

    listed = (await world.client.get(f"{API}/spotlight/authors")).json()
    assert [row["author"]["slug"] for row in listed] == [second]

    awards = (await world.client.get(f"{API}/authors/{second}/awards")).json()
    assert [(a["kind"], a["title"].split(" · ")[0]) for a in awards] == [("laureate", "Автор тижня")]
    awards = (await world.client.get(f"{API}/authors/{first}/awards")).json()
    assert [a["title"].split(" · ")[0] for a in awards] == ["Новий голос"]

    assert (await bohdan.patch(f"{API}/me", json={"is_public": False})).status_code == 200
    assert await spotlight(world) == (None, first)


async def test_nobody_is_chosen_twice_and_own_marks_do_not_count(
    world: World, readers: list[httpx.AsyncClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    slug = await author(world, world.client, "a@example.com", "Ада")
    work = await publish(world.client, "Один")
    await world.client.put(f"{API}/works/{work['slug']}/like")
    weeks_later(monkeypatch, 1)
    assert await spotlight(world) == (None, None)

    # The same week looked at again, as if it had not been decided, with Ada chosen long ago.
    await mark(readers[:3], work, "like")
    async with world.database.session() as session:
        await session.execute(text("delete from app.week_spotlights"))
        await session.commit()
    assert (await spotlight(world))[0] == slug
    async with world.database.session() as session:
        await session.execute(text("update app.week_spotlights set week = week - 70"))
        await session.commit()
    assert await spotlight(world) == (None, slug)  # still a new voice, no longer the author of the week


async def test_an_author_sees_their_own_week(
    world: World, readers: list[httpx.AsyncClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    await author(world, world.client, "a@example.com", "Ада")
    one = await publish(world.client, "Один")
    await publish(world.client, "Два")
    await mark(readers[:2], one, "like")
    await mark(readers[:1], one, "repost")
    await world.client.put(f"{API}/works/{one['slug']}/like")  # one's own does not count

    mine = (await world.client.get(f"{API}/me/spotlight")).json()
    assert sorted((work["title"], work["points"]) for work in mine["works"]) == [("Два", 0), ("Один", 5)]
    assert (mine["average"], mine["voice_points"], mine["voice_eligible"]) == (2.5, 5, True)
    assert mine["won_week"] is None

    weeks_later(monkeypatch, 1)
    mine = (await world.client.get(f"{API}/me/spotlight")).json()
    assert (mine["won_week"], mine["works"], mine["voice_points"]) == (mine["week"], [], 0)
    async with world.other_client() as guest:
        assert (await guest.get(f"{API}/me/spotlight")).status_code == 401
