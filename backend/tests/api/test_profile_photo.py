"""A picture of one's own."""

from tests.api.conftest import World

API = "/api/v1"
PNG = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x02\x00\x00\x00\x02" + bytes(32)


async def test_a_photo_is_set_shown_and_removed(world: World) -> None:
    await world.register("marta@example.com", alias="Марта")
    headers = {"Content-Type": "image/png"}

    first = (await world.client.put(f"{API}/me/photo", content=PNG, headers=headers)).json()
    photo = first["appearance"]["photo"]
    async with world.other_client() as guest:
        assert (await guest.get(f"{API}/media/{photo}")).content == PNG

    # Taking everything off in the shop keeps one's own picture.
    assert (await world.client.delete(f"{API}/me/appearance")).json()["appearance"] == {"photo": photo}

    second = (await world.client.put(f"{API}/me/photo", content=PNG, headers=headers)).json()
    assert second["appearance"]["photo"] != photo
    assert (await world.client.get(f"{API}/media/{photo}")).status_code == 404

    removed = (await world.client.delete(f"{API}/me/photo")).json()
    assert "photo" not in removed["appearance"]


async def test_only_pictures_are_accepted(world: World) -> None:
    await world.register("marta@example.com")
    refused = await world.client.put(
        f"{API}/me/photo", content=b"text", headers={"Content-Type": "image/png"}
    )
    assert refused.status_code == 422
