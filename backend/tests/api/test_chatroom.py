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


async def test_what_is_read_on_one_device_is_read_on_all(world: World) -> None:
    await world.register("marta@example.com", alias="Марта")
    sent = (await world.client.post(f"{API}/channels/general/messages", json={"body": "Привіт"})).json()
    async with world.other_client() as phone:
        await world.register("lesia@example.com", alias="Леся", client=phone)
        assert (await phone.get(f"{API}/reads")).json() == {}
        body = {"until": sent["created_at"]}
        assert (await phone.post(f"{API}/channels/general/read", json=body)).status_code == 204
        first = (await phone.get(f"{API}/reads")).json()
        assert set(first) == {"general", "reading", "writing", "offtop"}

        # Neither an older mark nor a clock that runs ahead moves it.
        for until in ("2020-01-01T00:00:00Z", "2999-01-01T00:00:00Z"):
            await phone.post(f"{API}/channels/offtop/read", json={"until": until})
        after = (await phone.get(f"{API}/reads")).json()
        assert after["general"] == first["general"]
        assert first["offtop"] < after["offtop"] < "2999"
        await phone.post(f"{API}/channels/offtop/read", json=body)
        assert (await phone.get(f"{API}/reads")).json() == after
    # Another person has read nothing by that.
    assert (await world.client.get(f"{API}/reads")).json() == {}


async def test_whoever_is_named_is_led_right_to_the_message(world: World) -> None:
    await world.register("marta@example.com", alias="Марта")
    async with world.other_client() as other:
        lesia = await world.register("lesia@example.com", alias="Леся", client=other)

        async def told() -> list[tuple[str, str, str]]:
            notes = (await other.get("/api/v1/notifications")).json()
            return [(n["kind"], n["note"], n["link"]) for n in notes]

        body = {"body": f"Глянь, @{lesia['slug']}"}
        sent = (await world.client.post(f"{API}/channels/reading/messages", json=body)).json()
        link = f"/chat?channel=reading&message={sent['id']}"
        assert await told() == [("mention", body["body"], link)]
        assert (await world.client.get("/api/v1/notifications")).json() == []

        # An edit tells nobody twice, but the words in the notification follow it.
        body = {"body": f"Глянь сюди, @{lesia['slug']}"}
        await world.client.patch(f"{API}/messages/{sent['id']}", json=body)
        assert await told() == [("mention", body["body"], link)]
        await world.client.delete(f"{API}/messages/{sent['id']}")
        assert await told() == []
