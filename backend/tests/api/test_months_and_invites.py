"""The events of the month, invitations, the creators' mark and service letters."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app import legacy_import
from app.infrastructure import email
from app.modules.analytics.models import ActivityDay
from app.modules.auth.google import GoogleAccount
from app.modules.monthly import service as monthly
from app.modules.monthly.plan import NEEDED, THEMES, Task, Theme
from app.modules.referrals import service as referrals
from app.modules.titles import service as titles
from app.modules.titles.models import CREATOR, UserTitle
from app.modules.users.models import Role, User
from app.modules.wallet.models import WalletTransaction
from app.modules.wallet.rewards import today
from tests.api.conftest import World, count_now
from tests.api.test_communities import API, person
from tests.api.test_grand_achievements import ok
from tests.api.test_honours import POEM, publish, writer
from tests.api.test_posts import code
from tests.api.test_reader_achievements import REMARK, say, work_slug


async def paid(world: World, user_id: str, reason: str) -> list[int]:
    async with world.database.session() as session:
        query = select(WalletTransaction.amount).where(
            WalletTransaction.user_id == uuid.UUID(user_id), WalletTransaction.reason == reason
        )
        return list(await session.scalars(query))


# The month


def test_every_month_has_tasks_that_can_be_counted() -> None:
    known = set(monthly._queries(uuid.uuid4(), monthly.current()))
    assert set(THEMES) == set(range(1, 13))
    for theme in THEMES.values():
        assert len(theme.tasks) == NEEDED + 1
        assert len({task.code for task in theme.tasks}) == len(theme.tasks)
        assert all(task.counts in known and task.goal > 0 and task.amount > 0 for task in theme.tasks)


async def test_every_number_can_be_read(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    me = await person(world, world.client, "a@example.com", "Ада")
    names = list(monthly._queries(uuid.uuid4(), monthly.current()))
    theme = Theme("Усе", "", tuple(Task(name, name, "", name, 1, 1) for name in names))
    monkeypatch.setitem(THEMES, today().month, theme)
    async with world.database.session() as session:
        found = await monthly.measure(session, uuid.UUID(me["id"]), monthly.current())
    assert set(found) == set(names)


async def test_tasks_pay_by_themselves_once_and_four_of_five_close_the_month(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    tasks = (
        Task("one", "Вірш", "", "poems", 1, 10),
        Task("two", "Відгук", "", "reviewed", 1, 20),
        Task("three", "Серце", "", "likes", 1, 30),
        Task("four", "Візит", "", "visits", 1, 40),
        Task("five", "Роман", "", "words", 100_000, 50),
    )
    monkeypatch.setitem(THEMES, today().month, Theme("Проба", "Лід", tasks))
    # Keeps the last month out of it on the first days of a month.
    monkeypatch.setattr(monthly, "LATE", timedelta(0))
    await writer(world, world.client, "a@example.com", "Ада")
    slug = await work_slug(world, await publish(world.client, POEM))
    # One's own marks and remarks count for nothing.
    await ok(await world.client.put(f"{API}/works/{slug}/like"))
    await say(world.client, body=REMARK, work_slug=slug)
    async with world.other_client() as reader:
        me = await writer(world, reader, "r@example.com", "Роман")
        await publish(reader, POEM + "\nІ ще один рядок, бо все має бути своїм.")
        await ok(await reader.put(f"{API}/works/{slug}/like"))
        month = (await reader.get(f"{API}/me/month")).json()
        assert (month["done"], month["finale_paid"]) == (3, False)
        await say(reader, body=REMARK, work_slug=slug)
        # Nobody has to open the page: the job counts it too, and both together pay once.
        await count_now(world)
        month = (await reader.get(f"{API}/me/month")).json()
        assert (month["done"], month["finale_paid"], month["completed"]) == (4, True, 1)
        assert sorted(await paid(world, me["id"], "month")) == [10, 20, 30, 40]
        assert await paid(world, me["id"], "month_all") == [200]
    month = (await world.client.get(f"{API}/me/month")).json()
    assert {task["code"] for task in month["tasks"] if task["paid"]} == {"one", "four"}


async def test_what_was_done_last_month_does_not_count_now(world: World) -> None:
    me = await person(world, world.client, "a@example.com", "Ада")
    first = today().replace(day=1)
    async with world.database.session() as session:
        for back in range(1, 6):
            session.add(ActivityDay(user_id=uuid.UUID(me["id"]), day=first - timedelta(days=back)))
        await session.flush()
        now = monthly.current()
        before = monthly.Period((first - timedelta(days=1)).replace(day=1))
        assert before.next == first and before.until == now.since
        me_id = uuid.UUID(me["id"])
        counts = [await session.scalar(monthly._queries(me_id, one)["visits"]) for one in (before, now)]
    assert counts == [5, 1]


# Invitations


async def visit(world: World, user_id: str, days: int) -> None:
    async with world.database.session() as session:
        for back in range(1, days):
            session.add(ActivityDay(user_id=uuid.UUID(user_id), day=today() - timedelta(days=back)))
        await session.commit()


async def confirm(world: World, address: str) -> None:
    async with world.database.session() as session:
        await session.execute(
            update(User).where(User.email == address).values(email_verified_at=datetime.now(UTC))
        )
        await session.commit()


async def settle(world: World, user_id: str) -> bool:
    async with world.database.session() as session:
        done = await referrals.settle(session, uuid.UUID(user_id))
        await session.commit()
        return done


async def test_a_friend_brings_a_bonus_only_after_settling_in(world: World) -> None:
    host = await writer(world, world.client, "a@example.com", "Ада")
    slug = await work_slug(world, await publish(world.client, POEM))
    mine = (await world.client.get(f"{API}/me/invitations")).json()
    assert mine["link"] == f"https://site.test/register?invite={mine['code']}"
    assert (await world.client.get(f"{API}/me/invitations")).json()["code"] == mine["code"]
    async with world.other_client() as friend:
        assert (await friend.get(f"{API}/invitations/{mine['code']}")).json() == {"alias": "Ада", "bonus": 50}
        body = {
            "email": "f@example.com",
            "password": "довгий пароль 42",
            "alias": "Друг",
            "accept_terms": True,
            "invite": mine["code"],
        }
        guest = (await friend.post(f"{API}/auth/register", json=body)).json()
        assert not await settle(world, guest["id"])
        await visit(world, guest["id"], 3)
        for _ in range(2):
            await say(friend, body=REMARK, work_slug=slug)
        assert not await settle(world, guest["id"])  # the address is not confirmed
        await confirm(world, "f@example.com")
        assert await settle(world, guest["id"])
        assert not await settle(world, guest["id"])
        assert await paid(world, guest["id"], "referral_welcome") == [50]
    assert await paid(world, host["id"], "referral") == [100]
    after = (await world.client.get(f"{API}/me/invitations")).json()
    assert (after["joined"], after["settled"], after["paid_this_month"]) == (1, 1, 1)
    await count_now(world)
    earned = (await world.client.get(f"{API}/me/honours")).json()["achievements"]
    assert "Привів друга" in {item["title"] for item in earned if item["earned_at"]}


async def test_friends_over_the_months_limit_wait(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(referrals, "MONTH_LIMIT", 0)
    host = await person(world, world.client, "a@example.com", "Ада")
    async with world.other_client() as friend, world.database.session() as session:
        guest = await writer(world, friend, "f@example.com", "Друг")
        code_ = (await world.client.get(f"{API}/me/invitations")).json()["code"]
        await referrals.join(session, uuid.UUID(guest["id"]), code_)
        await session.commit()
        await publish(friend, POEM)
        await visit(world, guest["id"], 3)
        await confirm(world, "f@example.com")
        assert not await settle(world, guest["id"])
        monkeypatch.setattr(referrals, "MONTH_LIMIT", 1)
        assert await settle(world, guest["id"])
    assert await paid(world, host["id"], "referral") == [100]


async def test_a_bad_code_never_stops_a_registration_and_google_keeps_a_good_one(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    invite = (await world.client.get(f"{API}/me/invitations")).json()["code"]
    assert (await world.client.get(f"{API}/invitations/nobody")).status_code == 404
    async with world.other_client() as other:
        body = {"email": "b@example.com", "password": "довгий пароль 42", "alias": "Б", "accept_terms": True}
        response = await other.post(f"{API}/auth/register", json={**body, "invite": "nobody"})
        assert response.status_code == 201
    async with world.other_client() as other:
        world.google.person = GoogleAccount("g-9", "g@gmail.com", True, "Гість")
        await other.get(f"{API}/auth/google", params={"next": "/reader", "invite": invite})
        state = world.google.seen["state"]
        done = await other.get(f"{API}/auth/google/callback", params={"code": "c", "state": state})
        assert done.headers["location"] == "https://site.test/reader"
    assert (await world.client.get(f"{API}/me/invitations")).json()["joined"] == 1


# The creators' mark


async def test_the_creators_mark_is_given_by_hand_and_for_good(world: World) -> None:
    author = await writer(world, world.client, "a@example.com", "Ада")
    async with world.other_client() as admin:
        boss = await person(world, admin, "boss@example.com", "Бос")
        await world.grant(boss["id"], Role.ADMINISTRATOR)
        [mark] = [t for t in (await admin.get(f"{API}/admin/titles")).json() if t["code"] == CREATOR]
        assert (mark["kind"], mark["duration_days"], mark["conditions"]) == ("honorary", None, [])
        refused = await admin.patch(f"{API}/admin/titles/{mark['id']}", json={"duration_days": 30})
        assert code(refused) == (422, "permanent_title")
        url = f"{API}/admin/titles/{mark['id']}/grant"
        soon = (datetime.now(UTC) + timedelta(days=5)).isoformat()
        body = {"author_slug": author["slug"], "reason": "Верстка"}
        assert code(await admin.post(url, json={**body, "expires_at": soon})) == (422, "permanent_title")
        await ok(await admin.post(url, json=body))
        # The operator's command serves those who cannot give it to themselves.
        async with world.database.session() as session:
            assert await titles.make_creator(session, "boss@example.com", "Код")
            assert not await titles.make_creator(session, "boss@example.com", "Код")
    [held] = (await world.client.get(f"{API}/authors/{author['slug']}/honours")).json()["titles"]
    assert (held["code"], held["expires_at"], held["active"]) == (CREATOR, None, True)


async def test_the_import_marks_the_creators_once_and_never_after_it_was_taken(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    me = await person(world, world.client, "a@example.com", "Ада")
    monkeypatch.setattr(legacy_import, "CREATORS", (uuid.UUID(me["id"]), uuid.uuid4()))
    async with world.database.session() as session:
        for expected in (1, 0):
            summary = legacy_import.Summary()
            await legacy_import._creators(session, summary)
            assert summary.creators == expected
        await session.execute(update(UserTitle).values(revoked_at=datetime.now(UTC)))
        summary = legacy_import.Summary()
        await legacy_import._creators(session, summary)
        assert summary.creators == 0


# Letters


async def test_letters_have_two_forms_and_follow_what_happened(world: World) -> None:
    await world.register("lesia@example.com", "Леся <b>")
    await world.run_jobs()
    [first] = email.OUTBOX
    token = world.last_link()
    assert f"https://site.test/verify-email#{token}" in first.body and f"#{token}" in first.html
    assert "Леся &lt;b&gt;" in first.html and "<b>" not in first.html
    await ok(await world.client.post(f"{API}/auth/verify-email", json={"token": token}))
    await ok(
        await world.client.post(
            f"{API}/me/password", json={"current": "довгий пароль 42", "new": "інший пароль 99"}
        )
    )
    await world.run_jobs()
    assert [one.subject for one in email.OUTBOX[1:]] == [
        "Ласкаво просимо до Escapism",
        "Пароль до Escapism змінено",
    ]


async def test_only_administrators_see_letters_and_no_address_is_shown(world: World) -> None:
    me = await world.register("lesia@example.com")
    await world.run_jobs()
    assert (await world.client.get(f"{API}/admin/mail")).status_code == 403
    assert (await world.client.post(f"{API}/admin/mail/test")).status_code == 403
    await world.grant(me["id"], Role.SUPER_ADMINISTRATOR)
    seen = await world.client.get(f"{API}/admin/mail")
    assert "lesia@example.com" not in seen.text
    data = seen.json()
    assert (data["configured"], data["waiting"], data["failed"]) == (False, 0, 0)
    assert [row["label"] for row in data["recent"]] == ["Підтвердження адреси"]
    await ok(await world.client.post(f"{API}/admin/mail/test"))
    assert email.OUTBOX[-1].subject == "Пробний лист від Escapism"


async def test_nobody_is_welcomed_twice(world: World) -> None:
    from app.modules.jobs.models import Job
    from app.modules.mailing import service as mailing
    from app.modules.mailing.letters import LetterKind

    me = await world.register("lesia@example.com")
    async with world.database.session() as session:
        for _ in range(2):
            await mailing.request(session, uuid.UUID(me["id"]), LetterKind.WELCOME, once=True)
        found = await session.scalar(select(func.count()).where(Job.kind == mailing.SEND_JOB))
    assert found == 1
