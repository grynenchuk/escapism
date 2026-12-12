"""Registration, signing in and out, sessions, one-time links and Google, through the real HTTP API."""

import uuid

import httpx
from sqlalchemy import select, text, update

from app.core.security import pkce_challenge
from app.infrastructure import email
from app.modules.audit.models import AuditEntry
from app.modules.auth.google import GoogleAccount
from app.modules.auth.models import Session
from app.modules.jobs.models import Job
from app.modules.users.models import LegalConsent, User
from tests.api.conftest import PASSWORD, World

API = "/api/v1"


async def bare_post(world: World, path: str, cookie: str = "", **kwargs: object) -> httpx.Response:
    """A request with exactly the given cookie, as an attacker holding a copied token would send it."""
    async with world.other_client() as client:
        headers = {"Cookie": cookie} if cookie else {}
        return await client.post(f"{API}{path}", headers=headers, **kwargs)  # type: ignore[arg-type]


# Registration and signing in


async def test_registration_signs_in_and_asks_to_confirm_the_address(world: World) -> None:
    me = await world.register("lesia@example.com", "Леся Українка")
    assert me["alias"] == "Леся Українка"
    assert me["slug"] == "lesia-ukrainka"
    assert (me["roles"], me["email_verified"], me["is_public"]) == (["reader"], False, False)

    response = await world.client.get(f"{API}/me")
    assert response.json()["email"] == "lesia@example.com"
    set_cookie = response.request.headers["cookie"]
    assert "esc_access" in set_cookie

    async with world.database.session() as session:
        consents = (await session.scalars(select(LegalConsent.document))).all()
        jobs = (await session.scalars(select(Job.kind))).all()
    assert sorted(consents) == ["privacy", "terms"]
    assert jobs == ["email.link"]


async def test_session_cookies_cannot_be_read_by_scripts(world: World) -> None:
    body = {"email": "a@example.com", "password": PASSWORD, "alias": "А", "accept_terms": True}
    response = await world.client.post(f"{API}/auth/register", json=body)
    cookies = response.headers.get_list("set-cookie")
    access = next(c for c in cookies if c.startswith("esc_access="))
    refresh = next(c for c in cookies if c.startswith("esc_refresh="))
    for cookie in (access, refresh):
        assert "HttpOnly" in cookie and "Secure" in cookie and "SameSite=lax" in cookie
    assert "Path=/api;" in access or access.endswith("Path=/api")
    assert "Path=/api/v1/auth" in refresh


async def test_registration_refuses_a_taken_address_and_unaccepted_terms(world: World) -> None:
    await world.register("taken@example.com")
    again = {"email": "TAKEN@example.com", "password": PASSWORD, "alias": "Б", "accept_terms": True}
    async with world.other_client() as client:
        response = await client.post(f"{API}/auth/register", json=again)
    assert (response.status_code, response.json()["error"]["code"]) == (409, "email_taken")

    no_terms = {"email": "new@example.com", "password": PASSWORD, "alias": "Б", "accept_terms": False}
    short = {"email": "new@example.com", "password": "short", "alias": "Б", "accept_terms": True}
    for body in (no_terms, short):
        assert (await world.client.post(f"{API}/auth/register", json=body)).status_code == 422


async def test_same_alias_gets_a_different_address(world: World) -> None:
    first = await world.register("one@example.com", "Марко Вовчок")
    async with world.other_client() as client:
        second = await world.register("two@example.com", "Марко Вовчок", client=client)
    assert (first["slug"], second["slug"]) == ("marko-vovchok", "marko-vovchok-2")


async def test_login_with_the_right_password_only(world: World) -> None:
    await world.register("lesia@example.com")
    async with world.other_client() as client:
        wrong = await client.post(
            f"{API}/auth/login", json={"email": "lesia@example.com", "password": "x" * 12}
        )
        unknown = await client.post(
            f"{API}/auth/login", json={"email": "no@example.com", "password": "x" * 12}
        )
        right = await client.post(
            f"{API}/auth/login", json={"email": "LESIA@example.com", "password": PASSWORD}
        )
        me = await client.get(f"{API}/me")
    # The same answer whether or not the account exists.
    for failed in (wrong, unknown):
        error = failed.json()["error"]
        assert (failed.status_code, error["code"], error["message"]) == (
            401,
            "bad_credentials",
            "Неправильна адреса або пароль.",
        )
    assert right.status_code == me.status_code == 200


async def test_signed_out_visitor_is_not_let_in(world: World) -> None:
    response = await world.client.get(f"{API}/me")
    assert (response.status_code, response.json()["error"]["code"]) == (401, "not_authenticated")
    forged = await world.client.get(f"{API}/me", headers={"Cookie": "esc_access=abc.def"})
    assert forged.status_code == 401


# Refresh tokens


async def test_refresh_replaces_both_tokens(world: World) -> None:
    await world.register("lesia@example.com")
    first = world.client.cookies.get("esc_refresh")
    response = await world.client.post(f"{API}/auth/refresh")
    assert response.status_code == 204
    assert world.client.cookies.get("esc_refresh") != first
    assert (await world.client.get(f"{API}/me")).status_code == 200


async def test_parallel_tab_may_reuse_the_old_token_for_a_moment(world: World) -> None:
    await world.register("lesia@example.com")
    old = world.client.cookies.get("esc_refresh")
    assert (await world.client.post(f"{API}/auth/refresh")).status_code == 204

    late = await bare_post(world, "/auth/refresh", f"esc_refresh={old}")
    assert late.status_code == 204
    cookies = " ".join(late.headers.get_list("set-cookie"))
    assert "esc_access=" in cookies and "esc_refresh=" not in cookies
    assert (await world.client.get(f"{API}/me")).status_code == 200


async def test_reused_old_token_ends_the_session(world: World) -> None:
    await world.register("lesia@example.com")
    stolen = world.client.cookies.get("esc_refresh")
    assert (await world.client.post(f"{API}/auth/refresh")).status_code == 204
    async with world.database.session() as session:
        await session.execute(update(Session).values(rotated_at=text("now() - interval '1 minute'")))
        await session.commit()

    attack = await bare_post(world, "/auth/refresh", f"esc_refresh={stolen}")
    assert attack.status_code == 401
    assert 'esc_refresh=""' in " ".join(attack.headers.get_list("set-cookie"))
    # The rightful owner is signed out as well: nobody can tell which of the two is the thief.
    assert (await world.client.get(f"{API}/me")).status_code == 401
    assert (await world.client.post(f"{API}/auth/refresh")).status_code == 401
    async with world.database.session() as session:
        assert await session.scalar(select(Session.revoked_reason)) == "reuse"


async def test_unknown_or_missing_refresh_token(world: World) -> None:
    assert (await bare_post(world, "/auth/refresh", "esc_refresh=nonsense")).status_code == 401
    assert (await bare_post(world, "/auth/refresh")).status_code == 401


async def test_logout_ends_only_this_session(world: World) -> None:
    await world.register("lesia@example.com")
    async with world.other_client() as phone:
        body = {"email": "lesia@example.com", "password": PASSWORD}
        assert (await phone.post(f"{API}/auth/login", json=body)).status_code == 200
        assert (await world.client.post(f"{API}/auth/logout")).status_code == 204
        assert (await world.client.get(f"{API}/me")).status_code == 401
        assert (await world.client.post(f"{API}/auth/refresh")).status_code == 401
        assert (await phone.get(f"{API}/me")).status_code == 200


async def test_logout_works_after_the_access_token_expired(world: World) -> None:
    await world.register("lesia@example.com")
    world.client.cookies.delete("esc_access")
    assert (await world.client.post(f"{API}/auth/logout")).status_code == 204
    assert (await world.client.post(f"{API}/auth/refresh")).status_code == 401


# Account status


async def test_suspension_applies_to_the_very_next_request(world: World) -> None:
    me = await world.register("lesia@example.com")
    async with world.database.session() as session:
        await session.execute(update(User).where(User.id == uuid.UUID(me["id"])).values(status="suspended"))
        await session.commit()
    assert (await world.client.get(f"{API}/me")).status_code == 401
    assert (await world.client.post(f"{API}/auth/refresh")).status_code == 401
    login = await world.client.post(
        f"{API}/auth/login", json={"email": "lesia@example.com", "password": PASSWORD}
    )
    assert (login.status_code, login.json()["error"]["code"]) == (403, "suspended")


async def test_deactivated_account_returns_when_its_owner_signs_in(world: World) -> None:
    await world.register("lesia@example.com")
    assert (await world.client.post(f"{API}/me/deactivate")).status_code == 204
    assert (await world.client.get(f"{API}/me")).status_code == 401
    body = {"email": "lesia@example.com", "password": PASSWORD}
    assert (await world.client.post(f"{API}/auth/login", json=body)).status_code == 200
    assert (await world.client.get(f"{API}/me")).status_code == 200
    async with world.database.session() as session:
        actions = (await session.scalars(select(AuditEntry.action).order_by(AuditEntry.id))).all()
    assert actions == ["user.deactivate", "user.reactivate"]


# Protection against other sites


async def test_changes_must_come_from_the_site(world: World) -> None:
    body = {"email": "lesia@example.com", "password": PASSWORD, "alias": "Л", "accept_terms": True}
    async with world.other_client() as client:
        foreign = await client.post(
            f"{API}/auth/register", json=body, headers={"Origin": "https://evil.test"}
        )
        no_header = await client.post(
            f"{API}/auth/register", json=body, headers={"X-Requested-With": "", "Origin": "https://site.test"}
        )
        no_origin = await client.post(f"{API}/auth/register", json=body, headers={"Origin": ""})
    for response in (foreign, no_header, no_origin):
        assert (response.status_code, response.json()["error"]["code"]) == (403, "bad_origin")
    # Reading is not a change.
    async with world.other_client() as client:
        reading = await client.get(f"{API}/me", headers={"Origin": "https://evil.test"})
    assert reading.status_code == 401


async def test_repeated_login_attempts_are_slowed_down(world: World) -> None:
    body = {"email": "lesia@example.com", "password": "x" * 12}
    codes = [(await world.client.post(f"{API}/auth/login", json=body)).status_code for _ in range(11)]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429


# Email links


async def test_email_is_confirmed_by_the_link_in_the_letter(world: World) -> None:
    await world.register("lesia@example.com")
    await world.run_jobs()
    letter = email.OUTBOX[-1]
    assert letter.to == "lesia@example.com"
    assert "https://site.test/verify-email#" in letter.body

    token = world.last_link()
    assert (await world.client.post(f"{API}/auth/verify-email", json={"token": token})).status_code == 204
    assert (await world.client.get(f"{API}/me")).json()["email_verified"] is True
    again = await world.client.post(f"{API}/auth/verify-email", json={"token": token})
    assert (again.status_code, again.json()["error"]["code"]) == (422, "bad_token")


async def test_verification_letter_can_be_requested_again(world: World) -> None:
    await world.register("lesia@example.com")
    assert (await world.client.post(f"{API}/auth/verify-email/resend")).status_code == 204
    await world.run_jobs()
    assert len(email.OUTBOX) == 2


async def test_forgotten_password_is_replaced_and_every_session_ends(world: World) -> None:
    await world.register("lesia@example.com")
    await world.run_jobs()
    email.OUTBOX.clear()

    for address in ("lesia@example.com", "nobody@example.com"):
        response = await world.client.post(f"{API}/auth/password/forgot", json={"email": address})
        assert response.status_code == 204  # the same answer for both
    await world.run_jobs()
    assert [letter.to for letter in email.OUTBOX] == ["lesia@example.com"]
    assert "https://site.test/reset-password#" in email.OUTBOX[0].body

    new = {"token": world.last_link(), "password": "новий довгий пароль"}
    assert (await world.client.post(f"{API}/auth/password/reset", json=new)).status_code == 204
    assert (await world.client.get(f"{API}/me")).status_code == 401
    old = await world.client.post(
        f"{API}/auth/login", json={"email": "lesia@example.com", "password": PASSWORD}
    )
    fresh = await world.client.post(
        f"{API}/auth/login", json={"email": "lesia@example.com", "password": "новий довгий пароль"}
    )
    assert (old.status_code, fresh.status_code) == (401, 200)
    assert fresh.json()["email_verified"] is True


async def test_password_change_keeps_this_device_and_signs_out_the_others(world: World) -> None:
    await world.register("lesia@example.com")
    async with world.other_client() as phone:
        body = {"email": "lesia@example.com", "password": PASSWORD}
        assert (await phone.post(f"{API}/auth/login", json=body)).status_code == 200

        wrong = await world.client.post(
            f"{API}/me/password", json={"current": "x" * 12, "new": "інший пароль 99"}
        )
        assert (wrong.status_code, wrong.json()["error"]["code"]) == (422, "bad_password")
        change = {"current": PASSWORD, "new": "інший пароль 99"}
        assert (await world.client.post(f"{API}/me/password", json=change)).status_code == 204
        assert (await world.client.get(f"{API}/me")).status_code == 200
        assert (await phone.get(f"{API}/me")).status_code == 401


async def test_owner_sees_and_ends_their_sessions(world: World) -> None:
    await world.register("lesia@example.com")
    async with world.other_client() as phone:
        body = {"email": "lesia@example.com", "password": PASSWORD}
        await phone.post(f"{API}/auth/login", json=body, headers={"User-Agent": "Phone Browser"})
        listed = (await world.client.get(f"{API}/me/sessions")).json()
        assert len(listed) == 2
        assert sum(item["current"] for item in listed) == 1
        other = next(item for item in listed if not item["current"])
        assert other["user_agent"] == "Phone Browser"

        assert (await world.client.delete(f"{API}/me/sessions/{other['id']}")).status_code == 204
        assert (await phone.get(f"{API}/me")).status_code == 401
        assert len((await world.client.get(f"{API}/me/sessions")).json()) == 1


async def test_someone_elses_session_cannot_be_ended(world: World) -> None:
    await world.register("lesia@example.com")
    async with world.other_client() as other:
        await world.register("marko@example.com", client=other)
        theirs = (await other.get(f"{API}/me/sessions")).json()[0]["id"]
        assert (await world.client.delete(f"{API}/me/sessions/{theirs}")).status_code == 204
        assert (await other.get(f"{API}/me")).status_code == 200


# Profile and deletion


async def test_opening_the_profile_makes_an_author(world: World) -> None:
    await world.register("lesia@example.com")
    response = await world.client.patch(f"{API}/me", json={"is_public": True, "slug": "lesia"})
    assert response.status_code == 200
    assert response.json()["roles"] == ["author", "reader"]
    assert response.json()["slug"] == "lesia"
    assert response.json()["may_publish_directly"] is False  # a new author still goes through review


async def test_profile_address_is_checked(world: World) -> None:
    await world.register("lesia@example.com")
    async with world.other_client() as other:
        await world.register("marko@example.com", client=other)
        await other.patch(f"{API}/me", json={"slug": "marko"})
    taken = await world.client.patch(f"{API}/me", json={"slug": "marko"})
    bad = await world.client.patch(f"{API}/me", json={"slug": "Леся!"})
    unknown = await world.client.patch(f"{API}/me", json={"role": "administrator"})
    assert (taken.status_code, taken.json()["error"]["code"]) == (409, "slug_taken")
    assert (bad.status_code, bad.json()["error"]["code"]) == (422, "bad_slug")
    assert unknown.status_code == 422


async def test_account_is_deleted_after_typing_its_address(world: World) -> None:
    me = await world.register("lesia@example.com")
    wrong = await world.client.request("DELETE", f"{API}/me", json={"email": "other@example.com"})
    assert (wrong.status_code, wrong.json()["error"]["code"]) == (422, "bad_confirmation")
    assert (
        await world.client.request("DELETE", f"{API}/me", json={"email": "Lesia@example.com"})
    ).status_code == 204
    assert (await world.client.get(f"{API}/me")).status_code == 401
    async with world.database.session() as session:
        assert await session.get(User, uuid.UUID(me["id"])) is None
        entry = await session.scalar(select(AuditEntry))
    assert entry is not None
    assert (entry.action, entry.target_id, entry.actor_label) == (
        "user.delete_self",
        me["id"],
        "Леся <lesia@example.com>",
    )


# Google


async def google_sign_in(
    world: World, client: httpx.AsyncClient, person: GoogleAccount | None
) -> httpx.Response:
    world.google.person = person
    start = await client.get(f"{API}/auth/google", params={"next": "/me/settings"})
    assert start.status_code == 303
    assert start.headers["location"].startswith("https://accounts.google.test/")
    state = world.google.seen["state"]
    return await client.get(f"{API}/auth/google/callback", params={"code": "c0de", "state": state})


async def test_google_creates_a_confirmed_account(world: World) -> None:
    person = GoogleAccount(sub="g-1", email="lesia@gmail.com", email_verified=True, name="Леся")
    done = await google_sign_in(world, world.client, person)
    assert (done.status_code, done.headers["location"]) == (303, "https://site.test/me/settings")
    me = (await world.client.get(f"{API}/me")).json()
    assert (me["email"], me["email_verified"], me["has_google"], me["has_password"]) == (
        "lesia@gmail.com",
        True,
        True,
        False,
    )
    # PKCE: Google was given the challenge, and the callback proved it with the verifier.
    assert pkce_challenge(world.google.seen["verifier"]) == world.google.seen["challenge"]
    assert world.google.seen["redirect_uri"] == "https://site.test/api/v1/auth/google/callback"


async def test_google_finds_a_legacy_account_by_its_google_id(world: World) -> None:
    person = GoogleAccount(sub="g-1", email="lesia@gmail.com", email_verified=True, name="Леся")
    first = (await google_sign_in(world, world.client, person)).status_code
    renamed = GoogleAccount(sub="g-1", email="new-address@gmail.com", email_verified=True, name="Леся")
    async with world.other_client() as phone:
        await google_sign_in(world, phone, renamed)
        me = (await phone.get(f"{API}/me")).json()
    assert first == 303
    assert me["email"] == "lesia@gmail.com"


async def test_google_takes_over_an_address_registered_without_proof(world: World) -> None:
    """Someone registered the owner's address with a password. The owner's Google sign-in removes it."""
    async with world.other_client() as squatter:
        await world.register("lesia@gmail.com", client=squatter)
        person = GoogleAccount(sub="g-1", email="lesia@gmail.com", email_verified=True, name="Леся")
        await google_sign_in(world, world.client, person)
        assert (await squatter.get(f"{API}/me")).status_code == 401
    me = (await world.client.get(f"{API}/me")).json()
    assert (me["has_password"], me["email_verified"]) == (False, True)


async def test_google_sign_in_fails_safely(world: World) -> None:
    async with world.other_client() as client:
        failed = await google_sign_in(world, client, None)
        assert failed.headers["location"] == "https://site.test/sign-in?error=google_failed"
        unverified = GoogleAccount(sub="g-2", email="x@gmail.com", email_verified=False, name="X")
        refused = await google_sign_in(world, client, unverified)
        assert refused.headers["location"] == "https://site.test/sign-in?error=google_unverified"
        forged_state = await client.get(
            f"{API}/auth/google/callback", params={"code": "c", "state": "forged"}
        )
        assert forged_state.headers["location"] == "https://site.test/sign-in?error=google"
        assert (await client.get(f"{API}/me")).status_code == 401


async def test_google_sign_in_never_leaves_the_site(world: World) -> None:
    world.google.person = GoogleAccount(sub="g-1", email="l@gmail.com", email_verified=True, name="Л")
    await world.client.get(f"{API}/auth/google", params={"next": "//evil.test/x"})
    done = await world.client.get(
        f"{API}/auth/google/callback", params={"code": "c", "state": world.google.seen["state"]}
    )
    assert done.headers["location"] == "https://site.test/"


async def test_without_google_configured_the_button_explains_itself(world: World) -> None:
    world.client._transport.app.app.state.google = None  # type: ignore[attr-defined]
    response = await world.client.get(f"{API}/auth/google")
    assert (response.status_code, response.headers["location"]) == (
        303,
        "https://site.test/sign-in?error=google_unavailable",
    )
