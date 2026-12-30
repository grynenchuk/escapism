"""Posts in communities and events: nothing private comes out, who may write, pin and remove, drafts,
scheduled posts, pictures and reactions."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import func, select, text

from app.modules.social.models import Post
from tests.api.conftest import World, count_now
from tests.api.test_author_page import seed_author
from tests.api.test_communities import API, PNG, community, person
from tests.api.test_events import published

SECRET = "ТАЄМНО: зустрічаємось на даху"


@asynccontextmanager
async def someone(
    world: World, address: str, alias: str
) -> AsyncIterator[tuple[httpx.AsyncClient, dict[str, Any]]]:
    async with world.other_client() as client:
        yield client, await person(world, client, address, alias)


async def write(client: httpx.AsyncClient, body: str = "Привіт", **values: Any) -> dict[str, Any]:
    response = await client.post(f"{API}/posts", json={"body": body, **values})
    assert response.status_code == 201, response.text
    return dict(response.json())


async def upload(client: httpx.AsyncClient) -> str:
    response = await client.post(f"{API}/media", content=PNG, headers={"Content-Type": "image/png"})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def bodies(client: httpx.AsyncClient, url: str, **params: Any) -> list[str]:
    response = await client.get(f"{API}{url}", params=params)
    assert response.status_code == 200, response.text
    return [item["body"] for item in response.json()["items"]]


def code(response: httpx.Response) -> tuple[int, str]:
    return response.status_code, response.json()["error"]["code"]


async def assert_nothing_leaks(
    client: httpx.AsyncClient, *, author: str, work: str, post: str, media: str, signed_in: bool
) -> None:
    """Every way there is to come across a post or its picture."""
    lists = [
        "/discussions",
        f"/works/{work}/discussion",
        f"/works/{work}/discussion?sort=new",
        f"/authors/{author}/posts",
        f"/authors/{author}/posts?replies=true",
    ]
    if signed_in:
        lists += ["/feed", "/feed?scope=following", "/notifications", "/me/posts?status=published"]
    for url in lists:
        response = await client.get(f"{API}{url}")
        assert response.status_code == 200, f"{url}: {response.text}"
        assert "ТАЄМНО" not in response.text, url
    for url in (f"/posts/{post}", f"/media/{media}", f"/media/{media}/thumb"):
        assert (await client.get(f"{API}{url}")).status_code == 404, url
    if not signed_in:
        return
    refused = [
        await client.put(f"{API}/posts/{post}/like"),
        await client.put(f"{API}/posts/{post}/reaction", json={"kind": "love"}),
        await client.put(f"{API}/posts/{post}/pin"),
        await client.post(f"{API}/posts", json={"body": "Я тут", "parent_id": post}),
        await client.patch(f"{API}/posts/{post}", json={"body": "Моє"}),
        await client.delete(f"{API}/posts/{post}"),
    ]
    assert [response.status_code for response in refused] == [404] * len(refused)


async def test_a_private_communitys_posts_stay_inside_it(world: World) -> None:
    author, _ = await seed_author(world)
    work = (await world.client.get(f"{API}/authors/{author}")).json()["works"]["items"][0]["slug"]
    made = await community(world.client, privacy="private")
    slug = made["slug"]
    async with (
        someone(world, "m@example.com", "Учасник") as (member, me),
        someone(world, "o@example.com", "Чужий") as (outsider, _),
        world.other_client() as visitor,
    ):
        for reader in (member, outsider):
            assert (await reader.put(f"{API}/follows/{author}")).status_code < 300
        await member.put(f"{API}/communities/{slug}/membership")
        accepted = await world.client.patch(
            f"{API}/communities/{slug}/members/{me['slug']}", json={"status": "active"}
        )
        assert accepted.status_code == 200

        picture = await upload(world.client)
        post = await write(
            world.client, SECRET, community=slug, media_ids=[picture], work_slug=work, topic="Дахи"
        )
        reply = await write(world.client, f"{SECRET}, відповідь", parent_id=post["id"])
        assert reply["community"]["slug"] == slug
        mine = await write(member, "Буду", parent_id=post["id"])
        answered = await write(world.client, f"{SECRET}, тобі", parent_id=mine["id"])

        assert await bodies(member, f"/communities/{slug}/posts") == [SECRET]
        assert (await member.get(f"{API}/posts/{post['id']}")).status_code == 200
        assert (await member.get(f"{API}/media/{picture}")).status_code == 200
        assert SECRET in (await member.get(f"{API}/notifications")).text
        await count_now(world)
        # Accepted, answered, and achievements: the first post in a community and what came with it.
        assert (await member.get(f"{API}/me/counts")).json()["notifications"] == 5

        for reader, signed_in in ((outsider, True), (visitor, False)):
            assert (await reader.get(f"{API}/communities/{slug}/posts")).status_code == 404
            await assert_nothing_leaks(
                reader, author=author, work=work, post=post["id"], media=picture, signed_in=signed_in
            )
        assert (await visitor.get(f"{API}/authors/{author}")).json()["post_count"] == 0

        # Leaving closes it all again, the notification about one's own reply included.
        assert (await member.delete(f"{API}/communities/{slug}/membership")).status_code == 204
        await assert_nothing_leaks(
            member, author=author, work=work, post=post["id"], media=picture, signed_in=True
        )
        assert (await member.get(f"{API}/posts/{answered['id']}")).status_code == 404
        # "You were accepted" and the achievements are left; the answer is gone with the community.
        assert (await member.get(f"{API}/me/counts")).json()["notifications"] == 4
        # What one wrote oneself stays one's own.
        own = (await member.get(f"{API}/posts/{mine['id']}")).json()
        assert own["ancestors"] == [] and own["post"]["mine"] is True

        # Deleting the community must not let its posts out.
        assert (await world.client.delete(f"{API}/communities/{slug}")).status_code == 204
        assert (await visitor.get(f"{API}/posts/{post['id']}")).status_code == 404
        async with world.database.session() as session:
            assert await session.scalar(select(func.count()).select_from(Post)) == 0


async def test_a_closed_events_posts_and_drafts_stay_hidden(world: World) -> None:
    author, _ = await seed_author(world)
    work = (await world.client.get(f"{API}/authors/{author}")).json()["works"]["items"][0]["slug"]
    group = await community(world.client, privacy="private")
    slug = await published(world.client, privacy="community", community_id=group["id"])
    async with someone(world, "o@example.com", "Чужий") as (outsider, _), world.other_client() as visitor:
        await outsider.put(f"{API}/follows/{author}")
        picture = await upload(world.client)
        post = await write(world.client, SECRET, event=slug, media_ids=[picture])
        assert post["event"]["slug"] == slug and post["community"] is None
        assert await bodies(world.client, f"/events/{slug}/posts") == [SECRET]
        for reader, signed_in in ((outsider, True), (visitor, False)):
            assert (await reader.get(f"{API}/events/{slug}/posts")).status_code == 404
            await assert_nothing_leaks(
                reader, author=author, work=work, post=post["id"], media=picture, signed_in=signed_in
            )

        # The same paths for a draft and for a post that waits for its time, in the common feed.
        tomorrow = (datetime.now(UTC) + timedelta(days=1)).isoformat()
        picture = await upload(world.client)
        for values in ({"status": "draft"}, {"status": "scheduled", "publish_at": tomorrow}):
            waiting = await write(world.client, SECRET, topic="Дахи", media_ids=[picture], **values)
            for reader, signed_in in ((outsider, True), (visitor, False)):
                await assert_nothing_leaks(
                    reader, author=author, work=work, post=waiting["id"], media=picture, signed_in=signed_in
                )
        assert await bodies(world.client, "/feed") == []


async def test_an_unlisted_events_posts_are_not_named_on_the_authors_page(world: World) -> None:
    me = await person(world, world.client, "a@example.com", "Ада")
    slug = await published(world.client, privacy="unlisted")
    await write(world.client, "Тільки за посиланням", event=slug)
    async with world.other_client() as visitor:
        assert await bodies(visitor, f"/events/{slug}/posts") == ["Тільки за посиланням"]
        assert await bodies(visitor, f"/authors/{me['slug']}/posts") == []
    assert await bodies(world.client, f"/authors/{me['slug']}/posts") == ["Тільки за посиланням"]


async def test_who_may_write_announce_pin_and_remove_in_a_community(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = (await community(world.client))["slug"]
    base = f"{API}/communities/{slug}"
    async with (
        someone(world, "d@example.com", "Модератор") as (moderator, mod),
        someone(world, "m@example.com", "Учасник") as (member, _),
        someone(world, "o@example.com", "Чужий") as (outsider, _),
    ):
        for client in (moderator, member):
            await client.put(f"{base}/membership")
        promoted = await world.client.patch(f"{base}/members/{mod['slug']}", json={"role": "moderator"})
        assert promoted.status_code == 200

        stranger = await outsider.post(f"{API}/posts", json={"body": "Х", "community": slug})
        assert code(stranger) == (403, "not_member")
        nothing = await member.post(f"{API}/posts", json={"body": "  ", "community": slug})
        assert code(nothing) == (422, "empty")
        loud = {"body": "Увага", "community": slug, "kind": "announcement"}
        assert code(await member.post(f"{API}/posts", json=loud)) == (403, "not_staff")

        first = await write(member, "Перший", community=slug)
        long = await write(member, "а" * 3000, community=slug, title="Довгий")
        owners = await write(world.client, "Від господині", community=slug)
        news = await write(moderator, "Увага", community=slug, kind="announcement")

        assert (await member.put(f"{API}/posts/{first['id']}/pin")).status_code == 403
        assert (await moderator.put(f"{API}/posts/{first['id']}/pin")).status_code == 204
        page = (await outsider.get(f"{base}/posts", params={"limit": 2})).json()
        assert [item["body"][:5] for item in page["items"]] == ["Перши", "Увага", "Від г"]
        assert page["items"][0]["pinned"] is True and page["items"][0]["can_delete"] is False
        rest = (await outsider.get(f"{base}/posts", params={"limit": 2, "before": page["next"]})).json()
        assert [item["id"] for item in rest["items"]] == [long["id"]] and rest["next"] is None
        only = await bodies(outsider, f"/communities/{slug}/posts", kind="announcement")
        assert only == ["Увага"]

        # Nobody removes the words of their equal or better; the writer and those above do.
        assert (await moderator.delete(f"{API}/posts/{owners['id']}")).status_code == 403
        assert (await member.delete(f"{API}/posts/{news['id']}")).status_code == 403
        seen = (await moderator.get(f"{API}/posts/{first['id']}")).json()["post"]
        assert seen["can_delete"] is True and seen["can_pin"] is True
        assert (await moderator.delete(f"{API}/posts/{first['id']}")).status_code == 204
        assert (await world.client.delete(f"{API}/posts/{news['id']}")).status_code == 204
        assert (await member.delete(f"{API}/posts/{long['id']}")).status_code == 204

        # The common feed stays short, and still needs a subject.
        too_long = await member.post(f"{API}/posts", json={"body": "а" * 1001, "topic": "Т"})
        assert code(too_long) == (422, "too_long")
        loose = await member.post(f"{API}/posts", json={"body": "Просто думка"})
        assert code(loose) == (422, "no_subject")


async def test_under_an_event_those_who_take_part_write(world: World) -> None:
    await person(world, world.client, "owner@example.com", "Марта")
    slug = await published(world.client)
    async with someone(world, "m@example.com", "Учасник") as (member, _):
        refused = await member.post(f"{API}/posts", json={"body": "Я", "event": slug})
        assert code(refused) == (403, "not_member")
        await member.put(f"{API}/events/{slug}/participation")
        post = await write(member, "Прийду", event=slug)
        announce = {"body": "Увага", "event": slug, "kind": "announcement"}
        assert code(await member.post(f"{API}/posts", json=announce)) == (403, "not_staff")
        theirs = await world.client.post(f"{API}/posts", json=announce)
        assert theirs.status_code == 201
        me = (await member.get(f"{API}/me")).json()
        role = {"user_slug": me["slug"], "role": "moderator"}
        await world.client.post(f"{API}/events/{slug}/team", json=role)
        await member.put(f"{API}/events/{slug}/team/me", json={"role": "moderator", "accept": True})
        assert (await member.delete(f"{API}/posts/{theirs.json()['id']}")).status_code == 403
        assert (await world.client.delete(f"{API}/posts/{post['id']}")).status_code == 204

        off = await world.client.patch(f"{API}/events/{slug}", json={"features": []})
        assert off.status_code == 200
        closed = await member.post(f"{API}/posts", json={"body": "Ще", "event": slug})
        assert code(closed) == (409, "discussion_off")


async def test_drafts_scheduling_editing_and_what_is_indexed(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    async with someone(world, "b@example.com", "Боян") as (reader, boyan):
        draft = await write(world.client, "Чернетка", topic="Осінь", status="draft")
        assert draft["status"] == "draft" and draft["published_at"] is None
        assert await bodies(world.client, "/me/posts") == ["Чернетка"]
        assert await bodies(reader, "/me/posts") == []
        url = f"{API}/posts/{draft['id']}"
        assert (await world.client.put(f"{url}/like")).status_code == 404  # not out yet
        assert (await reader.patch(url, json={"body": "Х"})).status_code == 404

        past = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
        late = await world.client.patch(url, json={"status": "scheduled", "publish_at": past})
        assert code(late) == (422, "bad_time")
        soon = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
        waiting = await world.client.patch(url, json={"status": "scheduled", "publish_at": soon})
        assert waiting.json()["status"] == "scheduled"
        assert await bodies(world.client, "/me/posts", status="scheduled") == ["Чернетка"]
        assert await bodies(reader, "/feed") == []

        # Its time comes without anyone doing anything.
        async with world.database.session() as session:
            await session.execute(text("update app.posts set published_at = now() - interval '1 minute'"))
            await session.commit()
        assert await bodies(reader, "/feed") == ["Чернетка"]
        assert (await reader.get(url)).json()["post"]["status"] == "published"
        back = await world.client.patch(url, json={"status": "draft"})
        assert code(back) == (409, "published")

        picture = await upload(world.client)
        theirs = await upload(reader)
        stolen = await world.client.patch(url, json={"media_ids": [theirs]})
        assert code(stolen) == (422, "bad_media")
        body = f"#Осінь і #осінь, @{boyan['slug']} @nobody-here"
        edited = (await world.client.patch(url, json={"body": body, "media_ids": [picture]})).json()
        assert edited["edited_at"] is not None and edited["tags"] == ["осінь"]
        assert [m["slug"] for m in edited["mentions"]] == [boyan["slug"]]
        assert [m["id"] for m in edited["media"]] == [picture]
        assert (await reader.get(f"{API}/media/{picture}")).status_code == 200
        used = await world.client.delete(f"{API}/media/{picture}")
        assert code(used) == (409, "in_use")
        link = await world.client.patch(url, json={"link_url": "javascript:alert(1)"})
        assert link.status_code == 422


async def test_one_reaction_each(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    post = await write(world.client, topic="Осінь")
    url = f"{API}/posts/{post['id']}"
    async with someone(world, "b@example.com", "Боян") as (reader, _):

        async def seen() -> tuple[int, dict[str, int], str | None, bool]:
            row = (await reader.get(url)).json()["post"]
            return row["like_count"], row["reactions"], row["my_reaction"], row["liked"]

        assert (await reader.put(f"{url}/reaction", json={"kind": "love"})).status_code == 204
        assert await seen() == (1, {"love": 1}, "love", True)
        assert (await reader.put(f"{url}/like")).status_code == 204  # the old button keeps the reaction
        assert (await seen())[2] == "love"
        assert (await reader.put(f"{url}/reaction", json={"kind": "wow"})).status_code == 204
        assert await seen() == (1, {"wow": 1}, "wow", True)
        assert (await world.client.get(f"{API}/me/counts")).json()["notifications"] == 1
        assert (await reader.delete(f"{url}/reaction")).status_code == 204
        assert await seen() == (0, {}, None, False)
        assert (await world.client.get(f"{API}/me/counts")).json()["notifications"] == 0


async def test_addresses_behind_words_take_no_room_and_tags_gather_posts(world: World) -> None:
    await seed_author(world)
    address = "https://t.me/" + "a" * 900
    body = "а" * 900 + f" [Конкурс]({address}) #OWL_Drafts2"
    made = await write(world.client, body, topic="Т")
    assert made["body"] == body and made["tags"] == ["owl_drafts2"]
    # A tag inside an address is no tag, and the words themselves still count.
    hidden = await write(world.client, "[тут](https://a.test/#чуже)", topic="Т")
    assert hidden["tags"] == []
    too_long = await world.client.post(
        f"{API}/posts", json={"body": f"[{'а' * 1001}](https://a.test)", "topic": "Т"}
    )
    assert code(too_long) == (422, "too_long")

    assert await bodies(world.client, "/discussions", tag="OWL_drafts2") == [body]
    assert await bodies(world.client, "/discussions", tag="чуже") == []


async def test_a_tag_shows_nothing_private(world: World) -> None:
    await seed_author(world)
    made = await community(world.client, privacy="private")
    await write(world.client, f"{SECRET} #дах", community=made["slug"])
    assert await bodies(world.client, "/discussions", tag="дах") == [f"{SECRET} #дах"]
    async with someone(world, "o@example.com", "Чужий") as (outsider, _):
        assert await bodies(outsider, "/discussions", tag="дах") == []


async def test_a_person_named_behind_words_is_still_mentioned(world: World) -> None:
    await seed_author(world)
    async with someone(world, "m@example.com", "Марія") as (_, her):
        made = await write(world.client, f"Перемогла [наша Марія](@{her['slug']})!", topic="Т")
        assert [one["slug"] for one in made["mentions"]] == [her["slug"]]
