"""Premium and badges of the old site, given back to their owners."""

import uuid
from datetime import UTC, datetime, timedelta

from app import legacy_purchases
from app.legacy_dump import Row
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_economy import buy, give, shop, wear
from tests.api.test_posts import code
from tests.api.test_premium import me, subscribe


def _tables(user_id: str, until: datetime) -> dict[str, list[Row]]:
    stranger = str(uuid.uuid4())
    at = "2026-12-01 10:00:00+00"
    return {
        "public.esc_premium_memberships": [
            {"user_id": user_id, "active_until": until.isoformat()},
            {"user_id": stranger, "active_until": until.isoformat()},
        ],
        "public.esc_badge_purchases": [
            {"user_id": user_id, "badge_id": "1", "purchased_at": at},
            {"user_id": user_id, "badge_id": "301", "purchased_at": at},
            {"user_id": stranger, "badge_id": "1", "purchased_at": at},
        ],
        "public.esc_badge_equipped": [{"user_id": user_id, "badge_id": "301"}],
        "public.esc_random_badge_orders": [{"user_id": user_id, "badge_id": "1", "price": "200"}],
        "public.esc_spark_roulette_spins": [{"user_id": user_id, "badge_id": "301"}],
        "public.esc_promotion_credits": [
            {"user_id": user_id, "duration_hours": "24", "served_at": None},
            {"user_id": user_id, "duration_hours": "6", "served_at": at},
            {"user_id": stranger, "duration_hours": "12", "served_at": None},
        ],
        "public.esc_duel_vote_credits": [
            {"user_id": user_id, "price": "50", "used_at": None},
            {"user_id": user_id, "price": "100", "used_at": at},
        ],
    }


async def _load(world: World, tables: dict[str, list[Row]]) -> dict[str, int]:
    async with world.database.session() as session:
        count = await legacy_purchases.load(session, tables)
        await session.commit()
    return dict(count)


async def test_old_premium_and_badges_come_back_once(world: World) -> None:
    account = await person(world, world.client, "a@example.com", "Ада")
    until = datetime.now(UTC) + timedelta(days=50)
    tables = _tables(account["id"], until)
    first = await _load(world, tables)
    assert (first["premium terms"], first["badges"], first["badges worn"]) == (1, 2, 1)

    mine = await me(world.client)
    assert datetime.fromisoformat(mine["premium_until"]) == until
    assert mine["appearance"]["badge"] == "old-badge-301"
    items = await shop(world.client)
    assert items["old-badge-1"]["owned"] and items["old-badge-301"]["equipped"]
    # All badges of the old site are there, and none of the new shop's.
    badges = [slug for slug in items if "badge" in slug]
    assert len(badges) == 99 and all(slug.startswith("old-badge-") for slug in badges)

    assert (await wear(world.client, badge=None)).status_code == 200
    again = await _load(world, tables)
    assert not {"premium terms", "badges", "badges worn"} & set(again)
    assert "badge" not in (await me(world.client))["appearance"]

    async with world.other_client() as other:
        await person(world, other, "b@example.com", "Борис")
        assert code(await wear(other, badge="old-badge-1")) == (403, "not_owned")
        # The simple ones are sold at their old price; the unique ones were prizes.
        assert (items["old-badge-1"]["price"], items["old-badge-100"]["price"]) == (300, 500)
        assert code(await buy(other, items["old-badge-301"])) == (403, "exclusive")


async def test_unused_credits_become_sparks_once(world: World) -> None:
    account = await person(world, world.client, "a@example.com", "Ада")
    before = (await world.client.get(f"{API}/me/wallet")).json()["balance"]
    tables = _tables(account["id"], datetime.now(UTC))
    first = await _load(world, tables)
    assert first["sparks for unused credits"] == 1050
    assert first["unused credits without an account"] == 1
    assert (await world.client.get(f"{API}/me/wallet")).json()["balance"] == before + 1050
    assert "sparks for unused credits" not in await _load(world, tables)
    assert (await world.client.get(f"{API}/me/wallet")).json()["balance"] == before + 1050


async def test_days_bought_here_are_added_to_the_old_term(world: World) -> None:
    account = await person(world, world.client, "a@example.com", "Ада")
    await give(world, account["id"], 700)
    await subscribe(world.client)
    until = datetime.now(UTC) + timedelta(days=50)
    await _load(world, _tables(account["id"], until))
    page = (await world.client.get(f"{API}/me")).json()
    assert datetime.fromisoformat(page["premium_until"]) == until + timedelta(days=7)


def test_an_old_term_that_ended_adds_nothing() -> None:
    bought = datetime(2026, 12, 27, tzinfo=UTC)
    ended = datetime(2026, 12, 20, tzinfo=UTC)
    assert legacy_purchases.premium_end(ended, [(bought, 30)]) == bought + timedelta(days=30)
    assert legacy_purchases.premium_end(ended, []) == ended
