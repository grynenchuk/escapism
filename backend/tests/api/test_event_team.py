"""Event teams: what each role may do, who may appoint whom, and communities that run an event together."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx
import pytest

from app.modules.events.models import TeamRole
from app.modules.events.permissions import EventPermission as P
from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API, community, person
from tests.api.test_events import COMPLETE, draft, published, when


@asynccontextmanager
async def someone(
    world: World, address: str, alias: str
) -> AsyncIterator[tuple[httpx.AsyncClient, dict[str, Any]]]:
    async with world.other_client() as client:
        yield client, await person(world, client, address, alias)


async def appoint(
    owner: httpx.AsyncClient,
    client: httpx.AsyncClient,
    slug: str,
    who: dict[str, Any],
    role: str,
    **values: Any,
) -> None:
    body = {"user_slug": who["slug"], "role": role, **values}
    invited = await owner.post(f"{API}/events/{slug}/team", json=body)
    assert invited.status_code == 201, invited.text
    answered = await client.put(f"{API}/events/{slug}/team/me", json={"role": role, "accept": True})
    assert answered.status_code == 200, answered.text


def code(response: httpx.Response) -> tuple[int, str]:
    return response.status_code, response.json()["error"]["code"]


async def mine(client: httpx.AsyncClient, slug: str) -> set[str]:
    return set((await client.get(f"{API}/events/{slug}")).json()["my_permissions"])


# What each role can do through the API: edit, invite a participant, cancel, delete, read the log.
MATRIX = [
    (TeamRole.ORGANIZER, {}, (200, 200, 200, 403, 403)),
    (TeamRole.CO_ORGANIZER, {}, (200, 200, 403, 403, 403)),
    (TeamRole.CO_ORGANIZER, {"scopes": ["participants"]}, (403, 200, 403, 403, 403)),
    (TeamRole.COORDINATOR, {"scopes": ["participants"]}, (403, 200, 403, 403, 403)),
    (TeamRole.COORDINATOR, {"scopes": ["competitions"]}, (403, 403, 403, 403, 403)),
    (TeamRole.MODERATOR, {}, (403, 403, 403, 403, 403)),
    (TeamRole.JURY_CHAIR, {}, (403, 403, 403, 403, 403)),
    (TeamRole.JURY, {}, (403, 403, 403, 403, 403)),
]


@pytest.mark.parametrize(("role", "values", "expected"), MATRIX)
async def test_each_role_does_what_the_matrix_says(
    world: World, role: TeamRole, values: dict[str, Any], expected: tuple[int, ...]
) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = await published(world.client)
    base = f"{API}/events/{slug}"
    async with (
        someone(world, "t@example.com", "Тарас") as (member, me),
        someone(world, "g@example.com", "Гість") as (_, guest),
    ):
        await appoint(world.client, member, slug, me, role, **values)
        answers = (
            await member.patch(base, json={"title": "Нова назва"}),
            await member.post(f"{base}/invitations", json={"user_slug": guest["slug"]}),
            await member.post(f"{base}/cancel"),
            await member.delete(base),
            await member.get(f"{base}/team/log"),
        )
    assert tuple(answer.status_code for answer in answers) == expected


async def test_an_invitation_opens_a_draft_but_gives_no_right_until_accepted(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = str((await draft(world.client))["slug"])
    base = f"{API}/events/{slug}"
    async with someone(world, "t@example.com", "Тарас") as (member, me), world.other_client() as visitor:
        assert (await member.get(base)).status_code == 404
        assert (await member.get(f"{base}/team")).status_code == 404
        invite = {"user_slug": me["slug"], "role": "organizer"}
        assert (await world.client.post(f"{base}/team", json=invite)).status_code == 201
        assert code(await world.client.post(f"{base}/team", json=invite)) == (409, "duplicate")

        seen = (await member.get(base)).json()
        assert seen["my_roles"] == [{"role": "organizer", "status": "invited"}]
        assert seen["my_permissions"] == [] and seen["can_manage"] is False
        assert (await member.get(f"{API}/events", params={"mine": True})).json()["total"] == 1
        assert (await member.patch(base, json={"title": "Моя"})).status_code == 403
        assert (await visitor.get(base)).status_code == 404

        refused = await member.put(f"{base}/team/me", json={"role": "organizer", "accept": False})
        assert refused.json()["status"] == "declined"
        assert (await member.get(base)).status_code == 404
        assert (await world.client.post(f"{base}/team", json=invite)).status_code == 201
        accepted = await member.put(f"{base}/team/me", json={"role": "organizer", "accept": True})
        assert accepted.status_code == 200
        assert (await member.patch(base, json={"title": "Наша"})).json()["can_manage"] is True
        assert (await member.post(f"{base}/publish")).status_code == 200
        # Who sees it and what is switched on stays with the owner.
        for change in ({"privacy": "unlisted"}, {"features": ["voting"]}):
            assert code(await member.patch(base, json=change)) == (403, "owner_only")

        log = (await world.client.get(f"{base}/team/log")).json()["items"]
        assert [entry["action"] for entry in log][::-1] == [
            "event.team_invite",
            "event.team_answer",
            "event.team_invite",
            "event.team_answer",
        ]
        assert not any("@" in entry["actor"] for entry in log)

        assert (await member.delete(f"{base}/team/{me['slug']}/organizer")).status_code == 204
        assert (await member.patch(base, json={"title": "Вже ні"})).status_code == 403


async def test_nobody_appoints_their_equal_or_hands_out_what_they_lack(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = await published(world.client)
    base = f"{API}/events/{slug}"
    async with (
        someone(world, "a@example.com", "Ада") as (organizer, ada),
        someone(world, "b@example.com", "Боян") as (other, boyan),
        someone(world, "c@example.com", "Віра") as (chair, vira),
        someone(world, "d@example.com", "Гнат") as (_, hnat),
    ):
        await appoint(world.client, organizer, slug, ada, "organizer")
        await appoint(organizer, other, slug, boyan, "co_organizer")
        await appoint(organizer, chair, slug, vira, "jury_chair")
        team = f"{base}/team"

        peer = await organizer.post(team, json={"user_slug": hnat["slug"], "role": "organizer"})
        assert code(peer) == (403, "rank")
        below = await other.post(team, json={"user_slug": hnat["slug"], "role": "jury"})
        assert code(below) == (403, "rank")  # co-organizers do not manage the team
        assert (await other.delete(f"{team}/{ada['slug']}/organizer")).status_code == 403
        assert (await chair.delete(f"{team}/{boyan['slug']}/co_organizer")).status_code == 403
        # The chair of the jury appoints its members, and nobody else.
        assert (await chair.post(team, json={"user_slug": hnat["slug"], "role": "jury"})).status_code == 201
        assert (
            await chair.post(team, json={"user_slug": hnat["slug"], "role": "moderator"})
        ).status_code == 403

        lacking = {"extra_permissions": ["event.delete"]}
        change = f"{team}/{boyan['slug']}/co_organizer"
        assert code(await organizer.patch(change, json=lacking)) == (403, "cannot_delegate")
        own = await organizer.patch(f"{team}/{ada['slug']}/organizer", json={"scopes": []})
        assert own.status_code == 403
        given = await organizer.patch(change, json={"extra_permissions": ["event.cancel"]})
        assert given.status_code == 200
        assert P.CANCEL in await mine(other, slug) and P.PUBLISH not in await mine(other, slug)

        unscoped = {"user_slug": hnat["slug"], "role": "coordinator"}
        assert code(await organizer.post(team, json=unscoped)) == (422, "scope_required")
        scoped = {"user_slug": hnat["slug"], "role": "moderator", "scopes": ["participants"]}
        assert code(await organizer.post(team, json=scoped)) == (422, "bad_scope")
        unknown = await world.client.delete(f"{team}/{hnat['slug']}/coordinator")
        assert unknown.status_code == 404


async def test_the_team_is_shown_to_outsiders_without_jury_or_rights(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = await published(world.client)
    team = f"{API}/events/{slug}/team"
    async with (
        someone(world, "a@example.com", "Ада") as (ada_client, ada),
        someone(world, "b@example.com", "Боян") as (judge, boyan),
        world.other_client() as visitor,
    ):
        await appoint(world.client, ada_client, slug, ada, "coordinator", scopes=["participants"])
        await appoint(world.client, judge, slug, boyan, "jury")
        seen = (await visitor.get(team)).json()
        assert [(row["user"]["slug"], row["role"], row["scopes"]) for row in seen] == [
            (ada["slug"], "coordinator", [])
        ]
        inside = (await judge.get(team)).json()
        assert {row["role"] for row in inside} == {"coordinator", "jury"}


async def test_an_event_is_handed_over_only_within_the_team(world: World) -> None:
    owner = await person(world, world.client, "owner@example.com", "Марта")
    slug = await published(world.client)
    base = f"{API}/events/{slug}"
    async with someone(world, "a@example.com", "Ада") as (heir, ada):
        body = {"user_slug": ada["slug"]}
        assert code(await world.client.post(f"{base}/transfer", json=body)) == (409, "not_in_team")
        await appoint(world.client, heir, slug, ada, "organizer")
        assert (await heir.post(f"{base}/transfer", json={"user_slug": owner["slug"]})).status_code == 403
        moved = await world.client.post(f"{base}/transfer", json=body)
        assert moved.status_code == 200 and moved.json()["organizer"]["slug"] == ada["slug"]
        assert moved.json()["my_roles"] == [{"role": "organizer", "status": "accepted"}]
        assert (await world.client.delete(base)).status_code == 403
        assert P.TRANSFER in await mine(heir, slug)


async def test_an_administrator_manages_any_event_but_no_drafts(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    hidden = str((await draft(world.client))["slug"])
    slug = await published(world.client)
    async with someone(world, "a@example.com", "Адмін") as (admin, boss):
        await world.grant(boss["id"], Role.ADMINISTRATOR)
        assert (await admin.get(f"{API}/events/{hidden}")).status_code == 404
        changed = await admin.patch(f"{API}/events/{slug}", json={"title": "Виправлено"})
        assert changed.status_code == 200 and changed.json()["can_manage"] is True


async def test_features_follow_the_type_until_set(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    meetup = await draft(world.client, type="meetup")
    assert meetup["features"] == ["discussion"]
    contest = await draft(world.client, type="hackathon")
    assert contest["features"] == ["competitions", "discussion", "jury", "results", "voting"]
    chosen = await draft(world.client, type="meetup", features=["voting", "voting"])
    assert chosen["features"] == ["voting"]


async def test_two_communities_run_one_event_once_the_second_agrees(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    first = await community(world.client, "Перша", privacy="private")
    body = {
        "title": "Разом",
        "starts_at": when(1),
        "ends_at": when(2),
        "privacy": "community",
        "community_id": first["id"],
        **COMPLETE,
    }
    slug = str((await world.client.post(f"{API}/events", json=body)).json()["slug"])
    assert (await world.client.post(f"{API}/events/{slug}/publish")).status_code == 200
    base = f"{API}/events/{slug}"

    async with (
        someone(world, "h@example.com", "Друга господиня") as (host, _),
        someone(world, "m@example.com", "Учасник") as (member, _),
    ):
        second = (await community(host, "Друга"))["slug"]
        assert (await member.put(f"{API}/communities/{second}/membership")).status_code == 200
        link = f"{base}/communities/{second}"
        assert (await host.post(link)).status_code == 404  # not asked, and not theirs to see

        asked = await world.client.post(link)
        assert [c["status"] for c in asked.json()["co_communities"]] == ["invited"]
        assert (await member.get(base)).status_code == 404
        waiting = (await host.get(f"{API}/communities/{second}/event-invitations")).json()
        assert [event["slug"] for event in waiting] == [slug]
        assert (await member.get(f"{API}/communities/{second}/event-invitations")).status_code == 403

        accepted = await host.post(link)
        assert [c["status"] for c in accepted.json()["co_communities"]] == ["accepted"]
        assert (await member.get(base)).status_code == 200
        listed = await member.get(f"{API}/events", params={"community": second})
        assert [event["slug"] for event in listed.json()["items"]] == [slug]
        assert (await member.put(f"{base}/participation")).json()["my_status"] == "going"

        assert (await host.delete(link)).status_code == 204
        assert (await member.get(base)).status_code == 404
        going = (await world.client.get(base)).json()["participants_count"]
        assert going == 0  # their place went with the community
