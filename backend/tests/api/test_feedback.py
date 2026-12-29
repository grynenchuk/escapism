"""Supporting the site, complaints and suggestions: who may, what is refused, who is told."""

from typing import Any

from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_decisions import told
from tests.api.test_posts import someone, write


def general(details: str = "Щось пішло не так на сайті") -> dict[str, str]:
    return {"target_type": "general", "reason": "other", "details": details}


async def counts(client: Any) -> tuple[int, int]:
    found = (await client.get(f"{API}/me/counts")).json()
    return int(found["complaints"]), int(found["suggestions"])


async def test_the_support_page_is_edited_by_administrators_only(world: World) -> None:
    empty = await world.client.get(f"{API}/support")
    assert empty.status_code == 200, empty.text
    assert empty.json()["methods"] == [] and empty.json()["updated_at"] is None

    await person(world, world.client, "reader@example.com", "Марта")
    page = {
        "title": "Підтримай нас",
        "body": "Дякуємо",
        "methods": [
            {"name": "Банка", "url": "https://send.monobank.ua/jar/x"},
            {"name": "Картка", "details": "0000 0000 0000 0000", "hidden": True},
        ],
    }
    async with (
        someone(world, "mod@example.com", "Модератор") as (moderator, m),
        someone(world, "admin@example.com", "Адміністратор") as (admin, a),
    ):
        await world.grant(m["id"], Role.MODERATOR)
        await world.grant(a["id"], Role.ADMINISTRATOR)
        for client in (world.client, moderator):
            assert (await client.put(f"{API}/admin/support", json=page)).status_code == 403
            assert (await client.get(f"{API}/admin/support")).status_code == 403
        bad = {**page, "methods": [{"name": "X", "url": "javascript:alert(1)"}]}
        assert (await admin.put(f"{API}/admin/support", json=bad)).status_code == 422

        saved = await admin.put(f"{API}/admin/support", json=page)
        assert saved.status_code == 200, saved.text
        assert [one["name"] for one in saved.json()["methods"]] == ["Банка", "Картка"]
        shown = (await world.client.get(f"{API}/support")).json()
        assert shown["title"] == "Підтримай нас"
        assert [one["name"] for one in shown["methods"]] == ["Банка"]

        page["methods"] = []
        assert (await admin.put(f"{API}/admin/support", json=page)).status_code == 200
        assert (await admin.get(f"{API}/admin/support")).json()["methods"] == []


async def test_the_social_links_are_set_by_administrators_only(world: World) -> None:
    none = {"tiktok": "", "threads": "", "instagram": "", "telegram": "", "facebook": ""}
    empty = await world.client.get(f"{API}/socials")
    assert empty.status_code == 200, empty.text
    assert empty.json() == none

    links = {**none, "telegram": " https://t.me/escapism ", "instagram": "instagram.com/escapism"}
    await person(world, world.client, "reader@example.com", "Марта")
    async with (
        someone(world, "mod@example.com", "Модератор") as (moderator, m),
        someone(world, "admin@example.com", "Адміністратор") as (admin, a),
    ):
        await world.grant(m["id"], Role.MODERATOR)
        await world.grant(a["id"], Role.ADMINISTRATOR)
        for client in (world.client, moderator):
            assert (await client.put(f"{API}/admin/socials", json=links)).status_code == 403
        for address in ("http://t.me/escapism", "javascript:alert(1)", "https://name@evil.test"):
            refused = await admin.put(f"{API}/admin/socials", json={**none, "telegram": address})
            assert refused.status_code == 422, address
        assert (await admin.put(f"{API}/admin/socials", json={})).status_code == 422

        saved = await admin.put(f"{API}/admin/socials", json=links)
        assert saved.status_code == 200, saved.text
        shown = {
            **none,
            "telegram": "https://t.me/escapism",
            "instagram": "https://instagram.com/escapism",
        }
        assert saved.json() == shown
        assert (await world.client.get(f"{API}/socials")).json() == shown

        assert (await admin.put(f"{API}/admin/socials", json=none)).status_code == 200
        assert (await world.client.get(f"{API}/socials")).json() == none


async def test_a_complaint_reaches_the_moderators_and_the_answer_the_reporters(world: World) -> None:
    await person(world, world.client, "author@example.com", "Марта")
    post = await write(world.client, "Купуйте щось негайно", topic="Реклама")
    body = {"target_type": "post", "target": post["id"], "reason": "spam"}
    # Not about one's own words.
    own = await world.client.post(f"{API}/complaints", json=body)
    assert own.status_code == 422 and own.json()["error"]["code"] == "own_target"

    async with (
        someone(world, "a@example.com", "Леся") as (lesia, _),
        someone(world, "b@example.com", "Богдан") as (bohdan, _),
        someone(world, "mod@example.com", "Модератор") as (moderator, m),
    ):
        await world.grant(m["id"], Role.MODERATOR)
        first = await lesia.post(f"{API}/complaints", json=body)
        assert first.status_code == 201, first.text
        assert first.json()["link"] == f"/posts/{post['id']}"
        again = await lesia.post(f"{API}/complaints", json=body)
        assert again.status_code == 409 and again.json()["error"]["code"] == "already_reported"
        assert (await bohdan.post(f"{API}/complaints", json=body)).status_code == 201

        # The queue is for those who may decide.
        assert (await lesia.get(f"{API}/admin/complaints")).status_code == 403
        row = f"{API}/admin/complaints/{first.json()['id']}"
        assert (await lesia.put(row, json={"status": "rejected"})).status_code == 403
        assert await counts(lesia) == (0, 0)
        assert await counts(moderator) == (2, 0)

        queue = (await moderator.get(f"{API}/admin/complaints")).json()
        assert queue["total"] == 2
        item = queue["items"][0]
        assert item["reporter"]["alias"] == "Леся" and item["same"] == 2 and item["state"] == "visible"
        assert item["excerpt"] == "Купуйте щось негайно"
        notes = await told(moderator, "request_new")
        assert notes and notes[0]["link"] == "/admin/complaints"

        assert (await moderator.put(row, json={"status": "reviewing"})).status_code == 204
        done = await moderator.put(row, json={"status": "resolved", "answer": "Приховали"})
        assert done.status_code == 204, done.text
        assert (await moderator.put(row, json={"status": "rejected"})).status_code == 409
        assert (await moderator.get(f"{API}/admin/complaints")).json()["total"] == 0
        assert await told(moderator, "request_new") == []

        for client in (lesia, bohdan):
            [answer] = await told(client, "complaint_decided")
            assert answer["actor"] is None and answer["note"] == "Приховали"
            assert answer["link"] == "/complaint"
            [mine] = (await client.get(f"{API}/me/complaints")).json()["items"]
            assert mine["status"] == "resolved" and mine["answer"] == "Приховали"
        # Settled, so it may be raised anew.
        assert (await lesia.post(f"{API}/complaints", json=body)).status_code == 201


async def test_nobody_decides_or_reads_a_complaint_about_themselves(world: World) -> None:
    await person(world, world.client, "a@example.com", "Леся")
    async with someone(world, "mod@example.com", "Модератор") as (moderator, m):
        await world.grant(m["id"], Role.MODERATOR)
        post = await write(moderator, "Слова модератора", topic="Тема")
        sent = await world.client.post(
            f"{API}/complaints", json={"target_type": "post", "target": post["id"], "reason": "abuse"}
        )
        assert sent.status_code == 201, sent.text
        assert (await moderator.get(f"{API}/admin/complaints")).json()["total"] == 0
        assert await counts(moderator) == (0, 0)
        assert await told(moderator, "request_new") == []
        row = f"{API}/admin/complaints/{sent.json()['id']}"
        assert (await moderator.put(row, json={"status": "rejected"})).status_code == 404


async def test_complaints_about_profiles_and_in_general(world: World) -> None:
    author = await person(world, world.client, "author@example.com", "Марта")
    async with someone(world, "a@example.com", "Леся") as (lesia, _):
        about = {"target_type": "profile", "target": author["slug"], "reason": "plagiarism"}
        sent = await lesia.post(f"{API}/complaints", json=about)
        assert sent.status_code == 201, sent.text
        assert sent.json()["link"] == f"/authors/{author['slug']}"

        assert (await lesia.post(f"{API}/complaints", json=general("мало"))).status_code == 422
        assert (await lesia.post(f"{API}/complaints", json=general())).status_code == 201
        assert (await lesia.post(f"{API}/complaints", json=general())).status_code == 409
        missing = {"target_type": "work", "target": "nema", "reason": "spam"}
        assert (await lesia.post(f"{API}/complaints", json=missing)).status_code == 404
        no_target = {"target_type": "post", "reason": "spam"}
        assert (await lesia.post(f"{API}/complaints", json=no_target)).status_code == 422


async def test_visitors_cannot_send_anything(world: World) -> None:
    assert (await world.client.post(f"{API}/complaints", json=general())).status_code == 401
    idea = {"topic": "Ідея", "body": "Додайте темну обкладинку"}
    assert (await world.client.post(f"{API}/suggestions", json=idea)).status_code == 401
    for path in ("admin/complaints", "admin/suggestions", "admin/support", "me/complaints"):
        assert (await world.client.get(f"{API}/{path}")).status_code == 401


async def test_complaints_are_rate_limited(world: World) -> None:
    await person(world, world.client, "a@example.com", "Леся")
    codes = [
        (await world.client.post(f"{API}/complaints", json=general(f"Опис номер {at} тут"))).status_code
        for at in range(11)
    ]
    assert codes[:10] == [201] * 10 and codes[10] == 429


async def test_a_suggestion_is_answered_by_the_administration(world: World) -> None:
    await person(world, world.client, "a@example.com", "Леся")
    idea = {"topic": "Нічний режим", "body": "Додайте ще темніший режим", "category": "feature"}
    async with (
        someone(world, "mod@example.com", "Модератор") as (moderator, m),
        someone(world, "admin@example.com", "Адміністратор") as (admin, a),
    ):
        await world.grant(m["id"], Role.MODERATOR)
        await world.grant(a["id"], Role.ADMINISTRATOR)
        sent = await world.client.post(f"{API}/suggestions", json=idea)
        assert sent.status_code == 201, sent.text
        assert (await world.client.post(f"{API}/suggestions", json=idea)).status_code == 409
        row = f"{API}/admin/suggestions/{sent.json()['id']}"
        for client in (world.client, moderator):
            assert (await client.get(f"{API}/admin/suggestions")).status_code == 403
            assert (await client.put(row, json={"status": "done"})).status_code == 403
        assert await counts(moderator) == (0, 0)
        assert await counts(admin) == (0, 1)

        [item] = (await admin.get(f"{API}/admin/suggestions")).json()["items"]
        assert item["author"]["alias"] == "Леся" and item["created_at"]
        answered = await admin.put(row, json={"status": "accepted", "reply": "Зробимо"})
        assert answered.status_code == 204, answered.text
        assert await told(admin, "request_new") == [] and await counts(admin) == (0, 0)
        [note] = await told(world.client, "suggestion_answered")
        assert note["actor"] is None and note["note"] == "Зробимо" and "Нічний режим" in note["subject"]
        [mine] = (await world.client.get(f"{API}/me/suggestions")).json()["items"]
        assert mine["status"] == "accepted" and mine["reply"] == "Зробимо"
