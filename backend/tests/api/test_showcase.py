"""The work of the day and of the week: readers decide, editors may overrule, and money has no say."""

from collections.abc import AsyncIterator
from contextlib import AsyncExitStack
from datetime import date, timedelta
from typing import Any

import httpx
import pytest

from app.modules.showcase.models import PickKind
from app.modules.showcase.repository import Bar
from app.modules.users.models import Role
from app.modules.wallet.rewards import today
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_posts import code

ADMIN = f"{API}/admin/showcase"


@pytest.fixture(autouse=True)
def low_bar(monkeypatch: pytest.MonkeyPatch) -> None:
    """The rules of choosing are tried with a handful of readers; the real bar has a test of its own."""
    bar = Bar(people=5, deep=0, words=0, voter_age=timedelta(0))
    monkeypatch.setattr("app.modules.showcase.service.BARS", dict.fromkeys(PickKind, bar))
    monkeypatch.setattr(
        "app.modules.showcase.service.TOP_BAR", Bar(people=1, deep=0, words=0, voter_age=timedelta(0))
    )


def move(monkeypatch: pytest.MonkeyPatch, day: date) -> None:
    monkeypatch.setattr("app.modules.showcase.service.today", lambda: day)


async def publish(client: httpx.AsyncClient, title: str) -> dict[str, Any]:
    work = (await client.post(f"{API}/me/works", json={"format": "post", "title": title})).json()
    await client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Рядок"})
    answer = await client.post(f"{API}/manage/works/{work['id']}/publish")
    assert answer.status_code == 200, answer.text
    return dict(work)


async def mark(clients: list[httpx.AsyncClient], work: dict[str, Any], *marks: str) -> None:
    for client in clients:
        for one in marks:
            assert (await client.put(f"{API}/works/{work['slug']}/{one}")).status_code == 204


async def shown(world: World) -> tuple[str | None, str | None]:
    body = (await world.client.get(f"{API}/showcase")).json()
    return tuple(body[one] and body[one]["title"] for one in ("day", "week"))


@pytest.fixture
async def readers(world: World) -> AsyncIterator[list[httpx.AsyncClient]]:
    async with AsyncExitStack() as stack:
        clients = [await stack.enter_async_context(world.other_client()) for _ in range(6)]
        for at, client in enumerate(clients):
            await person(world, client, f"reader{at}@example.com", f"Читач {at}")
        yield clients


@pytest.fixture
async def editor(world: World) -> AsyncIterator[httpx.AsyncClient]:
    async with world.other_client() as client:
        me = await person(world, client, "editor@example.com", "Редакція")
        await world.grant(me["id"], Role.EDITOR)
        yield client


async def test_readers_choose_the_work_of_the_day_and_the_newest_is_not_enough(
    world: World, readers: list[httpx.AsyncClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    loved, liked = await publish(world.client, "Улюблений"), await publish(world.client, "Просто гарний")
    await mark(readers[:5], loved, "like", "save")
    await mark(readers, liked, "like")
    await publish(world.client, "Щойно написаний")
    # Today was decided by the days before it, when none of this had happened.
    assert await shown(world) == (None, None)

    move(monkeypatch, today() + timedelta(days=1))
    assert (await shown(world))[0] == "Улюблений"
    # Decided once: what happens during the day changes nothing.
    for client in readers:
        await client.delete(f"{API}/works/{loved['slug']}/save")
        await client.delete(f"{API}/works/{loved['slug']}/like")
    assert (await shown(world))[0] == "Улюблений"
    # The next day neither the same work nor the same author wins again.
    move(monkeypatch, today() + timedelta(days=2))
    assert (await shown(world))[0] is None

    move(monkeypatch, today() + timedelta(days=7 - today().weekday()))
    assert (await shown(world))[1] == "Просто гарний"


async def test_too_few_people_and_the_authors_own_marks_decide_nothing(
    world: World, readers: list[httpx.AsyncClient], editor: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    work = await publish(world.client, "Вірш")
    await mark(readers[:4], work, "like", "save", "repost")
    await mark([world.client], work, "like", "save")
    tomorrow = today() + timedelta(days=1)
    move(monkeypatch, tomorrow)
    assert (await shown(world))[0] is None
    [only] = (await editor.get(f"{ADMIN}/candidates?kind=day&starts={tomorrow}")).json()
    # One person is one vote, their strongest act.
    assert (only["people"], only["score"], only["likes"], only["enough"]) == (4, 12.0, 4, False)


async def test_a_vote_of_someone_who_likes_everything_is_lighter(
    world: World, readers: list[httpx.AsyncClient], editor: httpx.AsyncClient
) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    works = [await publish(world.client, f"Вірш {at}") for at in range(20)]
    for work in works:
        await mark(readers[:1], work, "like")
    await mark(readers[1:2], works[0], "like")
    tomorrow = today() + timedelta(days=1)
    best, second, *_ = (await editor.get(f"{ADMIN}/candidates?kind=day&starts={tomorrow}")).json()
    assert (best["title"], best["score"], second["score"]) == ("Вірш 0", 1.5, 0.5)


async def test_an_editor_replaces_plans_and_gives_the_choice_back(
    world: World, readers: list[httpx.AsyncClient], editor: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    first, second = await publish(world.client, "Перший"), await publish(world.client, "Другий")
    await mark(readers[:5], first, "save")
    await mark(readers[:5], second, "like")
    day = today() + timedelta(days=1)
    move(monkeypatch, day)
    assert (await shown(world))[0] == "Перший"

    url = f"{ADMIN}/picks/day/{day}"
    body = {"work_id": second["id"], "reason": "До свята"}
    assert (await editor.put(url, json={"work_id": second["id"], "reason": ""})).status_code == 422
    assert (await editor.put(url, json=body)).status_code == 204
    assert (await shown(world))[0] == "Другий"
    later = f"{ADMIN}/picks/day/{day + timedelta(days=3)}"
    assert code(await editor.put(later, json=body)) == (409, "already_picked")
    assert (await editor.put(later, json={**body, "work_id": first["id"]})).status_code == 204
    past = f"{ADMIN}/picks/day/{day - timedelta(days=1)}"
    assert code(await editor.put(past, json=body)) == (409, "past_period")
    sunday = day + timedelta(days=6 - day.weekday())
    assert (await editor.put(f"{ADMIN}/picks/week/{sunday}", json=body)).status_code == 422

    state = (await editor.get(ADMIN)).json()
    assert (state["day"]["title"], state["day"]["source"], state["day"]["reason"]) == (
        "Другий",
        "editor",
        "До свята",
    )
    assert [one["title"] for one in state["upcoming"]] == ["Перший"]
    assert (await editor.delete(later)).status_code == 204
    assert (await editor.delete(url)).status_code == 204
    assert (await shown(world))[0] == "Перший"

    # An excluded work leaves at once, and the next best takes its place.
    mark_url = f"{ADMIN}/marks/{first['id']}"
    answer = await editor.put(mark_url, json={"kind": "excluded", "reason": "Накрутка"})
    assert answer.status_code == 204, answer.text
    assert (await shown(world))[0] == "Другий"
    assert code(await editor.put(later, json={**body, "work_id": first["id"]})) == (409, "excluded")
    assert (await editor.delete(mark_url)).status_code == 204

    move(monkeypatch, day + timedelta(days=1))
    past_days = (await editor.get(f"{ADMIN}/history?kind=day")).json()
    assert [(one["title"], one["people"]) for one in past_days["items"]] == [("Другий", 5)]


async def test_recognised_works_are_liked_by_many_or_chosen_by_the_editors(
    world: World, readers: list[httpx.AsyncClient], editor: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    liked, chosen, plain = [await publish(world.client, title) for title in ("Люблений", "Обраний", "Тихий")]
    monkeypatch.setattr("app.modules.showcase.service.MIN_LIKES", 6)
    await mark(readers, liked, "like")
    await mark(readers[:5], plain, "like")

    async def recognised() -> dict[str, tuple[int, bool]]:
        body = (await world.client.get(f"{API}/showcase")).json()
        return {one["work"]["title"]: (one["likes"], one["chosen"]) for one in body["recognised"]}

    assert await recognised() == {"Люблений": (6, False)}
    url = f"{ADMIN}/marks/{chosen['id']}"
    assert (await editor.put(url, json={"kind": "chosen", "reason": "Сильний текст"})).status_code == 204
    assert (await editor.get(url)).json() == {"kind": "chosen", "reason": "Сильний текст"}
    assert await recognised() == {"Люблений": (6, False), "Обраний": (0, True)}
    # What is no longer public is shown to nobody.
    await world.client.post(f"{API}/manage/works/{chosen['id']}/unpublish")
    assert await recognised() == {"Люблений": (6, False)}


async def test_only_editors_control_the_showcase(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    work = await publish(world.client, "Вірш")
    body = {"work_id": work["id"], "reason": "Бо мій"}
    for answer in (
        await world.client.get(ADMIN),
        await world.client.get(f"{ADMIN}/history?kind=day"),
        await world.client.get(f"{ADMIN}/candidates?kind=day&starts={today()}"),
        await world.client.put(f"{ADMIN}/picks/day/{today()}", json=body),
        await world.client.delete(f"{ADMIN}/picks/day/{today()}"),
        await world.client.put(f"{ADMIN}/marks/{work['id']}", json={"kind": "chosen", "reason": "Бо мій"}),
        await world.client.delete(f"{ADMIN}/marks/{work['id']}"),
    ):
        assert answer.status_code == 403


async def test_the_best_of_all_time_go_by_readers_responses(
    world: World, readers: list[httpx.AsyncClient]
) -> None:
    async with world.other_client() as author:
        await person(world, author, "best@example.com", "Ліна")
        quiet = await publish(author, "Тихий")
        loved = await publish(author, "Улюблений")
        await publish(author, "Нечитаний")
        await mark(readers[:1], quiet, "like")
        await mark(readers[:2], loved, "like", "save")

        top = (await world.client.get("/api/v1/showcase")).json()["top"]

    assert [row["work"]["title"] for row in top] == ["Улюблений", "Тихий"]
    assert top[0]["likes"] == 2


async def test_the_real_bar_asks_for_deeper_responses_and_older_accounts(
    world: World, readers: list[httpx.AsyncClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    async with world.other_client() as author:
        await person(world, author, "strict@example.com", "Ліна")
        work = await publish(author, "Вірш")
        await mark(readers, work, "like")

        async def top(**bar: Any) -> list[str]:
            monkeypatch.setattr("app.modules.showcase.service.TOP_BAR", Bar(**bar))
            body = (await world.client.get(f"{API}/showcase")).json()
            return [row["work"]["title"] for row in body["top"]]

        young = timedelta(0)
        assert await top(people=6, deep=0, words=0, voter_age=young) == ["Вірш"]
        assert await top(people=7, deep=0, words=0, voter_age=young) == []
        assert await top(people=6, deep=1, words=0, voter_age=young) == []
        assert await top(people=6, deep=0, words=20, voter_age=young) == []
        assert await top(people=1, deep=0, words=0, voter_age=timedelta(days=3)) == []
