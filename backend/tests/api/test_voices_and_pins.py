"""The voice of a post, posts sent into chats, and how the staff keep order there."""

from typing import Any

from httpx import AsyncClient

from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API, PNG, community, person

SOUND = b"\x1a\x45\xdf\xa3" + b"\0" * 20 + b"webm" + b"\0" * 40
WAVE = "0123456789" * 4


async def upload(client: AsyncClient, data: bytes, kind: str) -> str:
    made = await client.post(f"{API}/media", content=data, headers={"Content-Type": kind})
    assert made.status_code == 201, made.text
    return str(made.json()["id"])


async def say(client: AsyncClient, **body: Any) -> dict[str, Any]:
    made = await client.post(f"{API}/posts", json={"topic": "Зима", "body": "", **body})
    assert made.status_code == 201, made.text
    return dict(made.json())


async def test_a_post_speaks_with_a_voice(world: World) -> None:
    me = world.client
    await person(world, me, "a@example.com", "Ада")
    recording = await upload(me, SOUND, "audio/webm")
    voice = {"media_id": recording, "seconds": 65, "wave": WAVE, "caption": " Зимове "}
    post = await say(me, voice=voice)
    assert post["media"] == [] and post["voice"] == {
        "id": recording,
        "url": f"{API}/media/{recording}",
        "seconds": 65,
        "wave": WAVE,
        "caption": "Зимове",
    }
    async with world.other_client() as visitor:
        assert (await visitor.get(post["voice"]["url"])).content == SOUND

    # Changing the words or the pictures leaves the voice; the post cannot be left with nothing.
    at = f"{API}/posts/{post['id']}"
    picture = await upload(me, PNG, "image/png")
    changed = (await me.patch(at, json={"media_ids": [picture]})).json()
    assert len(changed["media"]) == 1 and changed["voice"]["id"] == recording
    assert (await me.patch(at, json={"media_ids": []})).json()["voice"]["id"] == recording
    assert (await me.patch(at, json={"voice": None})).status_code == 422
    silent = (await me.patch(at, json={"voice": None, "body": "Слова"})).json()
    assert silent["voice"] is None and silent["body"] == "Слова"


async def test_a_voice_is_ones_own_recording_and_a_picture_is_a_picture(world: World) -> None:
    me = world.client
    await person(world, me, "a@example.com", "Ада")
    recording, picture = await upload(me, SOUND, "audio/webm"), await upload(me, PNG, "image/png")

    async def refused(client: AsyncClient, **body: Any) -> bool:
        made = await client.post(f"{API}/posts", json={"topic": "Зима", "body": "Слова", **body})
        return made.status_code == 422

    assert await refused(me, voice={"media_id": picture, "seconds": 5, "wave": WAVE})
    assert await refused(me, media_ids=[recording])
    assert await refused(me, voice={"media_id": recording, "seconds": 5, "wave": "вголос"})
    async with world.other_client() as other:
        await person(world, other, "b@example.com", "Богдан")
        assert await refused(other, voice={"media_id": recording, "seconds": 5, "wave": WAVE})


async def test_an_mp3_is_known_by_its_bytes(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    await upload(world.client, b"ID3" + b"\0" * 40, "audio/mpeg")
    for data in (PNG, b"\xff\xf1" + b"\0" * 40):
        made = await world.client.post(f"{API}/media", content=data, headers={"Content-Type": "audio/mpeg"})
        assert made.status_code == 422


async def test_a_post_in_a_chat_is_a_card_for_those_who_may_read_it(world: World) -> None:
    owner = world.client
    await person(world, owner, "a@example.com", "Ада")
    group = await community(owner, privacy="private")
    inner = await owner.post(f"{API}/posts", json={"community": group["slug"], "body": "Таємне"})
    outer = await say(owner, body="Відкрите")

    async def send(post_id: str) -> dict[str, Any]:
        body = {"body": f"Глянь\nhttps://escapism.example/posts/{post_id}"}
        return dict((await owner.post(f"{API}/chat/channels/general/messages", json=body)).json())

    hidden, shown = await send(inner.json()["id"]), await send(outer["id"])
    assert hidden["post"]["text"] == "Таємне" and hidden["post"]["place"] == group["name"]
    assert shown["post"]["title"] == "Зима" and shown["post"]["author"]["alias"] == "Ада"
    async with world.other_client() as other:
        await person(world, other, "b@example.com", "Богдан")
        seen = {m["id"]: m["post"] for m in (await other.get(f"{API}/chat/messages")).json()}
        assert seen[hidden["id"]] is None
        assert seen[shown["id"]]["text"] == "Відкрите"
        await owner.delete(f"{API}/posts/{outer['id']}")
        seen = {m["id"]: m["post"] for m in (await other.get(f"{API}/chat/messages")).json()}
        assert seen[shown["id"]] is None


async def test_a_work_in_a_chat_is_a_card_while_the_public_may_read_it(world: World) -> None:
    me = world.client
    await person(world, me, "a@example.com", "Ада")
    made = await me.post(f"{API}/me/works", json={"format": "post", "title": "Сад"})
    work = made.json()

    async def send() -> Any:
        body = {"body": f"https://escapism.example/works/{work['slug']}"}
        return (await me.post(f"{API}/chat/channels/general/messages", json=body)).json()["post"]

    assert await send() is None
    published = await me.post(f"{API}/manage/works/{work['id']}/publish")
    assert published.status_code < 300, published.text
    work = {**work, "slug": published.json().get("slug", work["slug"])}
    card = await send()
    assert (card["path"], card["title"], card["author"]["alias"]) == (f"/works/{work['slug']}", "Сад", "Ада")


async def test_moderators_pin_in_the_common_chat(world: World) -> None:
    me = await person(world, world.client, "a@example.com", "Ада")
    sent = await world.client.post(f"{API}/chat/channels/reading/messages", json={"body": "Правила"})
    pin = f"{API}/chat/messages/{sent.json()['id']}/pin"
    assert sent.json()["can_pin"] is False
    assert (await world.client.put(pin)).status_code == 403
    await world.grant(me["id"], Role.MODERATOR)
    assert (await world.client.put(pin)).status_code == 204
    pinned = (await world.client.get(f"{API}/chat/pins")).json()
    assert [(m["body"], m["channel"], m["pinned"], m["moderator"]) for m in pinned] == [
        ("Правила", "reading", True, True)
    ]
    assert (await world.client.delete(pin)).status_code == 204
    assert (await world.client.get(f"{API}/chat/pins")).json() == []


async def test_the_staff_keep_order_in_the_chat_of_a_community(world: World) -> None:
    owner = world.client
    await person(world, owner, "a@example.com", "Ада")
    group = await community(owner)
    home = f"{API}/communities/{group['slug']}"
    thread = (await owner.get(f"{home}/topics")).json()[0]
    topic = f"{home}/topics/{thread['id']}"
    async with world.other_client() as guest:
        them = await person(world, guest, "b@example.com", "Богдан")
        await guest.put(f"{home}/membership")
        mine = (await guest.post(f"{topic}/messages", json={"body": "Привіт"})).json()
        assert mine["role"] == "member" and not mine["can_pin"] and not mine["can_mute"]

        # Pinned by the staff, seen by all.
        pin = f"{topic}/messages/{mine['id']}/pin"
        assert (await guest.put(pin)).status_code == 403
        assert (await owner.put(pin)).status_code == 204
        assert [m["body"] for m in (await guest.get(f"{topic}/pins")).json()] == ["Привіт"]
        assert (await owner.delete(pin)).status_code == 204
        assert (await guest.get(f"{topic}/pins")).json() == []

        # Silence holds through leaving and coming back, and covers edits as well.
        mute = f"{home}/mutes/{them['slug']}"
        assert (await guest.put(f"{home}/mutes/ada", json={"hours": 1})).status_code == 403
        assert (await owner.put(mute, json={"hours": 24})).status_code == 204
        await guest.delete(f"{home}/membership")
        await guest.put(f"{home}/membership")
        refused = await guest.post(f"{topic}/messages", json={"body": "А я ще"})
        assert (refused.status_code, refused.json()["error"]["code"]) == (403, "muted")
        edit = await guest.patch(f"{topic}/messages/{mine['id']}", json={"body": "Інше"})
        assert edit.status_code == 403
        seen = (await guest.get(f"{home}/topics")).json()[0]
        assert seen["can_write"] is False and seen["muted_until"]
        told = (await owner.get(f"{topic}/messages")).json()[0]
        assert told["muted"] and told["can_mute"]
        assert (await owner.delete(mute)).status_code == 204
        assert (await guest.post(f"{topic}/messages", json={"body": "Дякую"})).status_code == 201

        # A thread for news: all read it, the staff write.
        assert (await guest.patch(topic, json={"staff_only": True})).status_code == 403
        assert (await owner.patch(topic, json={"staff_only": True, "title": "Новини"})).status_code == 204
        refused = await guest.post(f"{topic}/messages", json={"body": "І я"})
        assert refused.json()["error"]["code"] == "staff_only"
        seen = (await guest.get(f"{home}/topics")).json()[0]
        assert (seen["title"], seen["staff_only"], seen["can_write"]) == ("Новини", True, False)
        assert (await owner.post(f"{topic}/messages", json={"body": "Новина"})).status_code == 201
