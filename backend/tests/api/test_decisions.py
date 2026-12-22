"""Requests and their answers, honours given and taken back: who is told, why and where it leads."""

from typing import Any

from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API, community, person
from tests.api.test_events import published
from tests.api.test_notifications import inbox
from tests.api.test_posts import someone, write


async def told(client: Any, kind: str) -> list[dict[str, Any]]:
    return [item for item in await inbox(client) if item["kind"] == kind]


async def waiting(client: Any) -> int:
    return int((await client.get(f"{API}/me/counts")).json()["requests"])


async def test_a_qualification_request_reaches_the_reviewers_and_the_answer_the_applicant(
    world: World,
) -> None:
    await person(world, world.client, "org@example.com", "Марта")
    async with someone(world, "admin@example.com", "Адміністратор") as (admin, me):
        await world.grant(me["id"], Role.ADMINISTRATOR)
        asked = await world.client.post(
            f"{API}/me/contest-qualifications", json={"kind": "organizer", "message": "Хочу"}
        )
        assert asked.status_code == 201, asked.text

        [new] = await told(admin, "request_new")
        assert new["link"] == "/admin/organizers" and new["note"] == "Хочу"
        assert new["actor"]["alias"] == "Марта"
        assert await waiting(admin) == 1 and await waiting(world.client) == 0

        row = f"{API}/admin/contest-qualifications/{asked.json()['id']}"
        refused = await admin.put(row, json={"approve": False, "note": "Замало творів"})
        assert refused.status_code == 200, refused.text
        assert await waiting(admin) == 0 and await told(admin, "request_new") == []
        [answer] = await told(world.client, "request_rejected")
        # The platform speaks: which administrator decided is not said.
        assert answer["actor"] is None and answer["actors"] == [] and answer["count"] == 0
        assert answer["note"] == "Замало творів" and answer["link"] == "/account?tab=contests"

        again = await world.client.post(f"{API}/me/contest-qualifications", json={"kind": "organizer"})
        row = f"{API}/admin/contest-qualifications/{again.json()['id']}"
        assert (await admin.put(row, json={"approve": True})).status_code == 200
        assert len(await told(world.client, "request_approved")) == 1
        revoked = await admin.request("DELETE", row, json={"note": "Порушення"})
        assert revoked.status_code == 204, revoked.text
        [gone] = await told(world.client, "honour_revoked")
        assert gone["note"] == "Порушення" and "організатор" in gone["subject"]


async def test_asking_into_a_private_community(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = (await community(world.client, privacy="private"))["slug"]
    members = f"{API}/communities/{slug}/members"
    async with (
        someone(world, "a@example.com", "Леся") as (lesia, a),
        someone(world, "b@example.com", "Богдан") as (bohdan, b),
    ):
        for client in (lesia, bohdan):
            assert (await client.put(f"{API}/communities/{slug}/membership")).status_code == 200
        [new] = await told(world.client, "request_new")
        assert new["count"] == 2 and new["link"] == f"/communities/{slug}"

        accepted = await world.client.patch(f"{members}/{a['slug']}", json={"status": "active"})
        assert accepted.status_code == 200, accepted.text
        refused = await world.client.request("DELETE", f"{members}/{b['slug']}", json={"reason": "Не зараз"})
        assert refused.status_code == 204, refused.text

        assert await told(world.client, "request_new") == []
        assert len(await told(lesia, "request_approved")) == 1
        # Refused, so outside the community, and told all the same.
        [no] = await told(bohdan, "request_rejected")
        assert no["note"] == "Не зараз" and no["target"]["type"] == "page"

        # A removal needs no reason.
        assert (await world.client.delete(f"{members}/{a['slug']}")).status_code == 204
        assert len(await told(lesia, "member_removed")) == 1


async def test_withdrawing_takes_the_request_back(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = (await community(world.client, privacy="private"))["slug"]
    async with someone(world, "a@example.com", "Леся") as (lesia, _):
        await lesia.put(f"{API}/communities/{slug}/membership")
        assert len(await told(world.client, "request_new")) == 1
        assert (await lesia.delete(f"{API}/communities/{slug}/membership")).status_code == 204
        assert await told(world.client, "request_new") == []


async def test_asking_to_take_part_in_an_event(world: World) -> None:
    await person(world, world.client, "org@example.com", "Марта")
    slug = await published(world.client, registration_mode="approval")
    people = f"{API}/events/{slug}/participants"
    async with (
        someone(world, "a@example.com", "Леся") as (lesia, a),
        someone(world, "b@example.com", "Богдан") as (bohdan, b),
    ):
        for client in (lesia, bohdan):
            assert (await client.put(f"{API}/events/{slug}/participation")).status_code == 200
        [new] = await told(world.client, "request_new")
        assert new["count"] == 2 and new["link"] == f"/events/{slug}"
        assert (
            await world.client.patch(f"{people}/{a['slug']}", json={"status": "going"})
        ).status_code == 200
        refused = await world.client.request("DELETE", f"{people}/{b['slug']}", json={"reason": "Закрито"})
        assert refused.status_code == 204, refused.text
        assert len(await told(lesia, "request_approved")) == 1
        assert [n["note"] for n in await told(bohdan, "request_rejected")] == ["Закрито"]


async def test_a_title_given_and_taken_back(world: World) -> None:
    author = await person(world, world.client, "a@example.com", "Ада")
    async with someone(world, "admin@example.com", "Адміністратор") as (admin, me):
        await world.grant(me["id"], Role.ADMINISTRATOR)
        title = {"code": "poet", "name": "Поет", "kind": "honorary", "description": "", "priority": 1}
        made = await admin.post(f"{API}/admin/titles", json=title)
        assert made.status_code == 201, made.text
        given = await admin.post(
            f"{API}/admin/titles/{made.json()['id']}/grant",
            json={"author_slug": author["slug"], "reason": "За вірші"},
        )
        assert given.status_code == 201, given.text
        [got] = await told(world.client, "honour_granted")
        assert got["subject"] == "титул «Поет»" and got["note"] == "За вірші"
        assert got["link"] == "/achievements" and got["actor"] is None

        taken = await admin.post(
            f"{API}/admin/user-titles/{given.json()['id']}/revoke", json={"reason": "Помилка"}
        )
        assert taken.status_code == 204, taken.text
        [lost] = await told(world.client, "honour_revoked")
        assert lost["note"] == "Помилка"


async def test_a_hidden_post_is_explained_and_the_category_can_be_switched_off(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    post = await write(world.client, "Осінь", topic="Т")
    async with someone(world, "admin@example.com", "Адміністратор") as (admin, me):
        await world.grant(me["id"], Role.ADMINISTRATOR)
        where = f"{API}/admin/posts/{post['id']}"
        hidden = await admin.put(f"{where}/hidden", json={"reason": "Образа"})
        assert hidden.status_code == 204, hidden.text
        [note] = await told(world.client, "moderation")
        assert note["note"] == "Образа"

        off = {"preferences": [{"category": "decisions", "channel": "in_app", "frequency": "off"}]}
        assert (await world.client.put(f"{API}/me/notification-preferences", json=off)).status_code == 200
        assert (await admin.delete(f"{where}/hidden")).status_code == 204
        assert await told(world.client, "moderation_lifted") == []
