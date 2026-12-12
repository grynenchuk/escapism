"""The exit check of Phase 2: every role against every protected endpoint.

Each case signs in as a person holding one role and calls an administrative endpoint about an ordinary reader.
"""

from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import select, update

from app.modules.audit.models import AuditEntry
from app.modules.users.models import User
from app.modules.users.permissions import Role
from tests.api.conftest import World

API = "/api/v1"
READER, AUTHOR, MODERATOR, EDITOR, ADMIN, SUPER = list(Role)

# Endpoint, body, and the roles that may use it. Everyone else gets 403; a visitor gets 401.
ENDPOINTS: list[tuple[str, str, dict[str, Any] | None, set[Role]]] = [
    ("GET", "/admin/users", None, {MODERATOR, ADMIN, SUPER}),
    ("GET", "/admin/users/{target}", None, {MODERATOR, ADMIN, SUPER}),
    ("PUT", "/admin/users/{target}/roles", {"roles": ["author"]}, {ADMIN, SUPER}),
    ("PUT", "/admin/users/{target}/suspension", {"reason": "Спам у коментарях"}, {ADMIN, SUPER}),
    ("DELETE", "/admin/users/{target}/suspension", None, {ADMIN, SUPER}),
    ("GET", "/admin/audit", None, {ADMIN, SUPER}),
]


async def person(world: World, address: str, role: Role) -> str:
    async with world.other_client() as client:
        me = await world.register(address, client=client)
    if role is not READER:
        await world.grant(me["id"], role)
    return str(me["id"])


async def sign_in_as(world: World, role: Role) -> None:
    me = await world.register(f"{role.value}@example.com")
    if role is not READER:
        await world.grant(me["id"], role)


@pytest.mark.parametrize("role", list(Role))
@pytest.mark.parametrize(("method", "path", "body", "allowed"), ENDPOINTS)
async def test_every_role_against_every_endpoint(
    world: World, role: Role, method: str, path: str, body: dict[str, Any] | None, allowed: set[Role]
) -> None:
    target = await person(world, "target@example.com", READER)
    url = API + path.format(target=target)

    async with world.other_client() as visitor:
        anonymous = await visitor.request(method, url, json=body)
    assert anonymous.status_code == 401

    await sign_in_as(world, role)
    if method == "DELETE":  # restoring needs someone suspended
        await _suspend_directly(world, target)
    response = await world.client.request(method, url, json=body)
    expected = 200 if role in allowed else 403
    assert response.status_code == expected, (role, method, path, response.text)


async def _suspend_directly(world: World, target: str) -> None:
    async with world.database.session() as session:
        await session.execute(update(User).where(User.id == UUID(target)).values(status="suspended"))
        await session.commit()


async def test_nobody_manages_their_own_account_through_administration(world: World) -> None:
    await sign_in_as(world, SUPER)
    me = (await world.client.get(f"{API}/me")).json()
    response = await world.client.put(f"{API}/admin/users/{me['id']}/roles", json={"roles": []})
    assert (response.status_code, response.json()["error"]["code"]) == (403, "self")


async def test_administrators_cannot_touch_equals_or_appoint_administrators(world: World) -> None:
    other_admin = await person(world, "admin2@example.com", ADMIN)
    reader = await person(world, "reader@example.com", READER)
    await sign_in_as(world, ADMIN)

    peer = await world.client.put(f"{API}/admin/users/{other_admin}/suspension", json={"reason": "Перевірка"})
    promote = await world.client.put(f"{API}/admin/users/{reader}/roles", json={"roles": ["administrator"]})
    editor = await world.client.put(f"{API}/admin/users/{reader}/roles", json={"roles": ["editor"]})
    assert (peer.status_code, peer.json()["error"]["code"]) == (403, "rank")
    assert promote.status_code == 403
    assert editor.status_code == 200
    assert editor.json()["roles"] == ["editor", "reader"]


async def test_super_administrator_appoints_administrators_and_it_is_audited(world: World) -> None:
    reader = await person(world, "reader@example.com", READER)
    await sign_in_as(world, SUPER)
    response = await world.client.put(f"{API}/admin/users/{reader}/roles", json={"roles": ["administrator"]})
    assert response.json()["roles"] == ["administrator", "reader"]

    log = (await world.client.get(f"{API}/admin/audit", params={"action": "user.roles"})).json()
    assert log["total"] == 1
    entry = log["items"][0]
    assert (entry["target_id"], entry["details"]) == (
        reader,
        {"from": ["reader"], "to": ["administrator", "reader"]},
    )


async def test_suspension_by_an_administrator_locks_the_person_out_at_once(world: World) -> None:
    async with world.other_client() as their_browser:
        target = (await world.register("target@example.com", client=their_browser))["id"]
        await sign_in_as(world, ADMIN)
        suspend = await world.client.put(f"{API}/admin/users/{target}/suspension", json={"reason": "Спам"})
        assert (suspend.json()["status"], suspend.json()["status_reason"]) == ("suspended", "Спам")
        assert (await their_browser.get(f"{API}/me")).status_code == 401

        again = await world.client.put(f"{API}/admin/users/{target}/suspension", json={"reason": "Спам"})
        assert (again.status_code, again.json()["error"]["code"]) == (409, "already_suspended")
        restore = await world.client.delete(f"{API}/admin/users/{target}/suspension")
        assert restore.json()["status"] == "active"

    async with world.database.session() as session:
        actions = (await session.scalars(select(AuditEntry.action).order_by(AuditEntry.id))).all()
    assert actions == ["user.suspend", "user.restore"]


async def test_last_super_administrator_cannot_leave(world: World) -> None:
    await sign_in_as(world, SUPER)
    response = await world.client.request(
        "DELETE", f"{API}/me", json={"email": "super_administrator@example.com"}
    )
    assert (response.status_code, response.json()["error"]["code"]) == (409, "last_super")


async def test_moderator_finds_people_by_name_or_address(world: World) -> None:
    await person(world, "lesia@example.com", READER)
    await person(world, "marko@example.com", AUTHOR)
    await sign_in_as(world, MODERATOR)
    by_address = (await world.client.get(f"{API}/admin/users", params={"q": "marko"})).json()
    by_role = (await world.client.get(f"{API}/admin/users", params={"role": "author"})).json()
    everyone = (await world.client.get(f"{API}/admin/users", params={"sort": "alias", "limit": 2})).json()
    assert [u["email"] for u in by_address["items"]] == ["marko@example.com"]
    assert [u["email"] for u in by_role["items"]] == ["marko@example.com"]
    assert (everyone["total"], len(everyone["items"])) == (3, 2)
    missing = await world.client.get(f"{API}/admin/users/00000000-0000-0000-0000-000000000000")
    assert missing.status_code == 404
