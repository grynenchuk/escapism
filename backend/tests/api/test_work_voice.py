"""A work read aloud by its author."""

from typing import Any

from tests.api.conftest import World
from tests.api.test_communities import API, PNG, person
from tests.api.test_voices_and_pins import SOUND, WAVE, upload


async def test_a_work_is_read_aloud(world: World) -> None:
    me = world.client
    await person(world, me, "a@example.com", "Ада")
    made = await me.post(f"{API}/me/works", json={"format": "book", "title": "Зима"})
    assert made.status_code == 201, made.text
    work = made.json()
    assert work["voice"] is None
    url = f"{API}/manage/works/{work['id']}"
    recording = await upload(me, SOUND, "audio/webm")
    voice = {"media_id": recording, "seconds": 65, "wave": WAVE, "caption": " Зимове "}
    kept: dict[str, Any] = {
        "id": recording,
        "url": f"{API}/media/{recording}",
        "seconds": 65,
        "wave": WAVE,
        "caption": "Зимове",
    }
    assert (await me.put(f"{url}/voice", json=voice)).json()["voice"] == kept
    # Saving the text leaves the voice, and it cannot be thrown away from under the work.
    saved = await me.patch(url, json={"title": "Зима", "body": "Сніг лягає тихо."})
    assert saved.json()["voice"] == kept
    assert (await me.delete(f"{API}/media/{recording}")).status_code == 409

    async with world.other_client() as visitor:
        # A draft is heard by its author only.
        assert (await visitor.get(kept["url"])).status_code == 404
        assert (await me.get(kept["url"])).content == SOUND
        published = (await me.post(f"{url}/publish")).json()
        assert (await visitor.get(f"{API}/works/{published['slug']}")).json()["voice"] == kept
        assert (await visitor.get(kept["url"])).content == SOUND
        assert (await me.delete(f"{url}/voice")).json()["voice"] is None
        assert (await visitor.get(kept["url"])).status_code == 404


async def test_only_ones_own_recording_goes_to_ones_own_work(world: World) -> None:
    me = world.client
    await person(world, me, "a@example.com", "Ада")
    work = (await me.post(f"{API}/me/works", json={"format": "post", "title": "Зима"})).json()
    url = f"{API}/manage/works/{work['id']}/voice"
    recording, picture = await upload(me, SOUND, "audio/webm"), await upload(me, PNG, "image/png")
    body = {"seconds": 5, "wave": WAVE}
    assert (await me.put(url, json={**body, "media_id": picture})).status_code == 422
    async with world.other_client() as other:
        await person(world, other, "b@example.com", "Богдан")
        theirs = await upload(other, SOUND, "audio/webm")
        assert (await other.put(url, json={**body, "media_id": theirs})).status_code == 404
        assert (await me.put(url, json={**body, "media_id": theirs})).status_code == 422
    assert (await me.put(url, json={**body, "media_id": recording})).status_code == 200
