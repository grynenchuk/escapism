"""Events: drafts and publication, privacy, places and the queue, registration, and pictures."""

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import func, select, text

from app.modules.events.models import EventParticipant, ParticipantStatus
from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API, PNG, community, person


def when(days: float) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).isoformat()


COMPLETE: dict[str, Any] = {
    "summary": "Читаємо вголос",
    "description": "Вечір читання",
    "location": "Львів",
}


async def draft(client: httpx.AsyncClient, title: str = "Читання", **values: Any) -> dict[str, Any]:
    body = {"title": title, "starts_at": when(1), "ends_at": when(2), **COMPLETE, **values}
    response = await client.post(f"{API}/events", json=body)
    assert response.status_code == 201, response.text
    return dict(response.json())


async def published(client: httpx.AsyncClient, **values: Any) -> str:
    slug = str((await draft(client, **values))["slug"])
    response = await client.post(f"{API}/events/{slug}/publish")
    assert response.status_code == 200, response.text
    return slug


async def move(world: World, slug: str, starts: float, ends: float) -> None:
    """Puts an event in the past or the present, which the API rightly refuses to do by publishing."""
    async with world.database.session() as session:
        await session.execute(
            text("update app.events set starts_at = :s, ends_at = :e where slug = :slug"),
            {
                "s": datetime.fromisoformat(when(starts)),
                "e": datetime.fromisoformat(when(ends)),
                "slug": slug,
            },
        )
        await session.commit()


async def status_of(client: httpx.AsyncClient, slug: str) -> str | None:
    mine: str | None = (await client.get(f"{API}/events/{slug}")).json()["my_status"]
    return mine


async def test_a_draft_needs_only_a_title_and_stays_with_its_organizer(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    made = (await world.client.post(f"{API}/events", json={"title": "Задум", "online_url": None})).json()
    slug = made["slug"]
    assert made["status"] == "draft" and made["can_manage"] is True and made["phase"] == "upcoming"
    assert made["online_url"] is None and made["starts_at"] is None

    response = await world.client.post(f"{API}/events/{slug}/publish")
    assert response.status_code == 422
    assert set(response.json()["error"]["fields"]) == {
        "summary", "description", "starts_at", "ends_at", "location"
    }  # fmt: skip

    async with world.other_client() as reader, world.other_client() as moderator:
        await person(world, reader, "lesia@example.com", "Леся")
        mod = await person(world, moderator, "mod@example.com", "Мод")
        await world.grant(mod["id"], Role.MODERATOR)
        for client in (reader, moderator):
            assert (await client.get(f"{API}/events/{slug}")).status_code == 404
            assert (await client.patch(f"{API}/events/{slug}", json={"title": "Х"})).status_code == 404
            assert (await client.delete(f"{API}/events/{slug}")).status_code == 404
            assert (await client.put(f"{API}/events/{slug}/participation")).status_code == 404
            assert (await client.delete(f"{API}/events/{slug}/participation")).status_code == 404
            assert (await client.put(f"{API}/events/{slug}/favourite")).status_code == 404
            assert (await client.delete(f"{API}/events/{slug}/favourite")).status_code == 404
        assert (await reader.get(f"{API}/events")).json()["total"] == 0
    assert (await world.client.get(f"{API}/events")).json()["total"] == 0
    assert (await world.client.get(f"{API}/events", params={"mine": True})).json()["total"] == 1

    filled = {**COMPLETE, "starts_at": when(1), "ends_at": when(2), "format": "hybrid"}
    assert (await world.client.patch(f"{API}/events/{slug}", json=filled)).status_code == 200
    response = await world.client.post(f"{API}/events/{slug}/publish")
    assert list(response.json()["error"]["fields"]) == ["online_url"]
    await world.client.patch(f"{API}/events/{slug}", json={"online_url": "https://meet.example.com/x"})
    assert (await world.client.post(f"{API}/events/{slug}/publish")).json()["status"] == "published"
    assert (await world.client.post(f"{API}/events/{slug}/publish")).status_code == 409
    # A published event cannot lose what publishing required.
    assert (await world.client.patch(f"{API}/events/{slug}", json={"summary": ""})).status_code == 422
    assert (await world.client.patch(f"{API}/events/{slug}", json={"ends_at": None})).status_code == 422


async def test_dangerous_or_impossible_values_are_refused(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    for values in (
        {"online_url": "javascript:alert(1)"},
        {"timezone": "Mars/Base"},
        {"starts_at": "2030-01-01T10:00:00"},
        {"starts_at": when(2), "ends_at": when(1)},
        {"capacity": 0},
        {"price_minor": -1},
        {"privacy": "community"},
        {"registration_opens_at": when(2), "registration_closes_at": when(1)},
        {"status": "published"},
    ):
        response = await world.client.post(f"{API}/events", json={"title": "Х", **values})
        assert response.status_code == 422, (values, response.text)


async def test_the_list_filters_and_search(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    soon = await published(world.client, title="Вірші", type="meetup", category="поезія")
    live = await published(world.client, title="Проза", type="workshop")
    gone = await published(world.client, title="Минуле")
    await published(world.client, title="За посиланням", privacy="unlisted")
    await move(world, live, -0.1, 0.1)
    await move(world, gone, -3, -2)

    async with world.other_client() as visitor:

        async def slugs(**params: Any) -> list[str]:
            page = (await visitor.get(f"{API}/events", params=params)).json()
            return [item["slug"] for item in page["items"]]

        assert await slugs() == [live, soon, gone]  # unlisted ones are reached by their address only
        assert await slugs(phase="upcoming") == [soon]
        assert await slugs(phase="live") == [live]
        assert await slugs(phase="completed") == [gone]
        assert await slugs(type="meetup") == [soon]
        assert await slugs(category="поезія") == [soon]
        assert await slugs(q="проз") == [live]
        assert await slugs(q="%") == []


async def test_community_events_are_for_active_members(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    club = await community(world.client, privacy="private")
    base = f"{API}/communities/{club['slug']}"
    slug = await published(world.client, community_id=club["id"], privacy="community", capacity=1)

    async with world.other_client() as reader, world.other_client() as next_one:
        me = await person(world, reader, "lesia@example.com", "Леся")
        other = await person(world, next_one, "ira@example.com", "Іра")
        await reader.put(f"{base}/membership")  # still only a request
        for path in ("", "/participants"):
            assert (await reader.get(f"{API}/events/{slug}{path}")).status_code == 404
        assert (await reader.put(f"{API}/events/{slug}/participation")).status_code == 404
        assert (await reader.get(f"{API}/events")).json()["total"] == 0
        refused = await reader.post(f"{API}/events", json={"title": "Х", "community_id": club["id"]})
        assert refused.status_code == 403

        for client, who in ((reader, me), (next_one, other)):
            await client.put(f"{base}/membership")
            await world.client.patch(f"{base}/members/{who['slug']}", json={"status": "active"})
        assert (await reader.get(f"{API}/events", params={"community": club["slug"]})).json()["total"] == 1
        assert (await reader.put(f"{API}/events/{slug}/participation")).json()["my_status"] == "going"
        queued = await next_one.put(f"{API}/events/{slug}/participation")
        assert queued.json()["my_status"] == "waitlist"

        # Leaving the community takes the place away, and the queue moves at the next change.
        await reader.delete(f"{base}/membership")
        assert (await reader.get(f"{API}/events/{slug}")).status_code == 404
        await world.client.patch(f"{API}/events/{slug}", json={})
        assert await status_of(next_one, slug) == "going"
        assert (await world.client.get(f"{API}/events/{slug}/participants")).json()["total"] == 1


async def test_a_hidden_community_is_not_named_to_outsiders(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    club = await community(world.client, privacy="hidden")
    slug = await published(world.client, community_id=club["id"])
    async with world.other_client() as visitor:
        seen = (await visitor.get(f"{API}/events/{slug}")).json()
        assert seen["community"] is None and seen["community_id"] is None
        filtered = await visitor.get(f"{API}/events", params={"community": club["slug"]})
        assert filtered.json()["total"] == 0
    assert (await world.client.get(f"{API}/events/{slug}")).json()["community"]["slug"] == club["slug"]


async def test_places_are_not_exceeded_and_the_queue_keeps_its_order(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    slug = await published(world.client, capacity=2)
    clients = [world.other_client() for _ in range(6)]
    try:
        for number, client in enumerate(clients):
            await person(world, client, f"r{number}@example.com", f"Читач {number}")
        answers = await asyncio.gather(*(c.put(f"{API}/events/{slug}/participation") for c in clients))
        assert [answer.status_code for answer in answers] == [200] * 6
        mine = [await status_of(client, slug) for client in clients]
        assert sorted(filter(None, mine)) == ["going"] * 2 + ["waitlist"] * 4
        async with world.database.session() as session:
            query = select(func.count()).select_from(EventParticipant)
            going = query.where(EventParticipant.status == ParticipantStatus.GOING)
            assert await session.scalar(going) == 2

        page = (await world.client.get(f"{API}/events/{slug}/participants")).json()
        queue = [item["user"]["slug"] for item in page["items"] if item["status"] == "waitlist"]
        slugs = [(await client.get(f"{API}/me")).json()["slug"] for client in clients]
        first_waiting = clients[slugs.index(queue[0])]
        leaving = clients[mine.index("going")]
        assert (await leaving.delete(f"{API}/events/{slug}/participation")).status_code == 204
        assert await status_of(first_waiting, slug) == "going"
        event = (await world.client.get(f"{API}/events/{slug}")).json()
        assert (event["participants_count"], event["waitlist_count"]) == (2, 3)

        assert (await world.client.patch(f"{API}/events/{slug}", json={"capacity": 1})).status_code == 409
        more = (await world.client.patch(f"{API}/events/{slug}", json={"capacity": 4})).json()
        assert (more["participants_count"], more["waitlist_count"]) == (4, 1)
        unlimited = (await world.client.patch(f"{API}/events/{slug}", json={"capacity": None})).json()
        assert (unlimited["participants_count"], unlimited["waitlist_count"]) == (5, 0)
    finally:
        for client in clients:
            await client.aclose()


async def test_approval_and_invitations(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    url = "https://meet.example.com/secret"
    values = {"registration_mode": "approval", "capacity": 1, "format": "online", "online_url": url}
    slug = await published(world.client, **values)
    base = f"{API}/events/{slug}"

    async with world.other_client() as reader, world.other_client() as second:
        me = await person(world, reader, "lesia@example.com", "Леся")
        other = await person(world, second, "ira@example.com", "Іра")
        asked = (await reader.put(f"{base}/participation")).json()
        assert asked["my_status"] == "pending" and asked["online_url"] is None
        assert (await second.get(f"{base}/participants")).json()["total"] == 0  # requests are private
        assert (
            await second.patch(f"{base}/participants/{me['slug']}", json={"status": "going"})
        ).status_code == 403

        approved = await world.client.patch(f"{base}/participants/{me['slug']}", json={"status": "going"})
        assert approved.json()["status"] == "going", approved.text
        assert (await reader.get(base)).json()["online_url"] == url

        await second.put(f"{base}/participation")
        waiting = await world.client.patch(f"{base}/participants/{other['slug']}", json={"status": "going"})
        assert waiting.json()["status"] == "waitlist"
        full = await world.client.patch(f"{base}/participants/{other['slug']}", json={"status": "going"})
        assert full.status_code == 409 and full.json()["error"]["code"] == "full"

        assert (await world.client.delete(f"{base}/participants/{me['slug']}")).status_code == 204
        assert await status_of(second, slug) == "going"

        await world.client.patch(base, json={"registration_mode": "invite", "capacity": None})
        refused = await reader.put(f"{base}/participation")
        assert refused.status_code == 403 and refused.json()["error"]["code"] == "invite_only"
        invited = await world.client.post(f"{base}/invitations", json={"user_slug": me["slug"]})
        assert invited.json()["status"] == "invited", invited.text
        assert (await reader.get(f"{API}/events", params={"mine": True})).json()["total"] == 1
        forced = await world.client.patch(f"{base}/participants/{me['slug']}", json={"status": "going"})
        assert forced.status_code == 409
        assert (await reader.put(f"{base}/participation")).json()["my_status"] == "going"


async def test_the_registration_window_and_opening_up(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    slug = await published(world.client, registration_opens_at=when(0.5))
    base = f"{API}/events/{slug}"
    async with world.other_client() as reader:
        await person(world, reader, "lesia@example.com", "Леся")
        early = await reader.put(f"{base}/participation")
        assert early.status_code == 409 and early.json()["error"]["code"] == "registration_closed"
        assert (await reader.get(base)).json()["registration_open"] is False
        await world.client.patch(base, json={"registration_opens_at": None, "registration_mode": "approval"})
        assert (await reader.put(f"{base}/participation")).json()["my_status"] == "pending"
        await world.client.patch(base, json={"registration_mode": "open"})
        assert await status_of(reader, slug) == "going"


async def test_cancelling_finishing_and_archiving(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    slug = await published(world.client)
    done = await published(world.client, title="Було")
    base = f"{API}/events/{slug}"
    async with world.other_client() as reader:
        await person(world, reader, "lesia@example.com", "Леся")
        await reader.put(f"{base}/participation")
        assert (await reader.post(f"{base}/cancel")).status_code == 403
        assert (await world.client.post(f"{base}/archive")).status_code == 409
        assert (await world.client.post(f"{base}/cancel")).json()["status"] == "cancelled"
        assert (await reader.put(f"{base}/participation")).status_code == 409
        assert (await world.client.patch(base, json={"title": "Х"})).status_code == 409
        assert (await reader.get(base)).json()["status"] == "cancelled"
        assert (await world.client.post(f"{base}/archive")).json()["status"] == "archived"

        await move(world, done, -3, -2)
        finished = await reader.put(f"{API}/events/{done}/participation")
        assert finished.status_code == 409 and finished.json()["error"]["code"] == "finished"
        assert (await world.client.post(f"{API}/events/{done}/archive")).json()["status"] == "archived"
        assert (await reader.get(f"{API}/events")).json()["total"] == 0


async def test_favourites_are_personal(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    slug = await published(world.client)
    async with world.other_client() as reader:
        await person(world, reader, "lesia@example.com", "Леся", public=False)
        for _ in range(2):
            assert (await reader.put(f"{API}/events/{slug}/favourite")).status_code == 204
        saved = (await reader.get(f"{API}/events", params={"mine": "favourite"})).json()
        assert [item["is_favourite"] for item in saved["items"]] == [True]
        assert (await world.client.get(f"{API}/events/{slug}")).json()["is_favourite"] is False
        assert (await reader.delete(f"{API}/events/{slug}/favourite")).status_code == 204
        assert (await reader.get(f"{API}/events", params={"mine": "favourite"})).json()["total"] == 0


async def test_a_private_profile_is_listed_only_to_the_organizer(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    slug = await published(world.client)
    async with world.other_client() as quiet, world.other_client() as visitor:
        await person(world, quiet, "quiet@example.com", "Тиха", public=False)
        await quiet.put(f"{API}/events/{slug}/participation")
        assert (await visitor.get(f"{API}/events/{slug}/participants")).json()["total"] == 0
        assert (await quiet.get(f"{API}/events/{slug}/participants")).json()["total"] == 1
        assert (await world.client.get(f"{API}/events/{slug}/participants")).json()["total"] == 1


async def test_a_site_moderator_takes_down_but_does_not_edit(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    slug = await published(world.client)
    async with world.other_client() as moderator:
        me = await person(world, moderator, "mod@example.com", "Мод")
        assert (await moderator.delete(f"{API}/events/{slug}")).status_code == 403
        await world.grant(me["id"], Role.MODERATOR)
        assert (await moderator.patch(f"{API}/events/{slug}", json={"title": "Х"})).status_code == 403
        assert (await moderator.post(f"{API}/events/{slug}/cancel")).status_code == 200
        assert (await moderator.delete(f"{API}/events/{slug}")).status_code == 204


async def test_event_pictures(world: World) -> None:
    await person(world, world.client, "org@example.com", "Орг")
    slug = (await draft(world.client))["slug"]
    base = f"{API}/events/{slug}/images"
    jpeg, webp = b"\xff\xd8\xff" + b"0" * 16, b"RIFF0000WEBP" + b"0" * 16

    async def upload(data: bytes, content_type: str, kind: str = "gallery") -> httpx.Response:
        headers = {"Content-Type": content_type}
        return await world.client.post(base, params={"kind": kind}, content=data, headers=headers)

    for response in (
        await upload(b"not a picture", "image/png"),
        await upload(PNG, "image/jpeg"),
        await upload(b"", "image/png"),
        await upload(PNG + b"0" * 900 * 1024, "image/png"),
        await upload(b"GIF89a" + b"0" * 16, "image/gif"),
    ):
        assert response.status_code == 422 and response.json()["error"]["code"] == "bad_image"
    # Exactly at the limit is accepted.
    assert (await upload(PNG + b"0" * (900 * 1024 - len(PNG)), "image/png", "cover")).status_code == 201
    cover = (await upload(jpeg, "image/jpeg", "cover")).json()
    photo = (await upload(webp, "image/webp")).json()
    await upload(PNG, "image/png")

    event = (await world.client.get(f"{API}/events/{slug}")).json()
    assert event["cover_url"] == cover["url"]
    assert [(i["kind"], i["position"]) for i in event["images"]] == [
        ("cover", 0), ("gallery", 0), ("gallery", 1)
    ]  # fmt: skip
    picture = await world.client.get(cover["url"])
    assert picture.content == jpeg and picture.headers["content-type"] == "image/jpeg"

    async with world.other_client() as reader:
        await person(world, reader, "lesia@example.com", "Леся")
        assert (await reader.get(cover["url"])).status_code == 404  # a draft's pictures are hidden too
        await world.client.post(f"{API}/events/{slug}/publish")
        assert (await reader.get(cover["url"])).status_code == 200
        refused = await reader.post(base, content=PNG, headers={"Content-Type": "image/png"})
        assert refused.status_code == 403
        assert (await reader.delete(photo["url"])).status_code == 403

    assert (await world.client.delete(photo["url"])).status_code == 204
    assert (await world.client.get(photo["url"])).status_code == 404
    for _ in range(9):
        assert (await upload(PNG, "image/png")).status_code == 201
    full = await upload(PNG, "image/png")
    assert full.status_code == 409 and full.json()["error"]["code"] == "gallery_full"
    assert (await world.client.delete(f"{API}/events/{slug}")).status_code == 204
    async with world.database.session() as session:
        assert await session.scalar(text("select count(*) from app.event_images")) == 0
