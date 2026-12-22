"""The jury's edges: offering oneself with Premium, and what editing and deleting do to invitations."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import update

from app.modules.users.models import Profile
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_contests import CONTESTS, code, contest, enter, someone


async def premium(world: World, client: httpx.AsyncClient) -> str:
    me = (await client.get(f"{API}/me")).json()
    async with world.database.session() as session:
        until = datetime.now(UTC) + timedelta(days=7)
        await session.execute(
            update(Profile).where(Profile.user_id == uuid.UUID(me["id"])).values(premium_until=until)
        )
        await session.commit()
    return str(me["slug"])


async def slug_of(client: httpx.AsyncClient) -> str:
    return str((await client.get(f"{API}/me")).json()["slug"])


async def jury_contest(world: World, judge: httpx.AsyncClient, **values: Any) -> str:
    """Published, with one judge who agreed."""
    slug = await contest(
        world, world.client, publish=False, judging="jury", judges=[await slug_of(judge)], **values
    )
    accepted = await judge.put(f"{CONTESTS}/{slug}/judges/me", json={"accept": True})
    assert accepted.status_code == 204, accepted.text
    published = await world.client.post(f"{CONTESTS}/{slug}/publish")
    assert published.status_code == 200, published.text
    return slug


async def test_a_premium_holder_offers_to_judge_and_the_organiser_decides(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    async with (
        someone(world, "judge@example.com", "Суддя") as judge,
        someone(world, "crown@example.com", "Корона") as crown,
    ):
        slug = await jury_contest(world, judge, results_visibility="participants")
        base, mine = f"{CONTESTS}/{slug}", f"{CONTESTS}/{slug}/judges/me"
        assert (await crown.get(base)).json()["can_offer_to_judge"] is False
        assert code(await crown.post(mine)) == (403, "premium_required")

        crown_slug = await premium(world, crown)
        assert (await crown.get(base)).json()["can_offer_to_judge"] is True
        assert (await crown.post(mine)).status_code == 204
        assert (await crown.post(mine)).status_code == 204
        seen = (await crown.get(base)).json()
        assert seen["judge_status"] == "requested" and seen["can_offer_to_judge"] is False
        # An offer is not an invitation: nobody lets oneself in, and the public list leaves it out.
        assert (await crown.put(mine, json={"accept": True})).status_code == 404
        assert [row["judge"]["slug"] for row in (await crown.get(f"{base}/judges")).json()] != [crown_slug]
        assert (await crown.get(f"{base}/judging")).status_code == 403

        panel = (await world.client.get(f"{base}/judges")).json()
        offered = next(row for row in panel if row["judge"]["slug"] == crown_slug)
        assert offered["status"] == "requested" and offered["judge"]["appearance"]["premium"] == "1"
        invited = await world.client.post(f"{base}/judges", json={"user": crown_slug})
        assert invited.status_code == 204, invited.text
        assert (await crown.put(mine, json={"accept": True})).status_code == 204
        assert (await crown.get(base)).json()["judge_status"] == "accepted"


async def test_an_offer_is_withdrawn_refused_or_dropped_on_entering(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    async with (
        someone(world, "judge@example.com", "Суддя") as judge,
        someone(world, "crown@example.com", "Корона") as crown,
    ):
        slug = await jury_contest(world, judge)
        base, mine = f"{CONTESTS}/{slug}", f"{CONTESTS}/{slug}/judges/me"
        crown_slug = await premium(world, crown)
        assert code(await world.client.post(mine)) == (403, "premium_required")

        assert (await crown.post(mine)).status_code == 204
        assert (await crown.put(mine, json={"accept": False})).status_code == 204
        assert (await crown.get(base)).json()["can_offer_to_judge"] is True

        assert (await crown.post(mine)).status_code == 204
        await enter(crown, slug, "Мій вірш")
        seen = (await crown.get(base)).json()
        assert seen["judge_status"] == "declined" and seen["can_offer_to_judge"] is False
        assert code(await crown.post(mine)) == (409, "cannot_apply")

        async with someone(world, "other@example.com", "Інша") as other:
            await premium(world, other)
            assert (await other.post(mine)).status_code == 204
            other_slug = await slug_of(other)
            assert (await world.client.delete(f"{base}/judges/{other_slug}")).status_code == 204
            assert code(await other.post(mine)) == (409, "cannot_apply")
        assert crown_slug


async def test_a_contest_that_loses_its_jury_keeps_no_invitations(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    async with someone(world, "judge@example.com", "Суддя") as judge:
        judge_slug = await slug_of(judge)
        slug = await contest(world, world.client, publish=False, judging="jury", judges=[judge_slug])
        base = f"{CONTESTS}/{slug}"
        changed = await world.client.patch(base, json={"judging": "readers"})
        assert changed.status_code == 200, changed.text
        assert (await judge.get(CONTESTS, params={"judging": True})).json()["total"] == 0
        assert (await world.client.post(f"{base}/publish")).status_code == 200
        await enter(judge, slug, "Тепер можна")


async def test_deleting_a_draft_takes_its_invitations_with_it(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    async with someone(world, "judge@example.com", "Суддя") as judge:
        judge_slug = await slug_of(judge)
        slug = await contest(world, world.client, publish=False, judging="jury", judges=[judge_slug])
        assert (await world.client.delete(f"{CONTESTS}/{slug}")).status_code == 204
        assert (await judge.get(f"{CONTESTS}/{slug}")).status_code == 404
        assert (await judge.get(CONTESTS, params={"judging": True})).json()["total"] == 0
        assert (await judge.get(f"{API}/notifications")).status_code == 200


async def test_criteria_cannot_be_emptied_and_entries_cannot_be_closed_before_publication(
    world: World,
) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    async with someone(world, "judge@example.com", "Суддя") as judge:
        slug = await jury_contest(world, judge)
        emptied = await world.client.patch(f"{CONTESTS}/{slug}", json={"criteria": []})
        assert emptied.status_code == 200, emptied.text
        assert len(emptied.json()["criteria"]) == 1

        past = datetime.now(UTC) - timedelta(minutes=5)
        late = await contest(
            world,
            world.client,
            publish=False,
            submissions_open_at=(past - timedelta(hours=1)).isoformat(),
            submissions_close_at=past.isoformat(),
        )
        response = await world.client.post(f"{CONTESTS}/{late}/publish")
        assert code(response) == (422, "past")
        assert set(response.json()["error"]["fields"]) == {"submissions_close_at"}


async def told(client: httpx.AsyncClient) -> list[str]:
    response = await client.get(f"{API}/notifications")
    assert response.status_code == 200, response.text
    return [row["kind"] for row in response.json()]


async def test_the_organiser_hears_of_an_offer_and_the_offering_one_of_a_refusal(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    async with (
        someone(world, "judge@example.com", "Суддя") as judge,
        someone(world, "crown@example.com", "Корона") as crown,
    ):
        slug = await jury_contest(world, judge)
        base, mine = f"{CONTESTS}/{slug}", f"{CONTESTS}/{slug}/judges/me"
        crown_slug = await premium(world, crown)

        assert (await crown.post(mine)).status_code == 204
        assert "request_new" in await told(world.client)
        assert (await crown.put(mine, json={"accept": False})).status_code == 204
        assert "request_new" not in await told(world.client)

        assert (await crown.post(mine)).status_code == 204
        assert (await world.client.delete(f"{base}/judges/{crown_slug}")).status_code == 204
        assert "request_new" not in await told(world.client)
        assert "request_rejected" in await told(crown)
