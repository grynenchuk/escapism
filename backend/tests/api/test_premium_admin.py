"""The administration's view of who buys Premium."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.modules.users.models import Role
from app.modules.wallet.models import WalletTransaction
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_economy import give
from tests.api.test_premium import lapse, subscribe


async def test_only_those_who_manage_the_economy_see_who_buys_premium(world: World) -> None:
    account = await person(world, world.client, "a@example.com", "Ада")
    for path in ("/admin/premium", f"/admin/premium/users/{account['id']}"):
        assert (await world.client.get(API + path)).status_code == 403, path
        await world.grant(account["id"], Role.MODERATOR)
        assert (await world.client.get(API + path)).status_code == 403, path


async def test_the_club_counts_streaks_and_shows_whose_premium_is_fading(world: World) -> None:
    async with world.other_client() as other:
        boss = await person(world, world.client, "boss@example.com", "Адмін")
        await world.grant(boss["id"], Role.ADMINISTRATOR)
        reader = await person(world, other, "b@example.com", "Богдана")
        await give(world, reader["id"], 9000)

        assert (await subscribe(other, "season", 3500)).status_code == 200
        once = (await world.client.get(f"{API}/admin/premium")).json()
        assert (once["buyers"], once["returning"], once["items"]) == (1, 0, [])

        assert (await subscribe(other, "season", 3500)).status_code == 200
        club = (await world.client.get(f"{API}/admin/premium")).json()
        assert (club["active"], club["returning"], club["fading"], club["spent"]) == (1, 1, 0, 7000)
        [member] = club["items"]
        assert member["alias"] == "Богдана" and member["purchases"] == 2
        assert member["streak_days"] == 180 and member["level"] == "legend"
        assert member["last_plan_days"] == 90
        assert member["short"] == 3500 - member["balance"] > 0

        await lapse(world, reader["id"])
        ended = (await world.client.get(f"{API}/admin/premium")).json()
        assert ended["active"] == 0
        assert (ended["items"][0]["streak_days"], ended["items"][0]["level"]) == (0, None)

        # A week that runs out soon, bought by someone who has bought before.
        assert (await subscribe(other, "week", 700)).status_code == 200
        fading = (await world.client.get(f"{API}/admin/premium?view=fading")).json()
        assert fading["fading"] == 1 and [row["alias"] for row in fading["items"]] == ["Богдана"]


async def test_the_chronicle_shows_every_period_and_the_breaks_between(world: World) -> None:
    boss = await person(world, world.client, "boss@example.com", "Адмін")
    await world.grant(boss["id"], Role.ADMINISTRATOR)
    async with world.other_client() as other:
        reader = await person(world, other, "b@example.com", "Богдана")
        await give(world, reader["id"], 3000)
        assert (await subscribe(other)).status_code == 200
        # The first week was bought twenty days ago, so it ended thirteen days ago.
        async with world.database.session() as session:
            await session.execute(
                update(WalletTransaction)
                .where(WalletTransaction.reason == "premium")
                .values(created_at=datetime.now(UTC) - timedelta(days=20))
            )
            await session.commit()
        await lapse(world, reader["id"])
        assert (await subscribe(other)).status_code == 200
        assert (await subscribe(other)).status_code == 200

    found = (await world.client.get(f"{API}/admin/premium/users/{reader['id']}")).json()
    third, second, first = found["periods"]
    assert found["active"] is True
    assert (first["gap_days"], second["gap_days"], third["gap_days"]) == (0, 13, 0)
    assert third["starts_at"] == second["ends_at"]
    missing = await world.client.get(f"{API}/admin/premium/users/{uuid.UUID(int=0)}")
    assert missing.status_code == 404
