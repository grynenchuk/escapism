"""The writer simulator over HTTP: the server counts every move, and each game is its owner's alone."""

import uuid
from typing import Any

from sqlalchemy import text

from tests.api.conftest import World

API = "/api/v1"
STATE = f"{API}/me/simulator"
GAME = f"{API}/manage/simulator"
MOVES = f"{GAME}/moves"
WORKS = f"{STATE}/works"

CHARACTER = {"name": "Леся", "nickname": "Мавка", "gender": "female", "direction": "poetry"}


async def player(world: World) -> dict[str, Any]:
    await world.register("player@example.com")
    made = await world.client.post(GAME, json=CHARACTER)
    assert made.status_code == 201, made.text
    state: dict[str, Any] = made.json()
    return state


def move(state: dict[str, Any], kind: str, **fields: Any) -> dict[str, Any]:
    return {"type": kind, "request_id": str(uuid.uuid4()), "version": state["version"], **fields}


async def test_a_character_is_made_changed_and_started_over(world: World) -> None:
    await world.register("player@example.com")
    assert (await world.client.get(STATE)).status_code == 404
    assert (await world.client.delete(GAME)).status_code == 404
    for bad in ({"name": " "}, {"gender": "other"}, {"city": "Атлантида"}, {"avatar_index": 8}, {"money": 1}):
        assert (await world.client.post(GAME, json=CHARACTER | bad)).status_code == 422, bad

    state = (await world.client.post(GAME, json=CHARACTER | {"city": "Львів"})).json()
    assert state["stats"]["money"] == 2500
    assert [item["id"] for item in state["actions"]] == ["work", "write", "read", "rest"]
    assert (await world.client.post(GAME, json=CHARACTER)).status_code == 409

    dossier = {"city": "Київ", "style": "Верлібр", "goal": "voice", "avatar_index": 3}
    changed = await world.client.put(f"{GAME}/dossier", json=dossier)
    assert changed.status_code == 200, changed.text
    assert changed.json()["character"] == state["character"] | dossier

    written = move(state, "action", action="write", title="Дощ", body="Рядок")
    assert (await world.client.post(MOVES, json=written)).status_code == 200
    assert (await world.client.delete(GAME)).status_code == 204
    assert (await world.client.get(STATE)).status_code == 404
    # The texts outlive the character.
    kept = (await world.client.get(WORKS)).json()
    assert kept["total"] == 1
    assert kept["items"][0]["body"] == "Рядок"
    again = (await world.client.post(GAME, json=CHARACTER)).json()
    assert again["version"] == 1


async def test_moves_are_counted_by_the_server_and_many_weeks_pass(world: World) -> None:
    state = await player(world)
    offer = state["actions"][0]
    done = await world.client.post(MOVES, json=move(state, "action", action="work"))
    assert done.status_code == 200, done.text
    state = done.json()
    assert state["stats"]["money"] == 2500 + offer["money"]
    assert state["stats"]["hours"] == 20 - offer["time"]

    state = (await world.client.post(MOVES, json=move(state, "event", choice=1))).json()
    assert state["event"]["done"]
    for week in range(2, 12):
        state = (await world.client.post(MOVES, json=move(state, "end_week"))).json()
        assert (state["stats"]["week"], state["stats"]["hours"]) == (week, 20)
    # A reload shows the same terms: they were rolled once.
    assert (await world.client.get(STATE)).json() == state


async def test_a_repeated_request_is_one_move_and_a_stale_tab_is_refused(world: World) -> None:
    state = await player(world)
    pressed = move(state, "action", action="write", title="Лист")
    first = (await world.client.post(MOVES, json=pressed)).json()
    repeat = await world.client.post(MOVES, json=pressed)
    assert repeat.status_code == 200, repeat.text
    assert repeat.json() == first
    assert (await world.client.get(WORKS)).json()["total"] == 1

    stale = await world.client.post(MOVES, json=move(state, "end_week"))
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "stale_version"


async def test_moves_without_resources_change_nothing(world: World) -> None:
    state = await player(world)
    async with world.database.engine.begin() as connection:
        await connection.execute(text("update app.sim_characters set hours = 0, money = 0"))
    state = (await world.client.get(STATE)).json()
    assert all(item["blocked"] for item in state["actions"])

    for attempt in (
        move(state, "action", action="work"),
        move(state, "action", action="write", title="Ні"),
        move(state, "event", choice=0),
    ):
        refused = await world.client.post(MOVES, json=attempt)
        assert refused.status_code == 409, refused.text
    assert (await world.client.get(STATE)).json() == state
    assert (await world.client.get(WORKS)).json()["total"] == 0


async def test_writing_needs_no_title_and_the_client_sends_no_numbers(world: World) -> None:
    state = await player(world)
    nameless = await world.client.post(MOVES, json=move(state, "action", action="write", title="  "))
    assert nameless.status_code == 200, nameless.text
    assert [work["title"] for work in (await world.client.get(WORKS)).json()["items"]] == ["Без назви"]
    state = nameless.json()
    for bad in (
        move(state, "action", action="work", money=10**6),
        move(state, "action", action="write", title="Т", body="а" * 12_001),
        move(state, "action", action="channel"),
        move(state, "event", choice=2),
    ):
        assert (await world.client.post(MOVES, json=bad)).status_code == 422


async def test_a_text_stays_on_the_sheet_it_was_written_on(world: World) -> None:
    state = await player(world)
    unknown = move(state, "action", action="write", title="Ні", sheet="papyrus")
    assert (await world.client.post(MOVES, json=unknown)).status_code == 422

    night = move(state, "action", action="write", title="Вагон", sheet="train")
    done = await world.client.post(MOVES, json=night)
    assert done.status_code == 200, done.text
    # A client that knows nothing of sheets still writes.
    plain = move(done.json(), "action", action="write", title="Без аркуша")
    assert (await world.client.post(MOVES, json=plain)).status_code == 200
    items = (await world.client.get(WORKS)).json()["items"]
    assert [item["sheet"] for item in items] == ["", "train"]


async def test_each_game_is_its_owners_alone(world: World) -> None:
    state = await player(world)
    written = move(state, "action", action="write", title="Моє")
    assert (await world.client.post(MOVES, json=written)).status_code == 200

    async with world.other_client() as stranger:
        assert (await stranger.get(STATE)).status_code == 401
        assert (await stranger.post(MOVES, json=move(state, "end_week"))).status_code == 401
        await world.register("other@example.com", alias="Інший", client=stranger)
        # No route takes an id, so another account finds only its own empty game.
        assert (await stranger.get(STATE)).status_code == 404
        assert (await stranger.post(MOVES, json=written)).status_code == 404
        assert (await stranger.delete(GAME)).status_code == 404
        assert (await stranger.get(WORKS)).json()["total"] == 0

    forged = await world.client.post(MOVES, json=written, headers={"Origin": "https://evil.test"})
    assert forged.status_code == 403
