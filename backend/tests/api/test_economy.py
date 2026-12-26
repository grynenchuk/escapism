"""Sparks, the shop, what people wear, rewards, and the administration of them."""

import asyncio
import uuid
from typing import Any

import httpx
import pytest
from sqlalchemy import select

from app.core.errors import Invalid
from app.modules.shop import designs
from app.modules.shop.models import Category, ShopItem
from app.modules.users.models import Role
from app.modules.wallet import rewards, service
from app.modules.wallet.models import TransactionKind
from tests.api.conftest import World
from tests.api.test_follows import publish_profile

API = "/api/v1"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


async def shop(client: httpx.AsyncClient) -> dict[str, Any]:
    body = (await client.get(f"{API}/shop")).json()
    return {"balance": body["balance"], **{item["slug"]: item for item in body["items"]}}


async def buy(client: httpx.AsyncClient, item: dict[str, Any], price: int | None = None) -> httpx.Response:
    expected = item["price"] if price is None else price
    return await client.post(f"{API}/shop/items/{item['id']}/purchase", json={"expected_price": expected})


async def wear(client: httpx.AsyncClient, **slots: str | None) -> httpx.Response:
    return await client.put(f"{API}/me/appearance", json={"slots": slots})


async def give(world: World, user_id: str, amount: int) -> None:
    async with world.database.session() as session:
        await service.apply(
            session, uuid.UUID(user_id), amount, TransactionKind.REWARD, "test", str(uuid.uuid4())
        )
        await session.commit()


async def balance(client: httpx.AsyncClient) -> int:
    return int((await client.get(f"{API}/me/wallet")).json()["balance"])


async def test_every_item_of_the_starting_catalogue_is_a_valid_design(world: World) -> None:
    async with world.database.session() as session:
        items = list(await session.scalars(select(ShopItem)))
    assert {item.category for item in items} == set(Category)
    for item in items:
        designs.check(Category(item.category), item.value)


async def test_a_bookplate_is_bought_worn_and_shown_to_others(world: World) -> None:
    author = await publish_profile(world, "Марта Вітер", "marta@example.com")
    me = (await world.client.get(f"{API}/me")).json()
    await give(world, me["id"], 500)
    plate = (await shop(world.client))["bookplate-quill"]
    assert (await wear(world.client, bookplate="bookplate-quill")).status_code == 403
    assert (await buy(world.client, plate)).json()["charged"] == plate["price"]
    assert (await wear(world.client, bookplate="bookplate-quill")).status_code == 200
    async with world.other_client() as visitor:
        page = (await visitor.get(f"{API}/authors/{author}")).json()
    assert page["appearance"] == {"bookplate": "bookplate-quill"}


def test_a_second_colour_must_be_as_readable_as_the_first() -> None:
    accent = {"light": "#b3261e", "dark": "#ffb26b"}
    designs.check(Category.ACCENT, {**accent, "light_second": "#8e24aa", "dark_second": "#ff8fc0"})
    for second in ({"light_second": "#8e24aa"}, {"light_second": "#ffff00", "dark_second": "#ff8fc0"}):
        with pytest.raises(Invalid):
            designs.check(Category.ACCENT, {**accent, **second})


async def test_a_new_account_is_welcomed_once_and_the_daily_visit_pays_once(world: World) -> None:
    await world.register("lesia@example.com")
    assert await balance(world.client) == 100

    first = await world.client.post(f"{API}/me/rewards/daily")
    again = await world.client.post(f"{API}/me/rewards/daily")
    assert first.json() == {"paid": 10} and again.json() == {"paid": 0}
    assert await balance(world.client) == 110

    history = (await world.client.get(f"{API}/me/wallet/transactions")).json()
    assert [row["reason"] for row in history["items"]] == ["daily", "welcome"]
    assert history["items"][0]["balance_after"] == 110


async def test_buying_takes_the_server_price_and_happens_once(world: World) -> None:
    await world.register("lesia@example.com")
    badge = (await shop(world.client))["cover-waves"]
    assert badge["owned"] is False and badge["price"] == 200

    poor = await buy(world.client, badge)
    assert poor.status_code == 409 and poor.json()["error"]["code"] == "insufficient_funds"
    assert (await shop(world.client))["cover-waves"]["owned"] is False

    me = (await world.client.get(f"{API}/me")).json()
    await give(world, me["id"], 200)
    cheaper = await buy(world.client, badge, price=1)
    assert cheaper.status_code == 409 and cheaper.json()["error"]["code"] == "price_changed"

    bought = await buy(world.client, badge)
    repeated = await buy(world.client, badge)
    assert bought.json() == {"balance": 100, "charged": 200}
    assert repeated.json() == {"balance": 100, "charged": 0}
    assert (await shop(world.client))["cover-waves"]["owned"] is True


async def test_parallel_purchases_cannot_spend_the_same_sparks(world: World) -> None:
    await world.register("lesia@example.com")
    me = (await world.client.get(f"{API}/me")).json()
    await give(world, me["id"], 200)  # 300: enough for one of the two
    items = await shop(world.client)
    first, second = items["cover-stars"], items["frame-gradient"]

    answers = await asyncio.gather(buy(world.client, first), buy(world.client, second))
    assert sorted(answer.status_code for answer in answers) == [200, 409]
    assert await balance(world.client) == 0

    # The same item asked for twice at once is charged once.
    await give(world, me["id"], 200)
    quill = items["cover-waves"]
    twice = await asyncio.gather(buy(world.client, quill), buy(world.client, quill))
    assert sorted(answer.json()["charged"] for answer in twice) == [0, 200]
    assert await balance(world.client) == 0


async def test_only_owned_items_can_be_worn_and_others_see_the_public_ones(world: World) -> None:
    author = await publish_profile(world, "Марта Вітер", "marta@example.com")
    refused = await wear(world.client, cover="cover-waves", frame="frame-ring")
    assert refused.status_code == 403
    assert (await world.client.get(f"{API}/me")).json()["appearance"] == {}

    items = await shop(world.client)
    exclusive = await buy(world.client, items["frame-readers"])
    assert exclusive.status_code == 403 and exclusive.json()["error"]["code"] == "exclusive"

    me = (await world.client.get(f"{API}/me")).json()
    await give(world, me["id"], 500)
    await buy(world.client, items["cover-waves"])
    worn = await wear(world.client, cover="cover-waves", theme="theme-parchment", frame="frame-ring")
    assert worn.status_code == 200, worn.text
    assert (await wear(world.client, frame="cover-waves")).status_code == 404

    async with world.other_client() as visitor:
        page = (await visitor.get(f"{API}/authors/{author}")).json()
        assert page["appearance"] == {"cover": "cover-waves", "frame": "frame-ring"}
        listed = {design["slug"] for design in (await visitor.get(f"{API}/shop/designs")).json()}
        assert "cover-waves" in listed
        assert (await visitor.get(f"{API}/shop")).status_code == 401

    await wear(world.client, cover=None)
    assert "cover" not in (await world.client.get(f"{API}/me")).json()["appearance"]
    assert (await world.client.delete(f"{API}/me/appearance")).json() == {"appearance": {}}
    assert (await shop(world.client))["cover-waves"]["owned"] is True


async def test_likes_pay_the_author_once_per_reader(world: World) -> None:
    await publish_profile(world, "Марта Вітер", "marta@example.com")
    body = {"body": "Довший рядок про зиму й тишу", "topic": "Поезія"}
    post = (await world.client.post(f"{API}/posts", json=body)).json()
    before = await balance(world.client)  # welcome and the comment
    assert before == 103

    await world.client.put(f"{API}/posts/{post['id']}/like")  # own like pays nothing
    async with world.other_client() as reader:
        await world.register("lesia@example.com", client=reader)
        for _ in range(3):
            await reader.put(f"{API}/posts/{post['id']}/like")
            await reader.delete(f"{API}/posts/{post['id']}/like")
    assert await balance(world.client) == before + 2


async def test_daily_limits_stop_repeating_an_action(world: World) -> None:
    await world.register("lesia@example.com")
    for number in range(8):
        body = {"body": f"Достатньо довгий коментар номер {number}", "topic": "Проза"}
        assert (await world.client.post(f"{API}/posts", json=body)).status_code == 201
    assert await balance(world.client) == 100 + 5 * 3


async def test_an_achievement_is_checked_and_paid_once(world: World) -> None:
    await world.register("lesia@example.com")
    url = f"{API}/me/rewards/achievements/open_profile"
    early = await world.client.post(url)
    assert early.status_code == 409 and early.json()["error"]["code"] == "not_reached"

    await world.client.patch(f"{API}/me", json={"is_public": True})
    first, second = await asyncio.gather(world.client.post(url), world.client.post(url))
    assert sorted([first.json()["paid"], second.json()["paid"]]) == [0, 30]

    state = (await world.client.get(f"{API}/me/rewards")).json()
    done = {item["code"]: item for item in state["achievements"]}
    assert done["open_profile"]["claimed"] is True and done["bio"]["claimed"] is False
    assert (await world.client.post(f"{API}/me/rewards/achievements/nothing")).status_code == 404


def test_the_lottery_odds_add_up_and_cover_every_roll() -> None:
    assert sum(prize.weight for prize in rewards.PRIZES) == 1000
    assert rewards.draw_prize(0).code == "spark3"
    assert rewards.draw_prize(999).code == "jackpot"


async def test_the_lottery_is_drawn_once_a_day(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    await world.register("lesia@example.com")
    monkeypatch.setattr("secrets.randbelow", lambda _: 999)
    first = (await world.client.post(f"{API}/me/rewards/lottery")).json()
    assert first == {"code": "jackpot", "amount": 300, "item_name": None}
    monkeypatch.setattr("secrets.randbelow", lambda _: 0)
    assert (await world.client.post(f"{API}/me/rewards/lottery")).json() == first
    assert await balance(world.client) == 400
    assert "badge-clover" not in await shop(world.client)
    state = (await world.client.get(f"{API}/me/rewards")).json()
    assert state["lottery"]["available"] is False and state["lottery"]["won"] == first


def test_the_letter_odds_add_up_and_every_letter_pays() -> None:
    assert sum(prize.weight for prize in rewards.LETTERS) == 1000
    assert all(prize.amount > 0 for prize in rewards.LETTERS)
    assert rewards.letter_prize(0).code == "letter2"
    assert rewards.letter_prize(999).code == "letter_gold"


async def test_one_letter_is_opened_a_day_whichever_envelope_is_asked_for(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    await world.register("lesia@example.com")
    before = (await world.client.get(f"{API}/me/rewards")).json()["letters"]
    assert before["available"] is True and before["opened"] is None
    start = await balance(world.client)
    url = f"{API}/me/rewards/letter"
    assert (await world.client.post(url, json={"envelope": 9})).status_code == 422

    monkeypatch.setattr("secrets.randbelow", lambda limit: 999 if limit == 1000 else 0)
    first = (await world.client.post(url, json={"envelope": 4})).json()
    assert first["envelope"] == 4 and first["code"] == "letter_gold" and first["amount"] == 200
    assert first["item_name"] is not None
    # Another envelope the same day: the same letter, nothing paid twice.
    monkeypatch.setattr("secrets.randbelow", lambda _: 0)
    assert (await world.client.post(url, json={"envelope": 7})).json() == first
    paid = await balance(world.client) - start
    after = (await world.client.get(f"{API}/me/rewards")).json()["letters"]
    assert after["available"] is False and after["opened"] == first
    assert paid >= 200


def test_the_wheel_odds_add_up_and_give_back_less_than_a_spin_costs_on_average() -> None:
    assert sum(prize.weight for prize in rewards.WHEEL) == 1000
    assert sum(prize.weight * prize.amount for prize in rewards.WHEEL) / 1000 <= rewards.WHEEL_COST
    assert rewards.WHEEL[rewards.wheel_segment(0)].code == "wheel10"
    assert rewards.WHEEL[rewards.wheel_segment(999)].code == "wheel50"


async def test_a_spin_of_the_wheel_is_paid_once_and_its_jackpot_gives_an_item(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    await world.register("lesia@example.com")
    await world.client.post(f"{API}/me/rewards/daily")
    start = await balance(world.client)
    jackpot = next(at for at, prize in enumerate(rewards.WHEEL) if prize.code == "wheel_jackpot")
    before = sum(prize.weight for prize in rewards.WHEEL[:jackpot])
    monkeypatch.setattr("secrets.randbelow", lambda limit: before if limit == 1000 else 0)
    body = {"request_id": str(uuid.uuid4())}
    first = (await world.client.post(f"{API}/me/rewards/wheel", json=body)).json()
    assert first["code"] == "wheel_jackpot" and first["segment"] == jackpot and first["amount"] == 500
    assert first["item_name"] is not None
    assert first["balance"] == start - rewards.WHEEL_COST + 500
    # The same request again: the same result, nothing charged twice.
    assert (await world.client.post(f"{API}/me/rewards/wheel", json=body)).json() == first
    assert await balance(world.client) == first["balance"]

    monkeypatch.setattr("secrets.randbelow", lambda _: 700)
    nothing = (
        await world.client.post(f"{API}/me/rewards/wheel", json={"request_id": str(uuid.uuid4())})
    ).json()
    assert nothing["code"] == "wheel_none" and nothing["amount"] == 0
    assert nothing["balance"] == first["balance"] - rewards.WHEEL_COST
    state = (await world.client.get(f"{API}/me/rewards")).json()
    assert state["wheel"]["spins_today"] == 2 and state["wheel"]["cost"] == rewards.WHEEL_COST


async def test_the_wheel_needs_sparks_and_stops_at_the_daily_limit(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = await world.register("lesia@example.com")
    await give(world, user["id"], -await balance(world.client))
    spin = {"request_id": str(uuid.uuid4())}
    poor = await world.client.post(f"{API}/me/rewards/wheel", json=spin)
    assert poor.status_code == 409 and poor.json()["error"]["code"] == "insufficient_funds"
    await give(world, user["id"], 10_000)
    monkeypatch.setattr("secrets.randbelow", lambda _: 0)
    for _ in range(rewards.WHEEL_DAILY_LIMIT):
        response = await world.client.post(f"{API}/me/rewards/wheel", json={"request_id": str(uuid.uuid4())})
        assert response.status_code == 200
    limit = await world.client.post(f"{API}/me/rewards/wheel", json={"request_id": str(uuid.uuid4())})
    assert limit.status_code == 409 and limit.json()["error"]["code"] == "wheel_limit"


async def test_administration_of_sparks_and_items_is_guarded_and_audited(world: World) -> None:
    admin = await world.register("admin@example.com", alias="Адмін")
    async with world.other_client() as reader:
        user = await world.register("lesia@example.com", client=reader)
        adjust = f"{API}/admin/wallet/{user['id']}/adjustments"
        body = {"amount": 500, "note": "Приз за конкурс", "request_id": str(uuid.uuid4())}
        assert (await reader.post(adjust, json=body)).status_code == 403
        assert (await reader.get(f"{API}/admin/shop/items")).status_code == 403

        await world.grant(admin["id"], Role.ADMINISTRATOR)
        assert (await world.client.post(adjust, json=body)).status_code == 200
        assert (await world.client.post(adjust, json=body)).status_code == 200  # repeated, applied once
        assert await balance(reader) == 600

        too_much = {"amount": -10_000, "note": "Забрати все", "request_id": str(uuid.uuid4())}
        assert (await world.client.post(adjust, json=too_much)).status_code == 409
        take = {"amount": -100, "note": "Помилкове нарахування", "request_id": str(uuid.uuid4())}
        assert (await world.client.post(adjust, json=take)).json()["balance_after"] == 500
        own = f"{API}/admin/wallet/{admin['id']}/adjustments"
        assert (await world.client.post(own, json=body)).status_code == 403

        slug = f"frame-test-{uuid.uuid4().hex[:8]}"
        item = {
            "slug": slug,
            "category": "frame",
            "name": "Тестовий",
            "access": "paid",
            "price": 50,
            "value": {"style": "ring", "colours": ["#112233"]},
        }
        created = await world.client.post(f"{API}/admin/shop/items", json=item)
        assert created.status_code == 201, created.text
        url = f"{API}/admin/shop/items/{created.json()['id']}"
        unsafe = {**item, "slug": f"{slug}-2", "value": {"style": "url(x)", "colours": ["#112233"]}}
        assert (await world.client.post(f"{API}/admin/shop/items", json=unsafe)).status_code == 422
        free_with_price = await world.client.patch(url, json={"access": "free"})
        assert free_with_price.status_code == 422

        assert (await world.client.put(f"{url}/preview", content=b"<svg/>")).status_code == 422
        preview = await world.client.put(f"{url}/preview", content=PNG)
        assert preview.status_code == 200, preview.text
        picture = await reader.get(preview.json()["preview_url"])
        assert picture.content == PNG and picture.headers["content-type"] == "image/png"

        assert (await world.client.patch(url, json={"price": 80})).json()["price"] == 80
        assert (await world.client.patch(url, json={"is_active": False})).status_code == 200
        refused = await buy(reader, created.json(), price=80)
        assert refused.status_code == 409 and refused.json()["error"]["code"] == "not_on_sale"
        assert slug not in await shop(reader)

        granted = await world.client.post(f"{url}/grants", json={"user_id": user["id"]})
        assert granted.status_code == 204
        assert (await shop(reader))[slug]["owned"] is True

        rows = (await world.client.get(f"{API}/admin/wallet/transactions?user_id={user['id']}")).json()
        assert [row["kind"] for row in rows["items"]][:2] == ["admin_deduct", "admin_grant"]

    log = (await world.client.get(f"{API}/admin/audit", params={"limit": 100})).json()
    actions = [entry["action"] for entry in log["items"]]
    for action in (
        "wallet.grant",
        "wallet.deduct",
        "shop.item_create",
        "shop.item_update",
        "shop.item_preview",
        "shop.item_grant",
    ):
        assert action in actions
    assert actions.count("wallet.grant") == 1
