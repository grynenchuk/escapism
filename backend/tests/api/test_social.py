"""Posts, replies and likes, the notifications they cause, and private conversations."""

from tests.api.conftest import World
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
    assert sorted(note["kind"] for note in notes) == ["follow", "like", "reply"]
    assert (await world.client.get(f"{API}/me/counts")).json()["notifications"] == 3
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


async def test_a_discussion_needs_a_work_or_a_topic(world: World) -> None:
    await publish_profile(world, "Марта Вітер", "marta@example.com")
    response = await world.client.post(f"{API}/posts", json={"body": "Просто думка"})
    assert response.status_code == 422
    topic = await world.client.post(f"{API}/posts", json={"body": "Що таке верлібр?", "topic": "Верлібр"})
    assert topic.status_code == 201
    listed = (await world.client.get(f"{API}/discussions")).json()
    assert [item["topic"] for item in listed["items"]] == ["Верлібр"]
