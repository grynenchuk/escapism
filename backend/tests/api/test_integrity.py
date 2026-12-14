"""What has to hold when requests arrive together, or carry things the site would never send."""

import asyncio

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.modules.auth.models import SessionEndReason, TokenPurpose
from app.modules.users.models import LegalDocument, Role, User, UserRole
from tests.api.conftest import PASSWORD, World

API = "/api/v1"


async def test_two_registrations_of_one_address_at_once_make_one_account(world: World) -> None:
    async def register(alias: str) -> tuple[int, str]:
        async with world.other_client() as client:
            body = {"email": "twice@example.com", "password": PASSWORD, "alias": alias, "accept_terms": True}
            response = await client.post(f"{API}/auth/register", json=body)
        return response.status_code, response.json().get("error", {}).get("code", "")

    answers = await asyncio.gather(register("Перша"), register("Друга"))
    assert sorted(answers) == [(201, ""), (409, "email_taken")]
    async with world.database.session() as session:
        assert await session.scalar(select(func.count()).select_from(User)) == 1


async def test_two_super_administrators_leaving_at_once_leave_one(world: World) -> None:
    async with world.other_client() as first, world.other_client() as second:
        for client, address in ((first, "one@example.com"), (second, "two@example.com")):
            me = await world.register(address, client=client)
            await world.grant(me["id"], Role.SUPER_ADMINISTRATOR)
        answers = await asyncio.gather(
            first.request("DELETE", f"{API}/me", json={"email": "one@example.com"}),
            second.request("DELETE", f"{API}/me", json={"email": "two@example.com"}),
        )
    assert sorted(response.status_code for response in answers) == [204, 409]
    async with world.database.session() as session:
        query = select(func.count()).select_from(UserRole).where(UserRole.role == Role.SUPER_ADMINISTRATOR)
        assert await session.scalar(query) == 1


async def test_nobody_can_give_themselves_a_role(world: World) -> None:
    me = await world.register("reader@example.com")
    for response in (
        await world.client.patch(f"{API}/me", json={"roles": ["administrator"]}),
        await world.client.put(f"{API}/admin/users/{me['id']}/roles", json={"roles": ["administrator"]}),
        await world.client.post(
            f"{API}/auth/register",
            json={
                "email": "x@example.com",
                "password": PASSWORD,
                "alias": "Х",
                "accept_terms": True,
                "roles": ["administrator"],
            },
        ),
    ):
        assert response.status_code in (403, 422), response.text
    assert (await world.client.get(f"{API}/me")).json()["roles"] == ["reader"]


@pytest.mark.parametrize("cookie", ["esc_access=abc.é", "esc_access=é.abc"])
async def test_a_damaged_cookie_is_refused_not_crashed_on(world: World, cookie: str) -> None:
    async with world.other_client() as client:
        response = await client.get(f"{API}/me", headers={b"Cookie": cookie.encode("latin-1")})
    assert response.status_code == 401


async def test_a_strange_google_state_goes_back_to_sign_in(world: World) -> None:
    async with world.other_client() as client:
        await client.get(f"{API}/auth/google")
        response = await client.get(f"{API}/auth/google/callback", params={"code": "c", "state": "é"})
    assert response.status_code == 303
    assert response.headers["location"].endswith("/sign-in?error=google")


# (table, column, the values the code knows, a statement that writes one for an existing account)
STORED_VALUES = [
    (Role, "insert into app.user_roles (user_id, role) select id, :v from app.users on conflict do nothing"),
    (
        SessionEndReason,
        "update app.sessions set revoked_at = now(), revoked_reason = :v",
    ),
    (
        TokenPurpose,
        "insert into app.user_tokens (token_hash, user_id, purpose, expires_at) "
        "select md5(:v), id, :v, now() from app.users",
    ),
    (
        LegalDocument,
        "insert into app.legal_consents (user_id, document, version) select id, :v, 'test' from app.users",
    ),
]


@pytest.mark.parametrize(("values", "statement"), STORED_VALUES)
async def test_the_database_accepts_every_known_value_and_no_other(
    world: World, values: type, statement: str
) -> None:
    await world.register("values@example.com")
    async with world.database.session() as session:
        for value in values:  # type: ignore[attr-defined]
            await session.execute(text(statement), {"v": value.value})
        await session.commit()
        with pytest.raises(IntegrityError):
            await session.execute(text(statement), {"v": "made_up"})
