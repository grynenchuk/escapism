"""The administration panel: who may open it, what it counts and what it can do."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import delete, event, func, select, update
from sqlalchemy.exc import DBAPIError

from app.modules.analytics.models import ActivityDay, WorkView
from app.modules.analytics.tracking import today
from app.modules.audit.models import AuditEntry
from app.modules.jobs.models import Job, JobStatus
from app.modules.publications.models import Work
from app.modules.users.models import Role, User
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_honours import publish, writer

BROWSER = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0) Firefox/130.0"}
BODY = "Тихий вечір пада на старі дахи і мовчить"
READER, AUTHOR, MODERATOR, EDITOR, ADMIN, SUPER = list(Role)
NOBODY = uuid.UUID(int=0)

# Endpoint and the roles that may read it.
READS: list[tuple[str, set[Role]]] = [
    ("/admin/dashboard", {ADMIN, SUPER}),
    ("/admin/analytics/audience", {ADMIN, SUPER}),
    ("/admin/analytics/authors", {ADMIN, SUPER}),
    ("/admin/analytics/works", {ADMIN, SUPER}),
    ("/admin/analytics/readers", {ADMIN, SUPER}),
    ("/admin/analytics/engagement", {ADMIN, SUPER}),
    ("/admin/analytics/traffic", {ADMIN, SUPER}),
    ("/admin/analytics/health", {ADMIN, SUPER}),
    ("/admin/analytics/contests", {ADMIN, SUPER}),
    ("/admin/works", {EDITOR, ADMIN, SUPER}),
    ("/admin/posts", {MODERATOR, ADMIN, SUPER}),
    ("/admin/categories", {EDITOR, ADMIN, SUPER}),
    ("/admin/system", {ADMIN, SUPER}),
]


@pytest.mark.parametrize("role", list(Role))
async def test_every_role_against_every_page(world: World, role: Role) -> None:
    async with world.other_client() as visitor:
        for path, _ in READS:
            assert (await visitor.get(API + path)).status_code == 401, path
    me = await person(world, world.client, "who@example.com", "Хто")
    if role is not READER:
        await world.grant(me["id"], role)
    for path, allowed in READS:
        response = await world.client.get(API + path)
        assert response.status_code == (200 if role in allowed else 403), (role, path, response.text)


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("PUT", f"/admin/works/{NOBODY}/hidden", {"reason": "причина"}),
        ("DELETE", f"/admin/works/{NOBODY}/hidden", None),
        ("PUT", f"/admin/works/{NOBODY}/category", {"category_id": ""}),
        ("PUT", f"/admin/posts/{NOBODY}/hidden", {"reason": "причина"}),
        ("POST", "/admin/categories", {"label": "Нова"}),
        ("DELETE", "/admin/categories/poetry", None),
        ("GET", f"/admin/users/{NOBODY}/activity", None),
        ("PUT", f"/admin/users/{NOBODY}/publishing-restriction", {"reason": "причина"}),
        ("POST", f"/admin/jobs/{NOBODY}/retry", None),
    ],
)
async def test_an_author_may_change_nothing(
    world: World, method: str, path: str, body: dict[str, Any] | None
) -> None:
    await writer(world, world.client, "author@example.com", "Ада")
    response = await world.client.request(method, API + path, json=body)
    assert response.status_code == 403, response.text


async def boss(world: World, client: httpx.AsyncClient) -> dict[str, Any]:
    me = await person(world, client, "boss@example.com", "Голова")
    await world.grant(me["id"], Role.ADMINISTRATOR)
    return me


async def slug_of(world: World, work_id: str) -> str:
    async with world.database.session() as session:
        return str(await session.scalar(select(Work.slug).where(Work.id == uuid.UUID(work_id))))


async def views(world: World, work_id: str) -> tuple[int, int]:
    """The counter readers see, and the rows statistics are made from."""
    wanted = uuid.UUID(work_id)
    async with world.database.session() as session:
        counter = await session.scalar(select(Work.view_count).where(Work.id == wanted))
        rows = await session.scalar(
            select(func.count()).select_from(WorkView).where(WorkView.work_id == wanted)
        )
    return int(counter or 0), int(rows or 0)


async def test_a_view_counts_once_and_only_for_a_reader(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    work = await publish(world.client, BODY)
    path = f"{API}/works/{await slug_of(world, work)}"
    async with world.other_client() as guest, world.other_client() as staff:
        await boss(world, staff)
        for client, headers in (
            (world.client, BROWSER),  # the author
            (staff, BROWSER),  # the administration
            (guest, {"User-Agent": "Googlebot/2.1"}),
            (guest, {"User-Agent": ""}),
        ):
            assert (await client.get(path, headers=headers)).status_code == 200
        assert await views(world, work) == (0, 0)

        first = await guest.get(path, headers=BROWSER)
        assert first.json()["view_count"] == 1
        again = await guest.get(path, headers=BROWSER)
        assert again.json()["view_count"] == 1
    assert await views(world, work) == (1, 1)


def metric(report: dict[str, Any], key: str) -> dict[str, Any]:
    return next(item for item in report["metrics"] if item["key"] == key)


async def test_dashboard_counts_what_happened_and_admits_what_it_cannot(world: World) -> None:
    await boss(world, world.client)
    async with world.other_client() as author:
        me = await writer(world, author, "a@example.com", "Ада")
        work = await publish(author, BODY)
    path = f"{API}/works/{await slug_of(world, work)}"
    async with world.other_client() as guest:
        await guest.get(path, headers=BROWSER)
    async with world.database.session() as session:
        # Someone who registered 40 days ago belongs to the previous period.
        await session.execute(
            update(User)
            .where(User.id == uuid.UUID(me["id"]))
            .values(created_at=datetime.now(UTC) - timedelta(days=40))
        )
        await session.commit()

    report = (await world.client.get(f"{API}/admin/dashboard")).json()
    registrations = metric(report, "registrations")
    assert (registrations["value"], registrations["previous"]) == (1, 1)
    assert len(registrations["series"]) == 30
    assert sum(point["value"] for point in registrations["series"]) == 1
    assert metric(report, "publications")["value"] == 1

    seen = metric(report, "views")
    assert seen["value"] == 1
    # Views are recorded from today: earlier days are unknown, not empty, and there is nothing to compare.
    assert seen["previous"] is None
    assert seen["series"][0]["value"] is None
    assert seen["series"][-1]["value"] == 1
    assert seen["tracked_since"] == today().isoformat()

    assert report["totals"]["works_published"] == 1
    assert report["top_works"][0]["views"] == 1
    assert report["top_authors"][0]["alias"] == "Ада"


async def test_periods_are_checked_and_empty_ones_are_zero(world: World) -> None:
    await boss(world, world.client)
    backwards = await world.client.get(f"{API}/admin/dashboard?start=2026-02-02&end=2026-01-01")
    assert backwards.status_code == 422, backwards.text
    endless = await world.client.get(f"{API}/admin/dashboard?start=1990-01-01")
    assert endless.status_code == 422, endless.text

    old = await world.client.get(f"{API}/admin/analytics/audience?start=2020-01-01&end=2020-12-31")
    report = old.json()
    assert report["period"]["bucket"] == "week"
    assert metric(report, "registrations")["value"] == 0
    assert metric(report, "views")["value"] is None
    assert report["daily_active"] is None
    assert report["retention"] == []


async def test_active_users_and_retention(world: World) -> None:
    await boss(world, world.client)
    async with world.other_client() as other:
        came_back = await person(world, other, "b@example.com", "Бо")
    registered = datetime.now(UTC) - timedelta(days=10)
    async with world.database.session() as session:
        user = uuid.UUID(came_back["id"])
        await session.execute(update(User).where(User.id == user).values(created_at=registered))
        session.add(ActivityDay(user_id=user, day=today() - timedelta(days=10)))
        session.add(ActivityDay(user_id=user, day=today() - timedelta(days=6)))
        await session.commit()

    report = (await world.client.get(f"{API}/admin/analytics/audience")).json()
    # The administrator registered and is active today; Бо registered ten days ago.
    assert (report["daily_active"], report["weekly_active"], report["monthly_active"]) == (2, 2, 2)
    week = next(item for item in report["retention"] if item["days"] == 7)
    assert (week["eligible"], week["returned"]) == (1, 1)


async def test_the_dashboard_does_not_ask_more_for_more_authors(world: World) -> None:
    await boss(world, world.client)

    async def queries() -> int:
        seen: list[str] = []
        engine = world.api.state.database.engine.sync_engine

        def note(_: Any, __: Any, statement: str, *___: Any) -> None:
            seen.append(statement)

        event.listen(engine, "before_cursor_execute", note)
        try:
            assert (await world.client.get(f"{API}/admin/dashboard")).status_code == 200
        finally:
            event.remove(engine, "before_cursor_execute", note)
        return len(seen)

    async def add(number: int) -> None:
        async with world.other_client() as client:
            await writer(world, client, f"w{number}@example.com", f"Автор {number}")
            await publish(client, f"{BODY} {number}")

    await add(1)
    before = await queries()
    await add(2)
    await add(3)
    assert await queries() == before


async def test_a_hidden_work_leaves_every_public_page_until_restored(world: World) -> None:
    author = await writer(world, world.client, "a@example.com", "Ада")
    work = await publish(world.client, BODY)
    slug = await slug_of(world, work)
    async with world.other_client() as admin, world.other_client() as guest:
        await boss(world, admin)
        url = f"{API}/admin/works/{work}/hidden"
        assert (await admin.put(url, json={"reason": "Чужий текст"})).status_code == 204
        assert (await admin.put(url, json={"reason": "Чужий текст"})).status_code == 409

        assert (await guest.get(f"{API}/works/{slug}")).status_code == 404
        assert (await guest.get(f"{API}/works")).json()["total"] == 0
        page = (await guest.get(f"{API}/authors/{author['slug']}")).json()
        assert page["works"]["total"] == 0

        # The author cannot publish it back into sight.
        mine = (await world.client.get(f"{API}/me/works")).json()
        assert mine[0]["hidden_reason"] == "Чужий текст"
        assert (await world.client.post(f"{API}/manage/works/{work}/unpublish")).status_code == 200
        assert (await world.client.post(f"{API}/manage/works/{work}/publish")).status_code == 200
        assert (await guest.get(f"{API}/works/{slug}")).status_code == 404

        hidden = (await admin.get(f"{API}/admin/works?state=hidden")).json()
        assert [item["state"] for item in hidden["items"]] == ["hidden"]
        card = (await admin.get(f"{API}/admin/works/{work}")).json()
        assert card["texts"][0]["body"] == BODY
        assert [entry["action"] for entry in card["history"]] == ["work.hide"]

        assert (await admin.delete(url)).status_code == 204
        assert (await guest.get(f"{API}/works/{slug}")).status_code == 200


async def test_a_draft_text_stays_with_its_author(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    created = await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Чернетка"})
    work = created.json()["id"]
    await world.client.patch(f"{API}/manage/works/{work}", json={"body": "таємний текст"})
    async with world.other_client() as admin:
        await boss(world, admin)
        card = await admin.get(f"{API}/admin/works/{work}")
        assert card.json()["work"]["state"] == "draft"
        assert card.json()["texts"] == []
        assert "таємний" not in card.text


async def test_moderators_hide_and_restore_posts(world: World) -> None:
    async with world.other_client() as writer_client:
        await person(world, writer_client, "w@example.com", "Віра")
        made = await writer_client.post(f"{API}/posts", json={"body": "Слово про поезію", "topic": "Поезія"})
        assert made.status_code == 201, made.text
        post = made.json()["id"]
        me = await person(world, world.client, "m@example.com", "Мод")
        await world.grant(me["id"], Role.MODERATOR)

        url = f"{API}/admin/posts/{post}/hidden"
        assert (await world.client.put(url, json={"reason": "Образи"})).status_code == 204
        listed = (await world.client.get(f"{API}/admin/posts?hidden=true")).json()
        assert [item["id"] for item in listed["items"]] == [post]
        assert (await writer_client.get(f"{API}/posts/{post}")).status_code in (200, 404)
        async with world.other_client() as guest:
            assert (await guest.get(f"{API}/posts/{post}")).status_code == 404
        # Its writer may not bring it back.
        revived = await writer_client.patch(f"{API}/posts/{post}", json={"status": "published"})
        assert revived.status_code in (403, 404), revived.text

        assert (await world.client.delete(url)).status_code == 204
        async with world.other_client() as guest:
            assert (await guest.get(f"{API}/posts/{post}")).status_code == 200


async def test_publishing_restriction_is_applied_and_lifted(world: World) -> None:
    author = await writer(world, world.client, "a@example.com", "Ада")
    created = await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Вірш"})
    work = created.json()["id"]
    await world.client.patch(f"{API}/manage/works/{work}", json={"body": BODY})
    async with world.other_client() as admin:
        await boss(world, admin)
        url = f"{API}/admin/users/{author['id']}/publishing-restriction"
        assert (await admin.put(url, json={"reason": "Плагіат"})).status_code == 200
        assert (await world.client.post(f"{API}/manage/works/{work}/publish")).status_code == 403
        activity = (await admin.get(f"{API}/admin/users/{author['id']}/activity")).json()
        assert activity["publishing_restriction_reason"] == "Плагіат"
        assert activity["works"] == {"published": 0, "drafts": 1, "hidden": 0}
        assert [entry["action"] for entry in activity["history"]] == ["user.publishing_restrict"]
        assert (await admin.delete(url)).status_code == 200
        assert (await admin.delete(url)).status_code == 409
    assert (await world.client.post(f"{API}/manage/works/{work}/publish")).status_code == 200


async def test_users_are_filtered_on_the_server(world: World) -> None:
    await boss(world, world.client)
    async with world.other_client() as author:
        await writer(world, author, "a@example.com", "Ада")
        await publish(author, BODY)

    async def names(query: str) -> list[str]:
        response = await world.client.get(f"{API}/admin/users?{query}")
        assert response.status_code == 200, response.text
        return [item["alias"] for item in response.json()["items"]]

    assert await names("has_works=true") == ["Ада"]
    assert await names("has_works=false") == ["Голова"]
    assert await names("sort=works") == ["Ада", "Голова"]
    assert await names(f"created_from={today().isoformat()}&active_days=1&sort=alias") == ["Ада", "Голова"]
    assert await names("created_to=2020-01-01") == []
    listed = (await world.client.get(f"{API}/admin/users?q=Ада")).json()
    assert listed["items"][0]["published_works"] == 1


async def test_rubrics_are_managed_but_never_emptied_by_force(world: World) -> None:
    await boss(world, world.client)
    made = await world.client.post(f"{API}/admin/categories", json={"label": "Листи"})
    assert made.status_code == 201, made.text
    new = made.json()["id"]
    assert (await world.client.post(f"{API}/admin/categories", json={"label": "Листи"})).status_code == 409
    renamed = await world.client.patch(f"{API}/admin/categories/{new}", json={"label": "Листування"})
    assert renamed.status_code == 204
    rows = (await world.client.get(f"{API}/admin/categories")).json()
    assert next(row for row in rows if row["id"] == new)["label"] == "Листування"
    fixed = next(row for row in rows if row["fixed"])
    assert (await world.client.delete(f"{API}/admin/categories/{fixed['id']}")).status_code == 409
    assert (await world.client.delete(f"{API}/admin/categories/{new}")).status_code == 204


async def test_the_journal_is_searchable_and_cannot_be_rewritten(world: World) -> None:
    await boss(world, world.client)
    await world.client.post(f"{API}/admin/categories", json={"label": "Листи"})

    async def found(query: str) -> int:
        return int((await world.client.get(f"{API}/admin/audit?{query}")).json()["total"])

    assert await found("target_type=category") == 1
    assert await found("action=category.create&q=Лист") == 1
    assert await found("q=немає такого") == 0
    assert await found(f"date_from={today().isoformat()}&target_type=category") == 1
    assert await found("date_to=2020-01-01") == 0

    for statement in (update(AuditEntry).values(action="x"), delete(AuditEntry)):
        async with world.database.session() as session:
            with pytest.raises(DBAPIError):
                await session.execute(statement)


async def test_a_buried_job_can_be_run_again(world: World) -> None:
    await boss(world, world.client)
    async with world.database.session() as session:
        job = Job(kind="media.cleanup", dedupe_key="t", status=JobStatus.DEAD, attempts=5, last_error="boom")
        session.add(job)
        await session.commit()
        job_id = job.id
    state = (await world.client.get(f"{API}/admin/system")).json()
    assert (state["database"], state["failed_total"], state["failed"][0]["last_error"]) == ("ok", 1, "boom")
    world.announced.sent.clear()
    assert (await world.client.post(f"{API}/admin/jobs/{job_id}/retry")).status_code == 204
    assert world.announced.sent == [job_id]
    assert (await world.client.post(f"{API}/admin/jobs/{job_id}/retry")).status_code == 404


async def test_analytics_pages_answer_with_data(world: World) -> None:
    await boss(world, world.client)
    async with world.other_client() as author, world.other_client() as reader:
        await writer(world, author, "a@example.com", "Ада")
        work = await publish(author, BODY)
        slug = await slug_of(world, work)
        await person(world, reader, "r@example.com", "Ром")
        await reader.get(f"{API}/works/{slug}", headers=BROWSER)
        said = await reader.post(f"{API}/posts", json={"body": "Гарно", "work_slug": slug})
        assert said.status_code == 201, said.text
        await reader.put(f"{API}/posts/{said.json()['id']}/like")
        assert (await reader.put(f"{API}/works/{slug}/like")).status_code == 204
        assert (await reader.put(f"{API}/works/{slug}/save")).status_code == 204
        # The author's own mark is not audience, though it is a use of the function.
        assert (await author.put(f"{API}/works/{slug}/like")).status_code == 204

    async def get(path: str) -> dict[str, Any]:
        response = await world.client.get(f"{API}/admin/analytics/{path}")
        assert response.status_code == 200, response.text
        return dict(response.json())

    works = await get("works?sort=engagement&category_id=&format=post")
    row = works["items"][0]
    assert (row["views"], row["readers"], row["comments"], row["engagement"]) == (1, 1, 1, None)
    assert (row["likes"], row["saves"]) == (1, 1)
    authors = await get("authors?sort=engagement")
    assert authors["summary"]["authors"] == 1
    assert authors["summary"]["new_authors"] == 1
    assert authors["items"][0]["comments"] == 1
    readers = await get("readers")
    assert (readers["summary"]["members"], readers["summary"]["new_members"]) == (1, 1)
    engagement = await get("engagement")
    assert engagement["participation"]["readers_interacted"] == 1
    used = {feature["key"]: feature["actions"] for feature in engagement["features"]}
    assert used["works"] == 1
    assert used["posts"] == 1
    assert (used["work_likes"], used["work_saves"], used["shop_purchases"]) == (2, 1, 0)
    assert metric(engagement, "work_likes")["value"] == 2
    assert engagement["economy"]["spent"] == 0
    contests = await get("contests")
    assert contests["total"] == 0
    assert contests["average_participants"] is None


async def test_visits_and_reading_are_counted_without_keeping_who(world: World) -> None:
    await boss(world, world.client)
    async with world.other_client() as author, world.other_client() as guest:
        await writer(world, author, "a@example.com", "Ада")
        slug = await slug_of(world, await publish(author, BODY))
        seen = {"path": "/works/secret-token", "referrer": "https://www.example.org/page?q=private"}
        for _ in range(2):
            assert (await guest.post(f"{API}/visits", json=seen, headers=BROWSER)).status_code == 204
        sign_up = {"path": "/register", "utm_source": "Telegram"}
        assert (await guest.post(f"{API}/visits", json=sign_up, headers=BROWSER)).status_code == 204
        # A program and a moderator are not visitors.
        await guest.post(f"{API}/visits", json=seen, headers={"User-Agent": "Googlebot/2.1"})
        await world.client.post(f"{API}/visits", json=seen, headers=BROWSER)

        await guest.get(f"{API}/works/{slug}", headers=BROWSER)
        for depth, seconds in ((95, 8), (40, 7)):
            said = {"depth": depth, "seconds": seconds}
            response = await guest.post(f"{API}/works/{slug}/reading", json=said, headers=BROWSER)
            assert response.status_code == 204, response.text

    report = (await world.client.get(f"{API}/admin/analytics/traffic")).json()
    assert (report["page_views"], report["guest_visits"], report["member_visits"]) == (2, 1, 0)
    assert metric(report, "visits")["value"] == 1
    assert {one["label"] for one in report["sections"]} == {"works", "register"}
    assert {one["label"] for one in report["sources"]} == {"example.org", "telegram"}
    assert report["funnel"]["sign_up_visits"] == 1
    assert report["reading"] == {"measured": 1, "finished": 1, "average_seconds": 15}


async def test_errors_speed_and_searches_say_nothing_about_who(world: World) -> None:
    await boss(world, world.client)
    async with world.other_client() as guest:
        error = {
            "path": "/reset-password?token=abc",
            "message": "Cannot read x of a@example.com https://site.test/p?token=secret",
            "source": "/assets/index.js:10",
        }
        for _ in range(2):
            assert (await guest.post(f"{API}/errors", json=error, headers=BROWSER)).status_code == 204
        timing = {"path": "/read", "lcp": 1200, "ttfb": 100}
        assert (await guest.post(f"{API}/timings", json=timing, headers=BROWSER)).status_code == 204
        for query, found in (("  Ліс ", True), ("ліс", False), ("me@example.com", False)):
            said = {"scope": "catalogue", "query": query, "found": found}
            assert (await guest.post(f"{API}/searches", json=said, headers=BROWSER)).status_code == 204

    report = (await world.client.get(f"{API}/admin/analytics/health")).json()
    assert report["error_count"] == 2
    (seen,) = report["errors"]
    assert seen["message"] == "Cannot read x of … https://site.test/p"
    assert (seen["section"], seen["times"]) == ("other", 2)
    assert {(row["metric"], row["p75"]) for row in report["speed"]} == {("lcp", 1200), ("ttfb", 100)}
    assert report["searches"] == [{"scope": "catalogue", "query": "ліс", "times": 2, "empty": 1}]
    assert report["missed_searches"] == report["searches"]
    routes = {row["route"] for row in report["api"]}
    assert "POST /searches" in routes, routes
