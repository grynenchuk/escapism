"""Contests: editors run them, authors enter their own works, results are named once."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.core import security
from app.modules.contests.models import Contest
from app.modules.users import service as users
from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_publishing import API, author, new_work


async def test_a_contest_runs_from_entries_to_results(world: World) -> None:
    await author(world)
    work = await new_work(world, "post", "На конкурс")
    slug = (await world.client.post(f"{API}/manage/works/{work['id']}/publish")).json()["slug"]
    me = (await world.client.get(f"{API}/me")).json()

    closes = (datetime.now(UTC) + timedelta(days=3)).isoformat()
    body = {"title": "Зимовий", "conditions": "Один твір.", "prize": 100, "closes_at": closes}
    assert (await world.client.post(f"{API}/contests", json=body)).status_code == 403

    async with world.other_client() as staff:
        editor = {"email": "chief@example.com", "password": "A-long-passphrase-for-tests-1"}
        async with world.database.session() as session:
            user = await users.create(session, editor["email"], "Редакція", password_hash=None, verified=True)
            await users.provision(session, user, "chief", {Role.SUPER_ADMINISTRATOR}, public=True)
            users.set_password_hash(user, await security.hash_password(editor["password"]))
            await session.commit()
        await staff.post(f"{API}/auth/login", json=editor)
        created = await staff.post(f"{API}/contests", json=body)
        assert created.status_code == 201, created.text
        contest = created.json()["id"]

        entered = await world.client.put(f"{API}/contests/{contest}/entry", json={"work_slug": slug})
        assert entered.status_code == 200, entered.text
        assert [(e["mine"], e["place"]) for e in entered.json()["entries"]] == [(True, None)]
        entry = entered.json()["entries"][0]["id"]

        results = f"{API}/contests/{contest}/results"
        # Not while works are still coming in.
        assert (await staff.post(results, json={"places": [entry]})).status_code == 409
        async with world.database.session() as session:
            await session.execute(update(Contest).values(closes_at=datetime.now(UTC)))
            await session.commit()
        assert (await world.client.delete(f"{API}/contests/{contest}/entry")).status_code == 409
        assert (await world.client.post(results, json={"places": [entry]})).status_code == 403

        mark = f"{API}/contests/{contest}/entries/{entry}/score"
        vote = f"{API}/contests/{contest}/vote"
        assert (await world.client.put(mark, json={"score": 10})).status_code == 403
        assert (await world.client.put(vote, json={"entry_id": entry})).status_code == 403
        assert (await staff.put(f"{API}/contests/{contest}/judges/{me['slug']}")).status_code == 409
        assert (await staff.put(mark, json={"score": 9})).status_code == 403
        assert (await staff.put(f"{API}/contests/{contest}/judges/chief")).status_code == 200
        assert (await staff.put(mark, json={"score": 7})).json()["entries"][0]["my_score"] == 7
        assert (await staff.put(mark, json={"score": 9})).json()["entries"][0]["score"] == 9.0
        assert (await staff.put(vote, json={"entry_id": entry})).status_code == 403

        async with world.other_client() as reader:
            fan = {"email": "fan@example.com", "password": "A-long-passphrase-for-tests-2"}
            async with world.database.session() as session:
                user = await users.create(session, fan["email"], "Читач", password_hash=None, verified=True)
                users.set_password_hash(user, await security.hash_password(fan["password"]))
                await session.commit()
            await reader.post(f"{API}/auth/login", json=fan)
            voted = await reader.put(vote, json={"entry_id": entry})
            assert voted.status_code == 200, voted.text
            seen = voted.json()["entries"][0]
            # Nobody outside the organisers sees the tally before the results.
            assert (seen["my_vote"], seen["votes"], seen["score"]) == (True, None, None)

        before = (await world.client.get(f"{API}/me/wallet")).json()["balance"]
        done = await staff.post(results, json={"places": [entry]})
        assert done.status_code == 200, done.text
        assert (done.json()["stage"], done.json()["entries"][0]["place"]) == ("completed", 1)
        assert (await staff.post(results, json={"places": [entry]})).status_code == 409

    assert (await world.client.get(f"{API}/me/wallet")).json()["balance"] == before + 100
    async with world.other_client() as guest:
        listed = (await guest.get(f"{API}/contests")).json()
        first = listed[0]["entries"][0]
        assert (first["author"]["slug"], first["score"], first["votes"]) == (me["slug"], 9.0, 1)
        assert [judge["slug"] for judge in listed[0]["judges"]] == ["chief"]
