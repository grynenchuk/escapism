"""Posts, replies and likes, the notifications they cause, and private conversations."""

import httpx
from sqlalchemy import select

from app.core.sounds import MAX_SOUND
from app.modules.social.models import Message
from tests.api.conftest import World
from tests.api.test_communities import PNG
from tests.api.test_follows import publish_profile

API = "/api/v1"


async def test_a_post_reply_and_like_reach_the_author_as_notifications(world: World) -> None:
    author = await publish_profile(world, "Марта Вітер", "marta@example.com")
    post = (
        await world.client.post(f"{API}/posts", json={"body": "Перший рядок", "topic": "Поезія взимку"})
    ).json()
    assert post["mine"] is True and post["like_count"] == 0

    async with world.other_client() as reader:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        await reader.patch(f"{API}/me", json={"is_public": True})
        await reader.put(f"{API}/follows/{author}")

        feed = (await reader.get(f"{API}/feed", params={"scope": "following"})).json()
        assert [item["id"] for item in feed["items"]] == [post["id"]]

        assert (await reader.put(f"{API}/posts/{post['id']}/like")).status_code == 204
        assert (await reader.put(f"{API}/posts/{post['id']}/like")).status_code == 204  # idempotent
        reply = (await reader.post(f"{API}/posts", json={"body": "Чудово", "parent_id": post["id"]})).json()
        assert reply["reply_to"]["slug"] == author

        thread = (await reader.get(f"{API}/posts/{post['id']}")).json()
        assert thread["post"]["like_count"] == 1 and thread["post"]["liked"] is True
        assert thread["post"]["reply_count"] == 1
        assert [item["id"] for item in thread["replies"]] == [reply["id"]]

    notes = (await world.client.get(f"{API}/notifications")).json()
    # The first reader and the first reply also bring achievements.
    kinds = [note["kind"] for note in notes]
    assert sorted(kind for kind in kinds if kind != "honour_granted") == ["follow", "like", "reply"]
    assert (await world.client.get(f"{API}/me/counts")).json()["notifications"] == len(notes)
    assert (await world.client.post(f"{API}/notifications/read", json={})).status_code == 204
    assert (await world.client.get(f"{API}/me/counts")).json()["notifications"] == 0

    page = (await world.client.get(f"{API}/authors/{author}")).json()
    assert page["post_count"] == 1 and page["mine"] is True


async def test_only_the_author_deletes_a_post(world: World) -> None:
    await publish_profile(world, "Марта Вітер", "marta@example.com")
    post = (await world.client.post(f"{API}/posts", json={"body": "Текст", "topic": "Верлібр"})).json()
    async with world.other_client() as reader:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        assert (await reader.delete(f"{API}/posts/{post['id']}")).status_code == 403
    assert (await world.client.delete(f"{API}/posts/{post['id']}")).status_code == 204
    assert (await world.client.get(f"{API}/posts/{post['id']}")).status_code == 404


async def test_a_conversation_is_private_and_counts_unread(world: World) -> None:
    author = await publish_profile(world, "Марта Вітер", "marta@example.com")
    async with world.other_client() as reader:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        chat = (await reader.post(f"{API}/conversations", json={"slug": author})).json()
        again = (await reader.post(f"{API}/conversations", json={"slug": author})).json()
        assert chat["id"] == again["id"]
        sent = await reader.post(f"{API}/conversations/{chat['id']}/messages", json={"body": "Привіт!"})
        assert sent.status_code == 201

    assert (await world.client.get(f"{API}/me/counts")).json()["messages"] == 1
    listed = (await world.client.get(f"{API}/conversations")).json()
    assert listed[0]["last_message"] == "Привіт!" and listed[0]["unread"] == 1
    messages = (await world.client.get(f"{API}/conversations/{chat['id']}/messages")).json()
    assert [m["mine"] for m in messages] == [False]
    await world.client.post(f"{API}/conversations/{chat['id']}/read")
    assert (await world.client.get(f"{API}/me/counts")).json()["messages"] == 0

    async with world.other_client() as stranger:
        await world.register("ivan@example.com", alias="Іван", client=stranger)
        response = await stranger.get(f"{API}/conversations/{chat['id']}/messages")
        assert response.status_code == 404


async def test_a_deleted_conversation_goes_only_from_the_one_who_deleted_it(world: World) -> None:
    author = await publish_profile(world, "Марта Вітер", "marta@example.com")
    async with world.other_client() as reader, world.other_client() as stranger:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        await world.register("ivan@example.com", alias="Іван", client=stranger)
        chat = (await reader.post(f"{API}/conversations", json={"slug": author})).json()
        base = f"{API}/conversations/{chat['id']}"
        old = (await reader.post(f"{base}/messages", json={"body": "Старе"})).json()

        async def seen(client: httpx.AsyncClient) -> list[str]:
            return [m["body"] for m in (await client.get(f"{base}/messages")).json()]

        assert (await stranger.delete(base)).status_code == 404
        assert (await world.client.delete(base)).status_code == 204
        assert (await world.client.get(f"{API}/conversations")).json() == []
        assert (await world.client.get(f"{API}/me/counts")).json()["messages"] == 0
        assert await seen(world.client) == []
        # What is deleted cannot be reached by its address either.
        reaction = await world.client.put(f"{base}/messages/{old['id']}/reaction", json={"kind": "like"})
        assert reaction.status_code == 404
        # The other person keeps it and does not learn that it was "read".
        assert await seen(reader) == ["Старе"]
        assert (await reader.get(f"{base}/messages")).json()[0]["read"] is False

        # A new message brings the conversation back without the old ones, not even as a quote.
        await reader.post(f"{base}/messages", json={"body": "Нове", "reply_to": old["id"]})
        [listed] = (await world.client.get(f"{API}/conversations")).json()
        assert (listed["last_message"], listed["unread"]) == ("Нове", 1)
        [fresh] = (await world.client.get(f"{base}/messages")).json()
        assert (fresh["body"], fresh["reply_to"]) == ("Нове", None)

        # What both have deleted is gone for good.
        assert (await reader.delete(base)).status_code == 204
        async with world.database.session() as session:
            left = list(await session.scalars(select(Message.body)))
        assert left == ["Нове"]
        assert await seen(world.client) == ["Нове"] and await seen(reader) == []


async def test_a_discussion_needs_a_work_or_a_topic(world: World) -> None:
    await publish_profile(world, "Марта Вітер", "marta@example.com")
    response = await world.client.post(f"{API}/posts", json={"body": "Просто думка"})
    assert response.status_code == 422
    topic = await world.client.post(f"{API}/posts", json={"body": "Що таке верлібр?", "topic": "Верлібр"})
    assert topic.status_code == 201
    listed = (await world.client.get(f"{API}/discussions")).json()
    assert [item["topic"] for item in listed["items"]] == ["Верлібр"]


async def test_messages_are_answered_reacted_to_and_deleted(world: World) -> None:
    author = await publish_profile(world, "Марта", "marta@example.com")
    async with world.other_client() as reader:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        chat = (await reader.post(f"{API}/conversations", json={"slug": author})).json()
        base = f"{API}/conversations/{chat['id']}/messages"
        first = (await reader.post(base, json={"body": "Привіт!"})).json()
        assert first["read"] is False

        answer = await world.client.post(base, json={"body": "Вітаю!", "reply_to": first["id"]})
        quoted = {"id": first["id"], "body": "Привіт!", "mine": False, "author": ""}
        assert answer.json()["reply_to"] == quoted
        await world.client.post(f"{API}/conversations/{chat['id']}/read")
        assert (await reader.get(base)).json()[0]["read"] is True

        url = f"{base}/{first['id']}"
        await world.client.put(f"{url}/reaction", json={"kind": "like"})
        changed = await world.client.put(f"{url}/reaction", json={"kind": "fire"})
        assert changed.json()["reactions"] == [{"kind": "fire", "count": 1, "mine": True}]
        cleared = await world.client.put(f"{url}/reaction", json={"kind": None})
        assert cleared.json()["reactions"] == []

        assert (await world.client.delete(url)).status_code == 403
        edited = await reader.patch(url, json={"body": "Привіт ще раз!"})
        assert edited.json()["edited"] is True
        assert (await reader.delete(url)).status_code == 204
        left = (await reader.get(base)).json()
        assert [(m["body"], m["reply_to"]) for m in left] == [("Вітаю!", None)]

        async with world.other_client() as stranger:
            await world.register("ivan@example.com", alias="Іван", client=stranger)
            reaction = await stranger.put(f"{base}/{left[0]['id']}/reaction", json={"kind": "like"})
            assert reaction.status_code == 404
            assert (await stranger.delete(f"{base}/{left[0]['id']}")).status_code == 404


async def test_a_community_chat_has_threads_for_members(world: World) -> None:
    await publish_profile(world, "Марта", "marta@example.com")
    created = await world.client.post(
        f"{API}/communities", json={"name": "Поети", "summary": "Вірші", "privacy": "public"}
    )
    assert created.status_code == 201, created.text
    topics = f"{API}/communities/{created.json()['slug']}/topics"
    assert [t["title"] for t in (await world.client.get(topics)).json()] == ["Загальна"]
    drafts = (await world.client.post(topics, json={"title": "Чернетки"})).json()

    async with world.other_client() as reader:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        assert (await reader.get(topics)).status_code == 403
        await reader.patch(f"{API}/me", json={"is_public": True})
        await reader.put(f"{API}/communities/{created.json()['slug']}/membership")
        assert (await reader.post(topics, json={"title": "Моя"})).status_code == 403

        base = f"{topics}/{drafts['id']}/messages"
        first = (await reader.post(base, json={"body": "Добридень"})).json()
        answer = await world.client.post(base, json={"body": "Вітаємо", "reply_to": first["id"]})
        assert answer.json()["reply_to"]["author"] == "Леся"
        liked = await world.client.put(f"{base}/{first['id']}/reaction", json={"kind": "like"})
        assert liked.json()["reactions"] == [{"kind": "like", "count": 1, "mine": True}]

        assert (await reader.delete(f"{base}/{answer.json()['id']}")).status_code == 403
        assert (await world.client.delete(f"{base}/{first['id']}")).status_code == 204
        assert [m["body"] for m in (await reader.get(base)).json()] == ["Вітаємо"]
        assert (await reader.delete(f"{topics}/{drafts['id']}")).status_code == 403
    assert (await world.client.delete(f"{topics}/{drafts['id']}")).status_code == 204


async def test_group_chats_gather_unread_and_tell_those_who_are_mentioned(world: World) -> None:
    owner = await publish_profile(world, "Марта", "marta@example.com")
    created = await world.client.post(
        f"{API}/communities", json={"name": "Поети", "summary": "Вірші", "privacy": "public"}
    )
    slug = created.json()["slug"]
    topics = f"{API}/communities/{slug}/topics"
    general = (await world.client.get(topics)).json()[0]["id"]
    assert (await world.client.get(f"{API}/me/group-chats")).json()[0]["unread"] == 0

    async with world.other_client() as reader, world.other_client() as outsider:
        me = await world.register("lesia@example.com", alias="Леся", client=reader)
        await world.register("ivan@example.com", alias="Іван", client=outsider)
        await outsider.patch(f"{API}/me", json={"is_public": True})
        await reader.patch(f"{API}/me", json={"is_public": True})
        await reader.put(f"{API}/communities/{slug}/membership")

        base = f"{topics}/{general}/messages"
        await world.client.post(base, json={"body": f"Вітаю, @{me['slug']}! І @{owner}, і @nobody-here"})
        chats = (await reader.get(f"{API}/me/group-chats")).json()
        assert [(c["slug"], c["unread"], c["last_author"]) for c in chats] == [(slug, 1, "Марта")]
        assert chats[0]["unread_topic_id"] == general
        assert (await reader.get(f"{API}/me/counts")).json()["messages"] == 1
        assert (await reader.get(topics)).json()[0]["unread"] == 1

        # Only the member who was named is told, and not the author of the message.
        notes = (await reader.get(f"{API}/notifications")).json()
        assert [(n["kind"], n["subject"]) for n in notes] == [("mention", "Поети")]
        assert notes[0]["link"].startswith(f"/messages/c/{slug}/{general}?message=")
        assert notes[0]["note"].startswith("Вітаю, @")
        assert (await world.client.get(f"{API}/notifications")).json() == []

        assert (await reader.post(f"{topics}/{general}/read")).status_code == 204
        assert (await reader.get(f"{API}/me/group-chats")).json()[0]["unread"] == 0
        assert (await reader.get(f"{API}/me/counts")).json()["messages"] == 0

        # One's own messages are never unread, and editing in a name tells that member once.
        mine = (await reader.post(base, json={"body": "Дякую"})).json()
        assert (await reader.get(f"{API}/me/group-chats")).json()[0]["unread"] == 0
        assert (await world.client.get(f"{API}/me/group-chats")).json()[0]["unread"] == 1
        await reader.patch(f"{base}/{mine['id']}", json={"body": f"Дякую, @{owner}"})
        assert [n["kind"] for n in (await world.client.get(f"{API}/notifications")).json()] == ["mention"]

        # A deleted message takes its mention notification with it.
        assert (await reader.delete(f"{base}/{mine['id']}")).status_code == 204
        assert (await world.client.get(f"{API}/notifications")).json() == []

        suggestions = await reader.get(f"{topics}/mentionable", params={"q": "март"})
        assert [p["alias"] for p in suggestions.json()] == ["Марта"]
        assert (await outsider.get(f"{topics}/mentionable")).status_code == 403
        assert (await outsider.get(f"{API}/me/group-chats")).json() == []


WEBM = b"\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\x82\x84webm" + b"\x00" * 40


async def test_pictures_and_voice_messages_are_for_the_two_people_alone(world: World) -> None:
    author = await publish_profile(world, "Марта Вітер", "marta@example.com")
    async with world.other_client() as reader, world.other_client() as stranger:
        await world.register("lesia@example.com", alias="Леся", client=reader)
        await world.register("boian@example.com", alias="Боян", client=stranger)
        chat = (await reader.post(f"{API}/conversations", json={"slug": author})).json()
        files = f"{API}/conversations/{chat['id']}/attachments"
        messages = f"{API}/conversations/{chat['id']}/messages"
        png = {"Content-Type": "image/png"}
        sound = {"Content-Type": "audio/webm;codecs=opus"}

        assert (await stranger.post(files, content=PNG, headers=png)).status_code == 404
        lying = await reader.post(files, content=b"<svg/>", headers=png)
        assert lying.status_code == 422
        video = await reader.post(files, content=WEBM, headers={"Content-Type": "video/webm"})
        assert video.status_code == 422
        large = await reader.post(files, content=PNG + b"0" * 925_000, headers=png)
        assert large.status_code == 422
        long = await reader.post(files, content=WEBM + b"0" * MAX_SOUND, headers=sound)
        assert long.status_code == 422

        picture = (await reader.post(files, content=PNG, headers=png)).json()
        voice = (await reader.post(files, content=WEBM, headers=sound)).json()
        assert voice["content_type"] == "audio/webm"
        # Not sent yet: nobody reads it.
        assert (await world.client.get(picture["url"])).status_code == 404

        # Only one's own upload can be sent.
        borrowed = await world.client.post(messages, json={"attachment_id": picture["id"]})
        assert borrowed.status_code == 422
        assert (await reader.post(messages, json={"body": "  "})).status_code == 422

        shown = (await reader.post(messages, json={"attachment_id": picture["id"], "seconds": 7})).json()
        assert shown["body"] == ""
        assert shown["attachment"]["kind"] == "image" and shown["attachment"]["seconds"] is None
        spoken = (
            await reader.post(
                messages, json={"attachment_id": voice["id"], "seconds": 7, "reply_to": shown["id"]}
            )
        ).json()
        assert spoken["attachment"]["kind"] == "audio" and spoken["attachment"]["seconds"] == 7
        assert spoken["reply_to"]["body"] == "📷 Фото"
        twice = await reader.post(messages, json={"attachment_id": voice["id"]})
        assert twice.status_code == 422

        listed = (await world.client.get(f"{API}/conversations")).json()
        assert listed[0]["last_message"] == "🎤 Голосове повідомлення"
        for client in (reader, world.client):
            served = await client.get(spoken["attachment"]["url"])
            assert served.content == WEBM and served.headers["content-type"] == "audio/webm"
        assert (await stranger.get(spoken["attachment"]["url"])).status_code == 404
        async with world.other_client() as visitor:
            assert (await visitor.get(spoken["attachment"]["url"])).status_code == 404
        # A private file cannot be put into a public post.
        leaked = await reader.post(
            f"{API}/posts", json={"body": "Дивіться", "topic": "Верлібр", "media_ids": [picture["id"]]}
        )
        assert leaked.status_code != 201

        assert (await reader.delete(f"{messages}/{shown['id']}")).status_code == 204
        assert (await reader.get(shown["attachment"]["url"])).status_code == 404
