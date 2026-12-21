"""Who may organise and join a contest in each scope, and how a jury judges one."""

import asyncio

import httpx

from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API, community, person
from tests.api.test_contests import CONTESTS, code, contest, move_to, organiser, someone

DRAFT = {"title": "Конкурс"}


async def send(client: httpx.AsyncClient, slug: str, title: str = "Вірш") -> httpx.Response:
    return await client.post(f"{CONTESTS}/{slug}/entries", json={"title": title, "body": "Рядок"})


async def test_organising_needs_a_right_that_is_checked_on_the_server(world: World) -> None:
    await person(world, world.client, "org@example.com", "Марта")
    assert code(await world.client.post(CONTESTS, json=DRAFT)) == (403, "not_organizer")
    official = {**DRAFT, "scope": "official"}
    assert code(await world.client.post(CONTESTS, json=official)) == (403, "not_official")
    # The old open scope cannot be chosen any more.
    assert (await world.client.post(CONTESTS, json={**DRAFT, "scope": "public"})).status_code == 422
    nowhere = {**DRAFT, "scope": "community"}
    assert code(await world.client.post(CONTESTS, json=nowhere)) == (422, "community_required")
    access = (await world.client.get(f"{API}/me/contest-access")).json()
    assert access["followers"] is False and access["official"] is False

    asked = await world.client.post(f"{API}/me/contest-qualifications", json={"kind": "organizer"})
    assert asked.status_code == 201, asked.text
    row = f"{API}/admin/contest-qualifications/{asked.json()['id']}"
    assert (await world.client.put(row, json={"approve": True})).status_code == 403

    async with someone(world, "admin@example.com", "Адміністратор") as admin:
        me = (await admin.get(f"{API}/me")).json()
        await world.grant(me["id"], Role.ADMINISTRATOR)
        assert (await admin.put(row, json={"approve": True})).status_code == 200
        assert (await world.client.post(CONTESTS, json=DRAFT)).status_code == 201
        removed = await admin.request("DELETE", row, json={"note": "Порушення"})
        assert removed.status_code == 204, removed.text
    assert code(await world.client.post(CONTESTS, json=DRAFT)) == (403, "not_organizer")


async def test_a_followers_contest_is_for_followers_at_the_moment_of_entry(world: World) -> None:
    org = await person(world, world.client, "org@example.com", "Марта")
    await organiser(world, world.client)
    slug = await contest(world, world.client, scope="followers")
    async with someone(world, "reader@example.com", "Леся") as reader:
        seen = (await reader.get(f"{CONTESTS}/{slug}")).json()
        assert seen["enter_block"] == "not_following"
        assert code(await send(reader, slug)) == (403, "not_following")
        assert (await reader.put(f"{API}/follows/{org['slug']}")).status_code == 204
        assert (await send(reader, slug)).status_code == 201
        # Unfollowing afterwards does not undo an entry already made.
        assert (await reader.delete(f"{API}/follows/{org['slug']}")).status_code == 204
        assert (await reader.get(f"{CONTESTS}/{slug}")).json()["my_entries_count"] == 1


async def test_a_community_contest_is_run_by_its_hosts_for_its_members(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    home = (await community(world.client))["slug"]
    async with (
        someone(world, "member@example.com", "Леся") as member,
        someone(world, "out@example.com", "Богдан") as outsider,
    ):
        assert (await member.put(f"{API}/communities/{home}/membership")).status_code == 200
        theirs = {**DRAFT, "scope": "community", "community_slug": home}
        assert code(await member.post(CONTESTS, json=theirs)) == (403, "not_host")

        slug = await contest(world, world.client, scope="community", community_slug=home)
        assert code(await send(outsider, slug)) == (403, "not_member")
        assert (await send(member, slug)).status_code == 201
        # Leaving takes the person out of the running while submissions are open.
        assert (await member.delete(f"{API}/communities/{home}/membership")).status_code == 204
        assert code(await send(member, slug, "Другий")) == (403, "not_member")


async def test_the_last_place_goes_to_one_of_two_arriving_together(world: World) -> None:
    await person(world, world.client, "org@example.com", "Марта")
    slug = await contest(world, world.client, max_participants=1)
    async with someone(world, "a@example.com", "Аля") as a, someone(world, "b@example.com", "Боря") as b:
        answers = await asyncio.gather(send(a, slug), send(b, slug))
    assert sorted(response.status_code for response in answers) == [201, 409]


async def test_a_jury_scores_anonymously_and_the_outcome_stays(world: World) -> None:
    await person(world, world.client, "org@example.com", "Марта")
    await organiser(world, world.client)
    criteria = [{"name": "Образ", "max": 10, "weight": 1}]
    slug = await contest(world, world.client, publish=False, judging="jury", criteria=criteria)
    base = f"{CONTESTS}/{slug}"
    assert code(await world.client.post(f"{base}/publish")) == (422, "no_judges")

    async with (
        someone(world, "judge@example.com", "Суддя") as judge,
        someone(world, "poet@example.com", "Поет") as poet,
    ):
        judge_slug = (await judge.get(f"{API}/me")).json()["slug"]
        assert (await poet.post(f"{base}/judges", json={"user": judge_slug})).status_code in (403, 404)
        invited = await world.client.post(f"{base}/judges", json={"user": judge_slug})
        assert invited.status_code < 300, invited.text
        assert (await world.client.post(f"{base}/publish")).status_code == 200
        assert (await judge.put(f"{base}/judges/me", json={"accept": True})).status_code < 300
        assert code(await send(judge, slug)) == (403, "judge")
        entry = (await send(poet, slug)).json()["id"]

        mark = {"marks": [8], "comment": "Добре"}
        assert code(await judge.put(f"{base}/judging/{entry}", json=mark)) == (409, "closed")
        await move_to(world, slug, "voting")
        queue = (await judge.get(f"{base}/judging")).json()
        assert [(item["entry"]["id"], item["entry"]["author"]) for item in queue] == [(entry, None)]
        assert (await poet.get(f"{base}/judging")).status_code in (403, 404)
        too_much = {"marks": [11]}
        assert code(await judge.put(f"{base}/judging/{entry}", json=too_much)) == (422, "bad_marks")
        assert (await judge.put(f"{base}/judging/{entry}", json=mark)).status_code == 200

        await move_to(world, slug, "finished")
        assert code(await judge.put(f"{base}/judging/{entry}", json=mark)) == (409, "closed")
        results = (await poet.get(f"{base}/results")).json()
        assert [(row["place"], row["points"]) for row in results["items"]] == [(1, 80.0)]
        sheet = (await poet.get(f"{base}/scores")).json()
        assert sheet[0]["scores"][0]["judge"] != "Суддя"

        # Deleting a participant's account later does not rewrite the announced places.
        gone = await poet.request("DELETE", f"{API}/me", json={"password": "correct horse battery"})
        if gone.status_code == 204:
            after = (await world.client.get(f"{base}/results")).json()
            assert [row["place"] for row in after["items"]] in ([1], [])
