"""Statistics, achievements, titles, awards, certificates and confirmed contest results."""

import uuid
from typing import Any

import httpx
from sqlalchemy import delete, func, select

from app.modules.achievements.models import Achievement, AuthorStats, AuthorWork, UserAchievement
from app.modules.users.models import Role
from tests.api.conftest import World, count_now
from tests.api.test_communities import API, person
from tests.api.test_contests import CONTESTS, code, contest, enter, move_to, someone, vote

POEM = "Тихий вечір пада на старі дахи і мовчить"
OTHER_POEM = "Ранкове світло торкає холодне скло мого вікна"


async def publish(client: httpx.AsyncClient, body: str, category: str = "poetry", title: str = "Вірш") -> str:
    created = await client.post(f"{API}/me/works", json={"format": "post", "title": title})
    assert created.status_code == 201, created.text
    work = created.json()["id"]
    saved = await client.patch(
        f"{API}/manage/works/{work}", json={"body": body, "category_id": await rubric(client, category)}
    )
    assert saved.status_code == 200, saved.text
    done = await client.post(f"{API}/manage/works/{work}/publish")
    assert done.status_code == 200, done.text
    return str(work)


async def rubric(client: httpx.AsyncClient, slug: str) -> str:
    rows = (await client.get(f"{API}/categories")).json()
    return str(next(row["id"] for row in rows if row["slug"] == slug))


async def writer(world: World, client: httpx.AsyncClient, email: str, alias: str) -> dict[str, Any]:
    me = await person(world, client, email, alias)
    await world.grant(me["id"], Role.AUTHOR)
    return me


async def honours(client: httpx.AsyncClient, slug: str) -> dict[str, Any]:
    response = await client.get(f"{API}/authors/{slug}/honours")
    assert response.status_code == 200, response.text
    return dict(response.json())


def earned(page: dict[str, Any]) -> set[str]:
    return {a["title"] for a in page["achievements"] if a["earned_at"]}


async def admin_of(world: World, client: httpx.AsyncClient) -> dict[str, Any]:
    me = await person(world, client, "admin@example.com", "Адмін")
    await world.grant(me["id"], Role.ADMINISTRATOR)
    return me


async def test_publishing_counts_and_earns_once(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    draft = await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Чернетка"})
    assert draft.status_code == 201
    empty = await honours(world.client, me["slug"])
    assert empty["stats"]["works"] == 0 and earned(empty) == set()

    work = await publish(world.client, POEM)
    page = await honours(world.client, me["slug"])
    assert (page["stats"]["works"], page["stats"]["poems"], page["stats"]["prose"]) == (1, 1, 0)
    assert page["stats"]["words"] == 8
    assert "Перший вірш" in earned(page)
    assert page["primary_title"]["name"] == "Перші рядки"
    ahead = next(a for a in page["achievements"] if a["title"] == "Десять творів")
    assert ahead["progress"] == [
        {"metric": "works", "label": "Опубліковані твори", "value": 1, "threshold": 10}
    ]

    # Publishing again, and the same text under another name, add nothing.
    assert (await world.client.post(f"{API}/manage/works/{work}/unpublish")).status_code == 200
    assert (await honours(world.client, me["slug"]))["stats"]["works"] == 0
    assert (await world.client.post(f"{API}/manage/works/{work}/publish")).status_code == 200
    await publish(world.client, POEM.upper() + "!!!", title="Копія")
    page = await honours(world.client, me["slug"])
    assert (page["stats"]["works"], page["stats"]["words"], page["stats"]["active_days"]) == (1, 8, 1)
    async with world.database.session() as session:
        rows = await session.scalar(
            select(func.count())
            .select_from(UserAchievement)
            .where(UserAchievement.user_id == uuid.UUID(me["id"]))
        )
    assert rows == 1


async def test_padding_short_texts_edits_and_deletion(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    await publish(world.client, "Два слова", title="Порожній")
    assert (await honours(world.client, me["slug"]))["stats"]["works"] == 0
    padded = await publish(world.client, "слово " * 5000, "prose", "Накрутка")
    page = await honours(world.client, me["slug"])
    assert (page["stats"]["words"], page["stats"]["prose"]) == (10, 1)

    edited = await world.client.patch(f"{API}/manage/works/{padded}", json={"body": OTHER_POEM})
    assert edited.status_code == 200
    assert (await honours(world.client, me["slug"]))["stats"]["words"] == 7

    assert (await world.client.delete(f"{API}/manage/works/{padded}")).status_code == 204
    page = await honours(world.client, me["slug"])
    assert page["stats"]["works"] == 0
    assert "Перша проза" in earned(page)  # what was earned stays


async def test_the_recount_repairs_the_totals(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    await publish(world.client, POEM)
    user = uuid.UUID(me["id"])
    async with world.database.session() as session:
        await session.execute(delete(AuthorWork).where(AuthorWork.user_id == user))
        await session.execute(delete(AuthorStats).where(AuthorStats.user_id == user))
        await session.commit()
    async with world.other_client() as admin:
        await admin_of(world, admin)
        done = await admin.post(f"{API}/admin/authors/{me['slug']}/recount")
        assert done.status_code == 204, done.text
        assert (await honours(admin, me["slug"]))["stats"]["works"] == 1
        everyone = await admin.post(f"{API}/admin/recount")
        assert everyone.status_code == 202 and everyone.json()["accounts"] == 2
        await world.run_jobs()
    assert (await honours(world.client, me["slug"]))["stats"]["works"] == 1


async def test_only_the_administration_manages_honours(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    nobody = str(uuid.uuid4())
    calls: list[tuple[str, str, dict[str, Any] | None]] = [
        ("GET", "admin/achievements", None),
        ("GET", "admin/metrics", None),
        ("GET", "admin/awards", None),
        ("GET", "admin/titles", None),
        ("GET", "admin/certificates", None),
        ("GET", "admin/certificate-templates", None),
        ("POST", "admin/recount", None),
        ("POST", "admin/awards", {"author_slug": me["slug"], "kind": "jury", "title": "Собі"}),
        ("POST", f"admin/awards/{nobody}/revoke", {"reason": "бо так"}),
        ("POST", f"admin/titles/{nobody}/grant", {"author_slug": me["slug"]}),
        ("POST", "admin/certificates", {"award_id": nobody}),
    ]
    for method, path, body in calls:
        response = await world.client.request(method, f"{API}/{path}", json=body)
        assert response.status_code == 403, (path, response.text)
        async with world.other_client() as visitor:
            response = await visitor.request(method, f"{API}/{path}", json=body)
            assert response.status_code == 401, (path, response.text)


async def test_an_administrator_adds_a_rule_without_code(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    await publish(world.client, POEM)
    async with world.other_client() as admin:
        await admin_of(world, admin)
        url = f"{API}/admin/achievements"
        rule = {
            "code": "two_poems", "title": "Два вірші", "category": "poetry",
            "conditions": [{"metric": "poems", "threshold": 2}],
        }  # fmt: skip
        bad = await admin.post(url, json={**rule, "conditions": [{"metric": "likes", "threshold": 1}]})
        assert code(bad) == (422, "unknown_metric")
        made = await admin.post(url, json=rule)
        assert made.status_code == 201, made.text
        assert code(await admin.post(url, json=rule)) == (409, "duplicate_code")
        await publish(world.client, OTHER_POEM)
        assert "Два вірші" in earned(await honours(world.client, me["slug"]))

        item = made.json()["id"]
        revoke = f"{API}/admin/authors/{me['slug']}/achievements/{item}/revoke"
        assert (await admin.post(revoke, json={"reason": "Накрутка"})).status_code == 204
        await admin.post(f"{API}/admin/authors/{me['slug']}/recount")
        page = await honours(world.client, me["slug"])
        assert "Два вірші" not in {a["title"] for a in page["achievements"]}  # never given again

        # Held by someone, so archived rather than deleted.
        assert (await admin.delete(f"{url}/{item}")).status_code == 204
        kept = next(a for a in (await admin.get(url)).json() if a["id"] == item)
        assert kept["archived"] is True
    # Rules outlive the people that are cleared between tests: other files count on the usual ones only.
    async with world.database.session() as session:
        rule_id = select(Achievement.id).where(Achievement.code == "two_poems").scalar_subquery()
        await session.execute(delete(UserAchievement).where(UserAchievement.achievement_id == rule_id))
        await session.execute(delete(Achievement).where(Achievement.code == "two_poems"))
        await session.commit()


async def test_locked_achievements_can_be_hidden_from_others(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    assert any(a["earned_at"] is None for a in (await honours(world.client, me["slug"]))["achievements"])
    assert (await world.client.patch(f"{API}/me/honours", json={"hide_locked": True})).status_code == 204
    async with world.other_client() as visitor:
        assert (await honours(visitor, me["slug"]))["achievements"] == []
    assert (await honours(world.client, me["slug"]))["achievements"]


async def test_titles_are_given_revoked_and_chosen(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    await publish(world.client, POEM)
    async with world.other_client() as admin:
        boss = await admin_of(world, admin)
        titles = {t["code"]: t["id"] for t in (await admin.get(f"{API}/admin/titles")).json()}
        grant = f"{API}/admin/titles/{titles['author_of_month']}/grant"
        own = await admin.patch(f"{API}/me", json={"is_public": True})
        assert own.status_code == 200
        assert code(await admin.post(grant, json={"author_slug": boss["slug"]})) == (403, "self_award")
        given = await admin.post(grant, json={"author_slug": me["slug"], "reason": "Грудень"})
        assert given.status_code == 201, given.text
        assert given.json()["expires_at"] is not None
        assert code(await admin.post(grant, json={"author_slug": me["slug"]})) == (409, "duplicate_title")

        page = await honours(world.client, me["slug"])
        assert page["primary_title"]["name"] == "Автор місяця"  # the highest
        first = next(t for t in page["titles"] if t["name"] == "Перші рядки")
        chosen = await world.client.patch(f"{API}/me/honours", json={"primary_title_id": first["id"]})
        assert chosen.status_code == 204
        assert (await honours(world.client, me["slug"]))["primary_title"]["name"] == "Перші рядки"

        revoke = f"{API}/admin/user-titles/{given.json()['id']}/revoke"
        assert (await admin.post(revoke, json={"reason": "Помилка"})).status_code == 204
        assert [t["name"] for t in (await honours(world.client, me["slug"]))["titles"]] == ["Перші рядки"]
        history = (await admin.get(f"{API}/admin/user-titles")).json()["items"]
        assert [h["revoke_reason"] for h in history if h["revoked_at"]] == ["Помилка"]


async def test_a_manual_award_and_its_certificate_live_and_end_together(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    async with world.other_client() as admin, world.other_client() as visitor:
        await admin_of(world, admin)
        body = {"author_slug": me["slug"], "kind": "debut", "title": "Найкращий дебют"}
        made = await admin.post(f"{API}/admin/awards", json=body)
        assert made.status_code == 201, made.text
        award, number = made.json()["id"], made.json()["certificate"]
        assert code(await admin.post(f"{API}/admin/awards", json=body)) == (409, "duplicate_award")

        checked = (await visitor.get(f"{API}/certificates/{number}")).json()
        assert (checked["status"], checked["recipient"], checked["title"]) == (
            "issued",
            "Ада",
            "Найкращий дебют",
        )
        document = await visitor.get(f"{API}/certificates/{number}/pdf")
        assert document.status_code == 200 and document.content.startswith(b"%PDF")
        assert (await visitor.get(f"{API}/certificates/ESC-2026-000000000000")).status_code == 404

        again = await admin.post(f"{API}/admin/certificates/{number}/reissue")
        assert again.status_code == 201, again.text
        newer = again.json()["number"]
        old = (await visitor.get(f"{API}/certificates/{number}")).json()
        assert (old["status"], old["replaced_by"]) == ("superseded", newer)
        assert code(await visitor.get(f"{API}/certificates/{number}/pdf")) == (409, "not_valid")

        revoke = f"{API}/admin/awards/{award}/revoke"
        assert (await admin.post(revoke, json={"reason": "Помилка"})).status_code == 204
        assert (await visitor.get(f"{API}/certificates/{newer}")).json()["status"] == "revoked"
        assert (await visitor.get(f"{API}/authors/{me['slug']}/awards")).json() == []
        assert (await visitor.get(f"{API}/awards/{award}")).status_code == 404
        history = (await admin.get(f"{API}/admin/awards")).json()["items"]
        assert [(h["award"]["status"], h["revoke_reason"]) for h in history] == [("revoked", "Помилка")]


async def test_every_valid_certificate_is_on_the_page(world: World) -> None:
    """One given for an achievement has no award behind it, and is shown all the same."""
    me = await writer(world, world.client, "a@example.com", "Ада")
    await publish(world.client, POEM)
    await count_now(world)
    page = f"{API}/authors/{me['slug']}/honours"
    async with world.other_client() as admin, world.other_client() as visitor:
        await admin_of(world, admin)
        earned = next(a for a in (await visitor.get(page)).json()["achievements"] if a["earned_at"])
        body = {"author_slug": me["slug"], "achievement_id": earned["id"]}
        made = await admin.post(f"{API}/admin/certificates", json=body)
        assert made.status_code == 201, made.text
        award = {"author_slug": me["slug"], "kind": "debut", "title": "Дебют"}
        given = (await admin.post(f"{API}/admin/awards", json=award)).json()["certificate"]

        number = made.json()["number"]
        for client, url in ((visitor, page), (world.client, f"{API}/me/honours")):
            shown = (await client.get(url)).json()["certificates"]
            assert {c["number"]: c["title"] for c in shown} == {number: earned["title"], given: "Дебют"}

        revoked = await admin.post(f"{API}/admin/certificates/{number}/revoke", json={"reason": "Помилка"})
        assert revoked.status_code == 204, revoked.text
        assert [c["number"] for c in (await visitor.get(page)).json()["certificates"]] == [given]


async def test_confirmed_results_can_be_corrected_with_their_history(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client)
    base = f"{CONTESTS}/{slug}"
    async with (
        someone(world, "a@example.com", "Ада") as ada,
        someone(world, "b@example.com", "Боян") as boyan,
        someone(world, "c@example.com", "Віра") as vira,
        someone(world, "r@example.com", "Роман") as reader,
    ):
        a, b, c = await enter(ada, slug, "А"), await enter(boyan, slug, "Б"), await enter(vira, slug, "В")
        await move_to(world, slug, "voting")
        assert (await vote(reader, slug, a, b, c)).status_code == 200
        first = {"decisions": [{"entry_id": a, "kind": "place", "place": 1, "nomination": "Поезія"}]}
        assert code(await world.client.post(f"{base}/confirm", json=first)) == (409, "not_finished")
        await move_to(world, slug, "finished")
        assert (await ada.post(f"{base}/confirm", json=first)).status_code == 403
        done = await world.client.post(f"{base}/confirm", json={**first, "participants": True})
        assert done.status_code == 204, done.text
        ada_slug = (await ada.get(f"{API}/me")).json()["slug"]
        boyan_slug = (await boyan.get(f"{API}/me")).json()["slug"]
        page = await honours(ada, ada_slug)
        assert (page["stats"]["wins"], page["stats"]["contests"]) == (1, 1)
        assert {"Перший конкурс"} <= earned(page)
        assert "Лауреат" in {t["name"] for t in page["titles"]}
        assert page["top_award"]["title"] == "1 місце · «Поезія»"
        assert [x["kind"] for x in (await boyan.get(f"{API}/authors/{boyan_slug}/awards")).json()] == [
            "participant"
        ]

        second = {"decisions": [{"entry_id": b, "kind": "place", "place": 1}], "participants": True}
        assert code(await world.client.post(f"{base}/confirm", json=second)) == (422, "reason_required")
        fixed = await world.client.post(f"{base}/confirm", json={**second, "reason": "Помилка в заявці"})
        assert fixed.status_code == 204, fixed.text
        assert [x["kind"] for x in (await ada.get(f"{API}/authors/{ada_slug}/awards")).json()] == [
            "participant"
        ]
        assert [x["place"] for x in (await boyan.get(f"{API}/authors/{boyan_slug}/awards")).json()] == [1]
        assert (await honours(ada, ada_slug))["stats"]["wins"] == 0
        history = (await world.client.get(f"{base}/decisions")).json()["history"]
        assert [(h["revision"], h["reason"]) for h in history] == [(2, "Помилка в заявці"), (1, "")]


async def test_a_curator_cannot_reward_their_own_entry(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client)
    own = await enter(world.client, slug, "Мій")
    await move_to(world, slug, "finished")
    body = {"decisions": [{"entry_id": own, "kind": "place", "place": 1}]}
    assert code(await world.client.post(f"{CONTESTS}/{slug}/confirm", json=body)) == (403, "self_award")


async def test_ones_own_honours_explain_and_show_the_way_ahead(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    await publish(world.client, POEM)
    page = (await world.client.get(f"{API}/me/honours")).json()
    assert all(item["meaning"] for item in page["achievements"])
    epic = next(a for a in page["achievements"] if a["title"] == "Дві стихії")
    assert (epic["rarity"], [step["value"] for step in epic["progress"]]) == ("epic", [1, 0])
    assert page["next_rank"]["name"] == "Автор-початківець"
    async with world.other_client() as visitor:
        assert (await visitor.get(f"{API}/me/honours")).status_code == 401


async def test_the_news_of_an_achievement_leads_to_it(world: World) -> None:
    me = await writer(world, world.client, "a@example.com", "Ада")
    await publish(world.client, POEM)
    page = await honours(world.client, me["slug"])
    mine = {f"/achievements?item={a['id']}" for a in page["achievements"] if a["earned_at"]}
    notes = (await world.client.get(f"{API}/notifications")).json()
    # Titles are honours too; only achievements have a card of their own to lead to.
    links = {note["link"] for note in notes if note["subject"].startswith("досягнення")}
    assert links and links <= mine
