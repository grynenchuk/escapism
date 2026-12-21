"""Linear contests: who may do what and when, one ballot each, hidden results, places and awards."""

import asyncio
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import func, select, update

from app.modules.awards.models import Award
from app.modules.contests.models import Contest, ContestQualification
from app.modules.contests.repository import ContestRepository
from app.modules.jobs.models import Job
from app.modules.users.models import Role, User
from app.workers.handlers import HANDLERS
from tests.api.conftest import World
from tests.api.test_communities import API, person

CONTESTS = f"{API}/contests"


def _at(**delta: float) -> datetime:
    return datetime.now(UTC) + timedelta(**delta)


async def organiser(world: World, client: httpx.AsyncClient, level: str = "senior") -> None:
    """Confirms this person as an organiser, as an administrator would."""
    me = (await client.get(f"{API}/me")).json()
    async with world.database.session() as session:
        user_id = uuid.UUID(me["id"])
        if await ContestRepository(session).organizer_level(user_id) is None:
            row = ContestQualification(
                user_id=user_id, kind="organizer", level=level, status="active", message="", note=""
            )
            session.add(row)
            await session.commit()


async def contest(world: World, client: httpx.AsyncClient, *, publish: bool = True, **values: Any) -> str:
    """A contest that is taking submissions, or its draft. Unless a scope is given, one from before
    the scopes: open to every signed-in person."""
    await organiser(world, client)
    body = {
        "title": "Осінь",
        "description": "Вірш про осінь",
        "submissions_open_at": _at(hours=-1).isoformat(),
        "submissions_close_at": _at(hours=1).isoformat(),
        "voting_close_at": _at(hours=2).isoformat(),
        **values,
    }
    response = await client.post(CONTESTS, json=body)
    assert response.status_code == 201, response.text
    slug = str(response.json()["slug"])
    if "scope" not in values:
        async with world.database.session() as session:
            await session.execute(update(Contest).where(Contest.slug == slug).values(scope="public"))
            await session.commit()
    if publish:
        published = await client.post(f"{CONTESTS}/{slug}/publish")
        assert published.status_code == 200, published.text
    return slug


async def move_to(world: World, slug: str, phase: str) -> None:
    """Puts the deadlines in the past, as time would."""
    values = {"submissions_close_at": _at(minutes=-2)}
    if phase == "finished":
        values["voting_close_at"] = _at(minutes=-1)
    async with world.database.session() as session:
        await session.execute(update(Contest).where(Contest.slug == slug).values(**values))
        await session.commit()


@asynccontextmanager
async def someone(
    world: World, address: str, alias: str, *, verified: bool = True
) -> AsyncIterator[httpx.AsyncClient]:
    async with world.other_client() as client:
        me = await person(world, client, address, alias)
        if verified:
            async with world.database.session() as session:
                await session.execute(
                    update(User).where(User.id == uuid.UUID(me["id"])).values(email_verified_at=_at())
                )
                await session.commit()
        yield client


async def enter(client: httpx.AsyncClient, slug: str, title: str) -> str:
    response = await client.post(f"{CONTESTS}/{slug}/entries", json={"title": title, "body": "Рядок"})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def vote(client: httpx.AsyncClient, slug: str, *ids: str) -> httpx.Response:
    body = dict(zip(("first", "second", "third"), ids, strict=False))
    return await client.put(f"{CONTESTS}/{slug}/ballot", json=body)


def code(response: httpx.Response) -> tuple[int, str]:
    return response.status_code, response.json()["error"]["code"]


async def test_a_draft_is_its_curators_alone_until_published(world: World) -> None:
    async with world.other_client() as visitor, world.other_client() as closed:
        assert (await visitor.post(CONTESTS, json={"title": "Х"})).status_code == 401
        await person(world, closed, "closed@example.com", "Тиха", public=False)
        assert code(await closed.post(CONTESTS, json={"title": "Х"})) == (403, "profile_private")

        await person(world, world.client, "curator@example.com", "Марта")
        await organiser(world, world.client)
        bad = await world.client.post(CONTESTS, json={"title": "Х", "points_first": 2})
        assert code(bad) == (422, "bad_points")
        empty = await contest(world, world.client, publish=False, description="", voting_close_at=None)
        response = await world.client.post(f"{CONTESTS}/{empty}/publish")
        assert code(response) == (422, "incomplete")
        assert set(response.json()["error"]["fields"]) == {"description", "voting_close_at"}

        slug = await contest(world, world.client, publish=False)
        base = f"{CONTESTS}/{slug}"
        assert (await visitor.get(base)).status_code == 404
        assert (await visitor.get(f"{base}/entries")).status_code == 404
        assert (await visitor.get(CONTESTS)).json()["total"] == 0
        assert (await world.client.get(CONTESTS, params={"mine": True})).json()["total"] == 2

        published = (await world.client.post(f"{base}/publish")).json()
        assert published["phase"] == "submissions" and published["can_manage"] is True
        assert [published[f"points_{n}"] for n in ("first", "second", "third")] == [3, 2, 1]
        seen = (await visitor.get(base)).json()
        assert seen["can_manage"] is False and seen["my_ballot"] is None
        for phase, total in (("submissions", 1), ("voting", 0), ("finished", 0), ("upcoming", 0)):
            assert (await visitor.get(CONTESTS, params={"phase": phase})).json()["total"] == total
        assert code(await world.client.delete(base)) == (409, "not_draft")
        assert (await world.client.delete(f"{CONTESTS}/{empty}")).status_code == 204


async def test_only_the_curator_or_an_administrator_runs_a_contest(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client)
    base = f"{CONTESTS}/{slug}"
    async with world.other_client() as other, world.other_client() as admin:
        me = await person(world, other, "other@example.com", "Леся")
        assert (await other.patch(base, json={"title": "Моя"})).status_code == 403
        assert (await other.post(f"{base}/cancel")).status_code == 403
        boss = await person(world, admin, "admin@example.com", "Адмін")
        await world.grant(boss["id"], Role.ADMINISTRATOR)
        refused = await world.client.patch(base, json={"curator_slug": me["slug"]})
        assert code(refused) == (403, "admin_only")
        moved = await admin.patch(base, json={"curator_slug": me["slug"]})
        assert moved.status_code == 200 and moved.json()["curator"]["slug"] == me["slug"]
        assert (await world.client.patch(base, json={"title": "Знову"})).status_code == 403
        assert (await other.patch(base, json={"title": "Зима"})).json()["title"] == "Зима"
        cancelled = (await other.post(f"{base}/cancel")).json()
        assert cancelled["status"] == "cancelled"
        late = await other.post(f"{base}/entries", json={"title": "А", "body": "Б"})
        assert code(late) == (409, "closed")


async def test_entries_are_changed_until_submissions_close_and_then_only_removed(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client, max_entries_per_author=2)
    base = f"{CONTESTS}/{slug}"
    async with someone(world, "a@example.com", "Ада") as author, world.other_client() as visitor:
        first = await enter(author, slug, "Перший")
        twin = await author.post(f"{base}/entries", json={"title": "Перший", "body": "Б"})
        assert code(twin) == (409, "duplicate_title")
        second = await enter(author, slug, "Другий")
        third = await author.post(f"{base}/entries", json={"title": "Третій", "body": "Б"})
        assert code(third) == (409, "limit_reached")
        long = await author.post(f"{base}/entries", json={"title": "Т", "body": "а" * 20_001})
        assert long.status_code == 422

        changed = await author.patch(f"{base}/entries/{first}", json={"body": "Нове"})
        assert changed.json()["body"] == "Нове"
        foreign = await world.client.patch(f"{base}/entries/{first}", json={"body": "Чуже"})
        assert code(foreign) == (403, "author_only")
        assert (await author.delete(f"{base}/entries/{second}")).status_code == 204

        # With an entry in, the rules are fixed and deadlines only move later.
        assert code(await world.client.patch(base, json={"points_first": 10})) == (409, "locked")
        sooner = {"submissions_close_at": _at(minutes=30).isoformat()}
        assert code(await world.client.patch(base, json=sooner)) == (409, "only_extend")
        passed = {"submissions_open_at": _at(hours=-2).isoformat()}
        assert code(await world.client.patch(base, json=passed)) == (409, "only_extend")
        later = {"voting_close_at": _at(hours=5).isoformat()}
        assert (await world.client.patch(base, json=later)).status_code == 200

        await move_to(world, slug, "voting")
        assert code(await author.patch(f"{base}/entries/{first}", json={"body": "Пізно"})) == (409, "closed")
        assert code(await author.delete(f"{base}/entries/{first}")) == (409, "closed")
        bare = await world.client.delete(f"{base}/entries/{first}")
        assert code(bare) == (422, "reason_required")
        gone = await world.client.request("DELETE", f"{base}/entries/{first}", json={"reason": "Не вірш"})
        assert gone.status_code == 204
        assert (await visitor.get(f"{base}/entries")).json()["total"] == 0
        own = (await author.get(f"{base}/entries")).json()["items"]
        assert [(item["status"], item["removed_reason"]) for item in own] == [("removed", "Не вірш")]


async def test_poems_stay_sealed_until_submissions_close(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client)
    url = f"{CONTESTS}/{slug}/entries"

    async def titles(client: httpx.AsyncClient) -> list[str]:
        page = (await client.get(url)).json()
        assert page["total"] == len(page["items"])
        return sorted(item["title"] for item in page["items"])

    async with (
        someone(world, "a@example.com", "Ада") as ada,
        someone(world, "b@example.com", "Богдан") as bohdan,
        world.other_client() as visitor,
    ):
        await enter(ada, slug, "Адин")
        await enter(bohdan, slug, "Богданів")
        assert await titles(visitor) == []
        assert await titles(ada) == ["Адин"]
        # The curator may have to remove one.
        assert await titles(world.client) == ["Адин", "Богданів"]
        # Everyone is still told how many there are.
        assert (await visitor.get(f"{CONTESTS}/{slug}")).json()["entries_count"] == 2

        await move_to(world, slug, "voting")
        for client in (visitor, ada, world.client):
            assert await titles(client) == ["Адин", "Богданів"]


async def test_a_ballot_is_one_complete_final_and_never_for_oneself(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client)
    async with (
        someone(world, "a@example.com", "Ада") as ada,
        someone(world, "b@example.com", "Боян") as boyan,
        someone(world, "c@example.com", "Віра") as vira,
        someone(world, "d@example.com", "Гнат") as hnat,
        someone(world, "r@example.com", "Роман") as reader,
        someone(world, "u@example.com", "Уля", verified=False) as unverified,
    ):
        a, b = await enter(ada, slug, "А"), await enter(boyan, slug, "Б")
        c, d = await enter(vira, slug, "В"), await enter(hnat, slug, "Г")
        assert code(await vote(reader, slug, a, b, c)) == (409, "closed")

        await move_to(world, slug, "voting")
        assert code(await vote(unverified, slug, a, b, c)) == (403, "email_unverified")
        assert code(await vote(ada, slug, a, b, c)) == (422, "bad_ballot")  # own entry
        assert code(await vote(reader, slug, a, a, b)) == (422, "bad_ballot")
        assert code(await vote(reader, slug, a, b)) == (422, "bad_ballot")
        assert code(await vote(reader, slug, a, b, str(uuid.uuid4()))) == (422, "bad_ballot")
        gap = await reader.put(f"{CONTESTS}/{slug}/ballot", json={"first": a, "third": b})
        assert code(gap) == (422, "bad_ballot")

        both = await asyncio.gather(vote(reader, slug, a, b, c), vote(reader, slug, d, c, b))
        assert sorted(response.status_code for response in both) == [200, 409]
        cast = next(response for response in both if response.status_code == 200).json()
        assert (await reader.get(f"{CONTESTS}/{slug}")).json()["my_ballot"] == cast["my_ballot"]
        assert code(await vote(reader, slug, a, b, c)) == (409, "duplicate")

        await move_to(world, slug, "finished")
        assert code(await vote(ada, slug, b, c, d)) == (409, "closed")


async def test_results_stay_hidden_until_voting_ends_and_the_order_is_each_viewers_own(
    world: World,
) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client, max_entries_per_author=3)
    base = f"{CONTESTS}/{slug}"
    async with someone(world, "a@example.com", "Ада") as author:
        for title in ("А", "Б", "В"):
            await enter(author, slug, title)
        for title in ("Г", "Д", "Е"):
            await enter(world.client, slug, title)
    await move_to(world, slug, "voting")
    orders = []
    async with world.other_client() as visitor:
        for client in (world.client, visitor):
            seen = [item["title"] for item in (await client.get(f"{base}/entries")).json()["items"]]
            again = (await client.get(f"{base}/entries", params={"limit": 3, "offset": 3})).json()
            assert [item["title"] for item in again["items"]] == seen[3:]
            orders.append(seen)
            assert code(await client.get(f"{base}/results")) == (409, "not_finished")
    assert sorted(orders[0]) == sorted(orders[1]) == ["А", "Б", "В", "Г", "Д", "Е"]
    # Nothing shown during voting carries a score.
    shown = (await world.client.get(base)).json()
    listed = (await world.client.get(f"{base}/entries")).json()["items"][0]
    assert not {"points", "place", "votes", "ballots_count"} & (set(shown) | set(listed))


async def test_places_ties_removed_entries_and_awards_confirmed_once(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client, max_entries_per_author=3)
    base = f"{CONTESTS}/{slug}"
    async with (
        someone(world, "a@example.com", "Ада") as ada,
        someone(world, "b@example.com", "Боян") as boyan,
        someone(world, "r@example.com", "Роман") as one,
        someone(world, "s@example.com", "Соня") as two,
        someone(world, "t@example.com", "Тарас") as three,
    ):
        x, y, z = [await enter(ada, slug, title) for title in ("X", "Y", "Z")]
        w, v = await enter(boyan, slug, "W"), await enter(boyan, slug, "V")
        bad = await enter(world.client, slug, "Зайвий")
        await move_to(world, slug, "voting")
        assert (await vote(one, slug, x, y, z)).status_code == 200
        assert (await vote(two, slug, z, w, y)).status_code == 200
        assert (await vote(three, slug, bad, v, w)).status_code == 200
        removed = await world.client.request("DELETE", f"{base}/entries/{bad}", json={"reason": "Плагіат"})
        assert removed.status_code == 204
        await move_to(world, slug, "finished")

        results = (await ada.get(f"{base}/results")).json()
        rows = [(row["entry"]["title"], row["points"], row["place"]) for row in results["items"]]
        # Z has 4. X and Y both have 3, and X has the first place. W has 3 too, with no first place,
        # exactly as Y: they share. V has 2. The removed entry's first place counts for nobody.
        assert results["ballots_count"] == 3
        assert rows == [("Z", 4, 1), ("X", 3, 2), ("Y", 3, 3), ("W", 3, 3), ("V", 2, 5)]

        async with world.database.session() as session:
            contest_id = await session.scalar(select(Contest.id).where(Contest.slug == slug))
            jobs = await session.scalar(select(func.count()).where(Job.kind == "contests.awards"))
            assert jobs == 1  # asked for when the contest was published
        for _ in range(2):
            async with world.database.session() as session:
                summary = await HANDLERS["contests.awards"](session, {"contest": str(contest_id)})
                await session.commit()
                assert summary == "already announced"
        # The ballots alone give nothing: the curator has to confirm.
        slug_of_ada = (await ada.get(f"{API}/me")).json()["slug"]
        assert (await one.get(f"{API}/authors/{slug_of_ada}/awards")).json() == []

        proposed = (await world.client.get(f"{base}/decisions")).json()
        assert [d["place"] for d in proposed["decisions"]] == [1, 2, 3, 3]
        confirmed = await world.client.post(f"{base}/confirm", json={"decisions": proposed["decisions"]})
        assert confirmed.status_code == 204, confirmed.text
        awards = (await one.get(f"{API}/authors/{slug_of_ada}/awards")).json()
        assert sorted((a["entry_title"], a["place"]) for a in awards) == [("X", 2), ("Y", 3), ("Z", 1)]
        assert {(a["contest_title"], a["contest_slug"]) for a in awards} == {("Осінь", slug)}
        assert all(a["certificate"] for a in awards)
        async with world.database.session() as session:
            assert await session.scalar(select(func.count()).select_from(Award)) == 4
        assert code(await world.client.patch(base, json={"title": "Пізно"})) == (409, "closed")


async def test_the_job_announces_results_and_entries_without_points_have_no_place(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client, max_entries_per_author=2)
    async with someone(world, "a@example.com", "Ада") as ada, someone(world, "r@example.com", "Р") as one:
        first = await enter(ada, slug, "Один")
        await move_to(world, slug, "voting")
        assert (await vote(one, slug, first)).status_code == 200  # only one entry to choose
        async with world.database.session() as session:
            contest_id = str(await session.scalar(select(Contest.id).where(Contest.slug == slug)))
            early = await HANDLERS["contests.awards"](session, {"contest": contest_id})
            assert early == "voting is not over"
        await move_to(world, slug, "finished")
        async with world.database.session() as session:
            assert await HANDLERS["contests.awards"](session, {"contest": contest_id}) == "announced: 1"
            await session.commit()
        slug_of_ada = (await ada.get(f"{API}/me")).json()["slug"]
        assert (await one.get(f"{API}/authors/{slug_of_ada}/awards")).json() == []

    empty = await contest(world, world.client)
    await enter(world.client, empty, "Тиша")
    await move_to(world, empty, "finished")
    row = (await world.client.get(f"{CONTESTS}/{empty}/results")).json()["items"][0]
    assert (row["points"], row["place"]) == (0, None)


async def test_limits_hold_when_requests_arrive_together(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client, max_participants=1, max_entries_per_author=2)
    url = f"{CONTESTS}/{slug}/entries"
    async with someone(world, "a@example.com", "Ада") as ada, someone(world, "b@example.com", "Б") as boyan:
        both = await asyncio.gather(
            ada.post(url, json={"title": "А", "body": "1"}), boyan.post(url, json={"title": "Б", "body": "2"})
        )
        assert sorted(response.status_code for response in both) == [201, 409]
        winner = ada if both[0].status_code == 201 else boyan
        more = await asyncio.gather(
            *(winner.post(url, json={"title": f"Ще {n}", "body": "3"}) for n in range(3))
        )
        assert sorted(response.status_code for response in more) == [201, 409, 409]
        assert (await ada.get(f"{CONTESTS}/{slug}")).json()["entries_count"] == 2
