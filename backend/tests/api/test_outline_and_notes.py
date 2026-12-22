"""The plot map belongs to a book, the notebook to a person; nobody else reaches either."""

from tests.api.conftest import World
from tests.api.test_publishing import API, author, new_work


async def test_the_plot_map_is_built_reordered_and_trimmed(world: World) -> None:
    await author(world)
    book = await new_work(world, "book")
    base = f"{API}/manage/works/{book['id']}/outline"
    read = f"{API}/me/works/{book['id']}/outline"

    async def add(kind: str, title: str, parent: str | None = None) -> str:
        body = {"kind": kind, "title": title, "parent_id": parent}
        response = await world.client.post(base, json=body)
        assert response.status_code == 201, response.text
        return str(response.json()["id"])

    part = await add("part", "Весна")
    first = await add("chapter", "Перша", part)
    second = await add("chapter", "Друга", part)
    await add("subchapter", "Ранок", first)
    wrong = {"kind": "subchapter", "title": "Х", "parent_id": part}
    assert (await world.client.post(base, json=wrong)).status_code == 409

    moved = await world.client.post(f"{base}/{second}/move", json={"direction": "up"})
    assert [node["title"] for node in moved.json() if node["parent_id"] == part] == ["Друга", "Перша"]

    changed = await world.client.put(f"{base}/{part}", json={"title": "Літо", "summary": "Спека"})
    assert changed.json()["summary"] == "Спека", changed.text

    assert (await world.client.delete(f"{base}/{first}")).status_code == 204
    assert [node["title"] for node in (await world.client.get(read)).json()] == ["Літо", "Друга"]

    async with world.other_client() as stranger:
        await world.register("other@example.com", alias="Інший", client=stranger)
        assert (await stranger.get(read)).status_code in (403, 404)


async def test_notes_are_kept_pinned_first_and_private(world: World) -> None:
    await author(world)
    old = (await world.client.post(f"{API}/manage/notes", json={"title": " Ідея "})).json()
    assert old["title"] == "Ідея"
    await world.client.post(f"{API}/manage/notes", json={"title": "Цитата", "folder": "Цитати"})

    kept = {"title": "Ідея", "body": "Трамвай до моря", "pinned": True}
    changed = await world.client.put(f"{API}/manage/notes/{old['id']}", json=kept)
    assert changed.status_code == 200, changed.text
    listed = (await world.client.get(f"{API}/me/notes")).json()
    assert [note["title"] for note in listed] == ["Ідея", "Цитата"]
    assert (await world.client.post(f"{API}/manage/notes", json={"title": " "})).status_code == 422

    async with world.other_client() as stranger:
        await world.register("other@example.com", alias="Інший", client=stranger)
        assert (await stranger.patch(f"{API}/me", json={"is_public": True})).status_code == 200
        assert (await stranger.get(f"{API}/me/notes")).json() == []
        assert (await stranger.delete(f"{API}/manage/notes/{old['id']}")).status_code == 404

    assert (await world.client.delete(f"{API}/manage/notes/{old['id']}")).status_code == 204
    assert len((await world.client.get(f"{API}/me/notes")).json()) == 1
