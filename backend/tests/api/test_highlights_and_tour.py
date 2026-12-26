"""The event of the day, week, month or another period, and the end of the newcomers' tour."""

from datetime import date, timedelta
from typing import Any

import httpx
import pytest

from app.modules.events.highlights import period
from app.modules.events.models import HighlightKind
from app.modules.users.models import Role
from app.modules.wallet.rewards import today
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_events import published


async def choose(client: httpx.AsyncClient, slug: str, **values: Any) -> httpx.Response:
    return await client.post(f"{API}/events/{slug}/highlights", json=values)


async def why_not(client: httpx.AsyncClient, slug: str, **values: Any) -> str:
    return str((await choose(client, slug, **values)).json()["error"]["code"])


async def on_show(client: httpx.AsyncClient) -> list[tuple[str, str]]:
    response = await client.get(f"{API}/event-highlights")
    assert response.status_code == 200, response.text
    return [(row["kind"], row["event"]["slug"]) for row in response.json()]


@pytest.mark.parametrize(
    ("kind", "first", "last"),
    [
        (HighlightKind.DAY, date(2028, 2, 16), date(2028, 2, 16)),
        (HighlightKind.WEEK, date(2028, 2, 14), date(2028, 2, 20)),
        (HighlightKind.MONTH, date(2028, 2, 1), date(2028, 2, 29)),
    ],
)
def test_the_period_a_day_belongs_to(kind: HighlightKind, first: date, last: date) -> None:
    assert period(kind, date(2028, 2, 16), None) == (first, last)


async def test_an_administrator_puts_events_forward(world: World) -> None:
    admin = world.client
    me = await person(world, admin, "a@example.com", "Ада")
    first, second = await published(admin), await published(admin, title="Друга")
    assert (await choose(admin, first, kind="day")).status_code == 403
    await world.grant(me["id"], Role.ADMINISTRATOR)

    for kind in ("week", "day", "month"):
        assert (await choose(admin, first, kind=kind)).status_code == 201
    ends = str(today() + timedelta(days=2))
    own = {"kind": "custom", "starts": str(today()), "ends": ends}
    assert (await choose(admin, second, **own)).status_code == 422
    assert (await choose(admin, second, **own, label="Подія вихідних")).status_code == 201
    async with world.other_client() as guest:
        expected = [("day", first), ("week", first), ("month", first), ("custom", second)]
        assert await on_show(guest) == expected
        # One event of a day: the new one takes the place.
        replaced = await choose(admin, second, kind="day", note="Приходь")
        assert (replaced.json()["note"], replaced.json()["event"]["slug"]) == ("Приходь", second)
        assert (await on_show(guest))[0] == ("day", second)
        tomorrow = str(today() + timedelta(days=1))
        assert (await choose(admin, first, kind="day", starts=tomorrow)).status_code == 201
        assert (await on_show(guest))[0] == ("day", second)

        url = f"{API}/event-highlights/{replaced.json()['id']}"
        assert (await guest.delete(url)).status_code == 401
        assert (await admin.delete(url)).status_code == 204
        assert (await on_show(guest))[0] == ("week", first)
        await admin.post(f"{API}/events/{first}/cancel")
        assert await on_show(guest) == [("custom", second)]


async def test_what_cannot_be_put_forward(world: World) -> None:
    me = await person(world, world.client, "a@example.com", "Ада")
    await world.grant(me["id"], Role.ADMINISTRATOR)
    hidden = await published(world.client, privacy="unlisted")
    assert await why_not(world.client, hidden, kind="day") == "not_public"
    slug = await published(world.client)
    past = str(today() - timedelta(days=1))
    assert (await choose(world.client, slug, kind="day", starts=past)).json()["error"][
        "code"
    ] == "past_period"
    late = str(today() + timedelta(days=30))
    assert await why_not(world.client, slug, kind="day", starts=late) == "event_over"


async def test_the_tour_is_offered_until_it_ends_and_pays_once(world: World) -> None:
    assert (await person(world, world.client, "a@example.com", "Ада"))["toured"] is False
    refused = await world.client.post(f"{API}/me/tour", json={"finished": False})
    assert refused.json()["toured"] is True
    wallet = f"{API}/me/wallet"
    before = (await world.client.get(wallet)).json()["balance"]
    for _ in range(2):
        done = await world.client.post(f"{API}/me/tour", json={"finished": True})
        assert done.status_code == 200, done.text
    assert (await world.client.get(wallet)).json()["balance"] == before + 50
