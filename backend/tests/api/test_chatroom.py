"""The common chat: one room for everyone."""

from app.modules.users.models import Role
from tests.api.conftest import World

API = "/api/v1/chat"


async def test_people_talk_and_only_the_author_or_a_moderator_removes(world: World) -> None:
    await world.register("marta@example.com", alias="Марта")
    first = (await world.client.post(f"{API}/channels/general/messages", json={"body": " Привіт "})).json()
    assert first["body"] == "Привіт" and first["mine"] is True

    async with world.other_client() as other:
        me = await world.register("lesia@example.com", alias="Леся", client=other)
        reply = await other.post(
            f"{API}/channels/general/messages", json={"body": "Вітаю", "reply_to": first["id"]}
        )
        assert reply.json()["reply_to"]["author"] == "Марта"
        liked = await other.put(f"{API}/messages/{first['id']}/reaction", json={"kind": "like"})
        assert liked.json()["reactions"] == [{"kind": "like", "count": 1, "mine": True}]
        assert (await other.patch(f"{API}/messages/{first['id']}", json={"body": "x"})).status_code == 403
        assert (await other.delete(f"{API}/messages/{first['id']}")).status_code == 403

        await world.grant(me["id"], Role.MODERATOR)
        assert (await other.delete(f"{API}/messages/{first['id']}")).status_code == 204

    left = (await world.client.get(f"{API}/messages")).json()
    assert [m["body"] for m in left] == ["Вітаю"] and left[0]["reply_to"] is None


async def test_the_chat_is_for_signed_in_people(world: World) -> None:
    assert (await world.client.get(f"{API}/messages")).status_code == 401
