"""Duels of teams, the ranking and the themes of the week."""

import uuid
from datetime import timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import select, update

from app import legacy_activities
from app.modules.duels import weekly
from app.modules.duels.models import WeekTheme
from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API
from tests.api.test_contests import code
from tests.api.test_duels import DUELS, TEXT, end_voting, fight, verify
from tests.api.test_duels import challenge as call_out
from tests.api.test_honours import writer

Person = tuple[httpx.AsyncClient, str, str]


async def people(world: World, count: int) -> list[Person]:
    found = []
    for n in range(count):
        client = world.client if n == 0 else world.other_client()
        me = await writer(world, client, f"p{n}@example.com", f"Автор {n}")
        await verify(world, me["id"])
        found.append((client, str(me["slug"]), str(me["id"])))
    return found


async def ranking(client: httpx.AsyncClient, period: str = "all") -> dict[str, Any]:
    response = await client.get(f"{DUELS}/ranking", params={"period": period})
    assert response.status_code == 200, response.text
    return dict(response.json())


def places(table: dict[str, Any]) -> dict[str, tuple[int, float]]:
    return {row["author"]["slug"]: (row["place"], row["score"]) for row in table["items"]}


async def test_two_against_two(world: World) -> None:
    (a, a_slug, _), (b, b_slug, _), (c, c_slug, _), (d, d_slug, _), *readers = await people(world, 7)
    asked = {"opponent_slug": c_slug, "theme": "Перший сніг", "team_size": 2}
    assert code(await a.post(DUELS, json=asked))[0] == 422  # nobody beside the captain
    assert code(await a.post(DUELS, json={**asked, "teammates": [c_slug]}))[0] == 422
    made = await a.post(DUELS, json={**asked, "teammates": [b_slug]})
    assert made.status_code == 201, made.text
    duel = f"{DUELS}/{made.json()['id']}"
    assert [n["kind"] for n in (await b.get(f"{API}/notifications")).json()] == ["team_invite"]
    assert (await d.get(duel)).status_code == 404

    assert code(await c.post(f"{duel}/accept"))[0] == 422  # a team of their own is needed
    gathering = await c.post(f"{duel}/accept", json={"teammates": [d_slug]})
    assert gathering.status_code == 200, gathering.text
    assert gathering.json()["phase"] == "pending"
    assert (await b.post(f"{duel}/accept")).json()["phase"] == "pending"

    # Someone who will not play leaves a place, and the captain calls another.
    assert (await d.post(f"{duel}/decline")).status_code == 200
    assert (await d.get(duel)).status_code == 404
    assert (await b.post(f"{duel}/members", json={"slug": d_slug})).status_code == 403
    assert (await a.post(f"{duel}/members", json={"slug": d_slug})).status_code == 409  # no room
    assert (await c.post(f"{duel}/members", json={"slug": d_slug})).status_code == 200
    assert (await c.delete(f"{duel}/members/{d_slug}")).status_code == 200
    assert (await c.post(f"{duel}/members", json={"slug": d_slug})).status_code == 200
    assert (await d.post(f"{duel}/accept")).json()["phase"] == "writing"

    for client in (a, c, d):
        sent = await client.put(f"{duel}/text", json={"title": "Сніг", "body": TEXT})
        assert sent.json()["phase"] == "writing"
        assert len(sent.json()["texts"]) == 1  # not even a teammate's
    last = await b.put(f"{duel}/text", json={"title": "Сніг", "body": TEXT})
    assert last.json()["phase"] == "voting" and len(last.json()["texts"]) == 4

    assert (await d.post(f"{duel}/vote", json={"author_slug": a_slug})).status_code == 403
    for reader, _, _ in readers:
        voted = await reader.post(f"{duel}/vote", json={"author_slug": d_slug})  # for the whole side
        assert voted.json()["my_vote"] == c_slug, voted.text
    assert await end_voting(world, made.json()["id"]) == "win"
    result = (await a.get(duel)).json()
    assert result["winner"] == c_slug and result["votes"] == {a_slug: 0, c_slug: 3}

    table = await ranking(b)
    assert places(table) == {c_slug: (1, 1.0), d_slug: (1, 1.0)}
    assert table["mine"] is None
    assert (await ranking(d, "month"))["mine"]["wins"] == 1


async def test_a_side_with_one_text_still_plays(world: World) -> None:
    (a, _, _), (b, b_slug, _), (c, c_slug, _), (d, d_slug, _) = await people(world, 4)
    asked = {"opponent_slug": c_slug, "theme": "Тиша", "team_size": 2, "teammates": [b_slug]}
    made = (await a.post(DUELS, json=asked)).json()["id"]
    await c.post(f"{DUELS}/{made}/accept", json={"teammates": [d_slug]})
    for client in (b, d):
        assert (await client.post(f"{DUELS}/{made}/accept")).status_code == 200
    for client in (b, c):
        await client.put(f"{DUELS}/{made}/text", json={"title": "Сам", "body": TEXT})
    assert await end_voting(world, made) == "few_votes"


async def test_a_draw_is_half_a_point_and_silence_nothing(world: World) -> None:
    (a, a_slug, _), (b, b_slug, _), *readers = await people(world, 6)
    duel = await call_out(a, b_slug)
    await fight(a, b, duel)
    for n, (reader, _, _) in enumerate(readers):
        choice = a_slug if n % 2 else b_slug
        assert (await reader.post(f"{DUELS}/{duel}/vote", json={"author_slug": choice})).status_code == 200
    assert await end_voting(world, duel) == "draw"
    quiet = await call_out(a, b_slug)
    await fight(a, b, quiet)
    assert await end_voting(world, quiet) == "few_votes"
    assert places(await ranking(a)) == {a_slug: (1, 0.5), b_slug: (1, 0.5)}


async def move(world: World, theme: str, days: int) -> None:
    """Moves a theme to another week by whole weeks, or the clock's phase with it."""
    async with world.database.session() as session:
        await session.execute(
            update(WeekTheme)
            .where(WeekTheme.id == uuid.UUID(theme))
            .values(week=weekly.this_week() + timedelta(days=days))
        )
        await session.commit()


async def test_anyone_joins_a_theme_of_the_week(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    now = "writing"
    monkeypatch.setattr(weekly, "phase_of", lambda week, _: now if week == weekly.this_week() else "finished")
    crowd = await people(world, 5)
    a, a_slug, _ = crowd[0]
    seen = (await a.get(f"{DUELS}/themes")).json()
    assert len(seen["current"]) == 3 and not seen["can_manage"]
    assert len((await a.get(f"{DUELS}/themes")).json()["current"]) == 3
    theme = f"{DUELS}/themes/{seen['current'][0]['id']}"

    short = await a.put(f"{theme}/entry", json={"title": "Я", "body": "Замало"})
    assert short.status_code == 422
    for client, _, _ in crowd[:3]:
        sent = await client.put(f"{theme}/entry", json={"title": "Мій", "body": TEXT})
        assert sent.status_code == 200, sent.text
        assert len(sent.json()["entries"]) == 1
    assert (await crowd[2][0].delete(f"{theme}/entries/{a_slug}")).status_code == 403
    gone = await crowd[2][0].delete(f"{theme}/entries/{crowd[2][1]}")
    assert len(gone.json()["authors"]) == 2
    assert (await a.post(f"{theme}/vote", json={"author_slug": crowd[1][1]})).status_code == 409

    now = "voting"
    assert (await a.put(f"{theme}/entry", json={"title": "Пізно", "body": TEXT})).status_code == 409
    assert (await a.post(f"{theme}/vote", json={"author_slug": a_slug})).status_code == 403
    for client, _, _ in crowd[1:4]:
        voted = await client.post(f"{theme}/vote", json={"author_slug": a_slug})
        assert voted.status_code == 200, voted.text
        assert voted.json()["entries"][0]["votes"] is None
    assert (await crowd[3][0].post(f"{theme}/vote", json={"author_slug": a_slug})).status_code == 409

    await move(world, seen["current"][0]["id"], -7)
    done = (await a.get(theme)).json()
    assert done["outcome"] == "win" and [w["slug"] for w in done["winners"]] == [a_slug]
    assert places(await ranking(a)) == {a_slug: (1, 1.0)}
    notes = (await a.get(f"{API}/notifications")).json()
    assert [n["link"] for n in notes if n["kind"] == "honour_granted"] == [f"/duels/themes/{done['id']}"]


async def test_administrators_name_themes_in_advance(world: World) -> None:
    (a, _, a_id), (b, _, _) = await people(world, 2)
    later = weekly.this_week() + timedelta(days=9)
    body = {"week": later.isoformat(), "title": "Наша тема"}
    assert (await a.post(f"{DUELS}/themes", json=body)).status_code == 403
    await world.grant(a_id, Role.ADMINISTRATOR)
    made = await a.post(f"{DUELS}/themes", json=body)
    assert made.status_code == 201, made.text
    assert (await a.post(f"{DUELS}/themes", json=body)).status_code == 409
    assert [t["title"] for t in (await a.get(f"{DUELS}/themes")).json()["upcoming"]] == ["Наша тема"]
    assert (await b.get(f"{DUELS}/themes")).json()["upcoming"] == []
    assert (await b.get(f"{DUELS}/themes/{made.json()['id']}")).status_code == 404

    # When its week comes, it is one of the three.
    await move(world, made.json()["id"], 0)
    async with world.database.session() as session:
        await weekly.turn(session)
        titles = list(
            await session.scalars(select(WeekTheme.title).where(WeekTheme.week == weekly.this_week()))
        )
    assert "Наша тема" in titles


async def test_old_themes_arrive_once_and_their_point_is_counted_once(world: World) -> None:
    first, second, *readers = await people(world, 5)
    week = weekly.this_week() - 3 * weekly.WEEK
    at = f"{week.isoformat()} 12:00:00+00"
    duel, theme = str(uuid.uuid4()), str(uuid.uuid4())
    prompt: dict[str, str | None] = {"week_start": week.isoformat(), "description": "Опис", "created_at": at}
    tables: dict[str, list[dict[str, str | None]]] = {name: [] for name in legacy_activities.TABLES}
    tables["public.esc_duels"] = [
        {
            "id": duel,
            "challenger": first[2],
            "opponent": second[2],
            "topic": "Стара тема",
            "status": "active",
            "challenger_text": "Перший текст",
            "opponent_text": "Другий текст",
            "starts_at": at,
            "ends_at": None,
            "created_at": at,
        }
    ]
    tables["public.esc_duel_votes"] = [
        {"duel_id": duel, "voter": reader[2], "choice": first[2], "created_at": at} for reader in readers
    ]
    tables["public.esc_weekly_duel_prompts"] = [
        {"id": theme, "title": "Стара тема", "duel_id": duel, **prompt},
        {"id": str(uuid.uuid4()), "title": "Ніхто не писав", "duel_id": None, **prompt},
    ]
    tables["public.esc_weekly_duel_entries"] = [
        {"prompt_id": theme, "user_id": person[2], "poem": poem, "created_at": at}
        for person, poem in ((first, "Перший текст"), (second, "Другий текст"))
    ]
    async with world.database.session() as session:
        count = await legacy_activities.load(session, tables, only_duels=True)
        await session.commit()
        assert (count["duels"], count["weekly themes"]) == (1, 1)
        assert (count["weekly theme texts"], count["weekly theme votes"]) == (2, 3)
        assert not await legacy_activities.load(session, tables, only_duels=True)

    page = (await world.client.get(f"{DUELS}/themes/{theme}")).json()
    assert page["outcome"] == "win" and [who["slug"] for who in page["winners"]] == [first[1]]
    shown = (await world.client.get(f"{DUELS}/themes")).json()["previous"]
    assert "Стара тема" in [row["title"] for row in shown]
    # The theme was a duel too: one point, not two.
    assert places(await ranking(world.client)) == {first[1]: (1, 1.0)}
