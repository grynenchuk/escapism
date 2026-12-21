"""Character cards: they belong to a book, only its author reaches them, and links die with a character."""

from tests.api.conftest import World
from tests.api.test_publishing import API, author, new_work


async def test_characters_are_made_linked_changed_and_removed(world: World) -> None:
    await author(world)
    book = await new_work(world, "book")
    base = f"{API}/manage/works/{book['id']}"
    board = f"{API}/me/works/{book['id']}/characters"

    olena = (await world.client.post(f"{base}/characters", json={"name": " Олена "})).json()
    assert olena["name"] == "Олена"
    marko = (await world.client.post(f"{base}/characters", json={"name": "Марко"})).json()

    pair = {"from_id": olena["id"], "to_id": marko["id"], "relation": "сестра"}
    made = await world.client.post(f"{base}/character-links", json=pair)
    assert made.status_code == 201, made.text
    assert (await world.client.post(f"{base}/character-links", json=pair)).status_code == 409
    alone = {**pair, "to_id": olena["id"]}
    assert (await world.client.post(f"{base}/character-links", json=alone)).status_code == 409

    changed = await world.client.put(
        f"{base}/characters/{olena['id']}", json={"name": "Олена", "role": "героїня", "color": "#112233"}
    )
    assert changed.json()["role"] == "героїня", changed.text
    bad = {"name": "Олена", "color": "red"}
    assert (await world.client.put(f"{base}/characters/{olena['id']}", json=bad)).status_code == 422
    assert (await world.client.post(f"{base}/characters", json={"name": "  "})).status_code == 422

    assert (await world.client.delete(f"{base}/characters/{marko['id']}")).status_code == 204
    left = (await world.client.get(board)).json()
    assert [item["name"] for item in left["characters"]] == ["Олена"]
    assert left["links"] == []


async def test_characters_stay_with_their_book_and_author(world: World) -> None:
    await author(world)
    book = await new_work(world, "book")
    other = await new_work(world, "book", "Інша")
    post = await new_work(world, "post", "Допис")
    base = f"{API}/manage/works/{book['id']}"
    hero = (await world.client.post(f"{base}/characters", json={"name": "Олена"})).json()
    far = (
        await world.client.post(f"{API}/manage/works/{other['id']}/characters", json={"name": "Марко"})
    ).json()

    across = {"from_id": hero["id"], "to_id": far["id"], "relation": "друг"}
    assert (await world.client.post(f"{base}/character-links", json=across)).status_code == 404
    refused = await world.client.post(f"{API}/manage/works/{post['id']}/characters", json={"name": "Х"})
    assert refused.status_code == 404

    async with world.other_client() as stranger:
        await world.register("other@example.com", alias="Інший", client=stranger)
        assert (await stranger.patch(f"{API}/me", json={"is_public": True})).status_code == 200
        assert (await stranger.get(f"{API}/me/works/{book['id']}/characters")).status_code == 404
        assert (await stranger.delete(f"{base}/characters/{hero['id']}")).status_code == 404
