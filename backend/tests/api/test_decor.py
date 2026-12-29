"""Seasonal decorations: shown to everyone, changed by administrators."""

from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_posts import someone


async def test_the_decorations_are_set_by_administrators_only(world: World) -> None:
    off = {"snow": {"on": False, "amount": "light"}, "garland": {"on": False, "tone": "warm"}}
    first = await world.client.get(f"{API}/decor")
    assert first.status_code == 200, first.text
    assert first.json() == off

    winter = {"snow": {"on": True, "amount": "medium"}, "garland": {"on": True, "tone": "festive"}}
    await person(world, world.client, "reader@example.com", "Марта")
    async with (
        someone(world, "mod@example.com", "Модератор") as (moderator, m),
        someone(world, "admin@example.com", "Адміністратор") as (admin, a),
    ):
        await world.grant(m["id"], Role.MODERATOR)
        await world.grant(a["id"], Role.ADMINISTRATOR)
        for client in (world.client, moderator):
            assert (await client.put(f"{API}/admin/decor", json=winter)).status_code == 403
        blizzard = {**winter, "snow": {"on": True, "amount": "blizzard"}}
        for refused in ({}, {"snow": winter["snow"]}, blizzard):
            assert (await admin.put(f"{API}/admin/decor", json=refused)).status_code == 422

        saved = await admin.put(f"{API}/admin/decor", json=winter)
        assert saved.status_code == 200, saved.text
        assert (await world.client.get(f"{API}/decor")).json() == winter

        assert (await admin.put(f"{API}/admin/decor", json=off)).status_code == 200
        assert (await world.client.get(f"{API}/decor")).json() == off
