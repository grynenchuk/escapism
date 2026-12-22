"""Telling a community how a contest ended."""

from typing import Any

import httpx

from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_contests import CONTESTS, code, contest, enter, move_to, someone, vote


async def community(client: httpx.AsyncClient, name: str, **values: Any) -> str:
    response = await client.post(f"{API}/communities", json={"name": name, **values})
    assert response.status_code == 201, response.text
    return str(response.json()["slug"])


async def feed(client: httpx.AsyncClient, slug: str) -> list[dict[str, Any]]:
    response = await client.get(f"{API}/communities/{slug}/posts")
    assert response.status_code == 200, response.text
    return list(response.json()["items"])


async def test_those_who_run_a_contest_tell_a_community_how_it_ended(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    async with (
        someone(world, "a@example.com", "Ада") as ada,
        someone(world, "b@example.com", "Богдан") as bo,
        someone(world, "r@example.com", "Читач") as reader,
    ):
        home = await community(world.client, "Дім поезії")
        assert (await ada.put(f"{API}/communities/{home}/membership")).status_code == 200
        slug = await contest(world, world.client)
        url = f"{CONTESTS}/{slug}/announcement"
        first = await enter(ada, slug, "Перший")
        second = await enter(bo, slug, "Другий")

        # Nothing is told before the end, and only those who run the contest may tell it.
        assert code(await world.client.get(url)) == (409, "not_announced")
        await move_to(world, slug, "voting")
        assert (await vote(reader, slug, first, second)).status_code == 200
        await move_to(world, slug, "finished")
        assert (await ada.get(url)).status_code == 403
        assert (await ada.post(url, json={"community": home})).status_code == 403

        seen = (await world.client.get(url)).json()
        assert seen["summary"]["participants"] == 2 and seen["summary"]["ballots_count"] == 1
        assert [(w["place"], w["work"]) for w in seen["summary"]["winners"]] == [(1, "Перший"), (2, "Другий")]
        assert seen["communities"] == [{"slug": home, "name": "Дім поезії", "post_id": None}]

        done = await world.client.post(url, json={"community": home, "words": "Дякую всім!", "winners": []})
        assert done.status_code == 422, done.text  # what happened is never taken from the client
        done = await world.client.post(url, json={"community": home, "words": "Дякую всім!"})
        assert done.status_code == 201, done.text
        post_id = done.json()["post_id"]
        assert code(await world.client.post(url, json={"community": home})) == (409, "duplicate")
        assert (await world.client.get(url)).json()["communities"][0]["post_id"] == post_id

        [post] = await feed(ada, home)
        assert post["body"] == "Дякую всім!" and post["kind"] == "announcement"
        assert post["contest"]["slug"] == slug
        assert post["contest"]["winners"][0]["author"]["alias"] == "Ада"
        kinds = [row["kind"] for row in (await ada.get(f"{API}/notifications")).json()]
        assert "contest_results" in kinds

        # The writer's words may be taken out; the outcome stays.
        cleared = await world.client.patch(f"{API}/posts/{post_id}", json={"body": ""})
        assert cleared.status_code == 200, cleared.text
        assert cleared.json()["contest"]["slug"] == slug

        # Once deleted, it may be told again.
        assert (await world.client.delete(f"{API}/posts/{post_id}")).status_code == 204
        assert (await world.client.post(url, json={"community": home})).status_code == 201


async def test_an_outcome_for_participants_only_stays_out_of_communities(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    home = await community(world.client, "Дім поезії")
    slug = await contest(world, world.client, results_visibility="participants")
    await move_to(world, slug, "finished")
    url = f"{CONTESTS}/{slug}/announcement"
    assert code(await world.client.get(url)) == (409, "private_results")
    assert code(await world.client.post(url, json={"community": home})) == (409, "private_results")


async def test_a_communitys_contest_is_told_only_there(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    home = await community(world.client, "Дім")
    other = await community(world.client, "Інше місце")
    slug = await contest(world, world.client, scope="community", community_slug=home)
    await move_to(world, slug, "finished")
    url = f"{CONTESTS}/{slug}/announcement"
    assert [place["slug"] for place in (await world.client.get(url)).json()["communities"]] == [home]
    assert code(await world.client.post(url, json={"community": other})) == (403, "not_member")
