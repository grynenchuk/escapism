"""Administrators hear of each newcomer."""

from sqlalchemy import text

from tests.api.conftest import World
from tests.api.test_communities import API, person


async def test_an_administrator_hears_of_a_new_account(world: World) -> None:
    await person(world, world.client, "boss@example.com", "Головна")
    async with world.database.session() as session:
        await session.execute(
            text(
                "insert into app.user_roles (user_id, role) "
                "select id, 'administrator' from app.users where email = 'boss@example.com'"
            )
        )
        await session.commit()
    async with world.other_client() as newcomer:
        await person(world, newcomer, "lesia@example.com", "Леся")
        mine = (await newcomer.get(f"{API}/notifications")).json()
        assert "user_registered" not in str(mine)

    told = (await world.client.get(f"{API}/notifications")).json()
    assert "user_registered" in str(told) and "Леся" in str(told)
