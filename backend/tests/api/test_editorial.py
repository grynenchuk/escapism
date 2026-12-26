"""The editors' notes and versions, and what administrators are told of the server."""

import logging
import shutil
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from redis import Redis as SyncRedis

from app.modules.system import alerts, errorlog
from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_posts import code
from tests.api.test_showcase import publish


async def staff(world: World, client: httpx.AsyncClient, address: str, alias: str, role: Role) -> None:
    me = await person(world, client, address, alias)
    await world.grant(me["id"], role)


async def kinds(client: httpx.AsyncClient) -> list[str]:
    return [row["kind"] for row in (await client.get(f"{API}/notifications")).json()]


async def test_editors_work_with_a_text_only_as_far_as_its_author_allows(world: World) -> None:
    async with world.other_client() as author, world.other_client() as editor:
        await person(world, author, "writer@example.com", "Ліна")
        await staff(world, editor, "editor@example.com", "Редактор", Role.EDITOR)
        closed = (await publish(author, "Закритий"))["slug"]
        url = f"{API}/works/{closed}/editorial"

        assert (await editor.get(url)).json()["can_edit"] is False
        refused = await editor.post(f"{url}/notes", json={"body": "Зауваження"})
        assert code(refused) == (403, "not_open")
        assert await kinds(editor) == []

        assert (await author.patch(f"{API}/me", json={"editorial_ok": True})).json()["editorial_ok"]
        slug = (await publish(author, "Відкритий"))["slug"]
        url = f"{API}/works/{slug}/editorial"
        assert await kinds(editor) == ["editorial_new"]

        note = {"quote": "Рядок", "body": "Гарний початок"}
        assert (await editor.post(f"{url}/notes", json=note)).status_code == 204
        assert (await world.client.get(url)).json()["notes"][0]["body"] == "Гарний початок"
        assert (await author.post(f"{url}/notes", json=note)).status_code == 403

        version = {"body": "Новий рядок", "comment": "Так тепліше"}
        assert (await editor.put(f"{url}/proposal", json=version)).status_code == 204
        assert (await world.client.get(url)).json()["proposal"] is None
        proposal = (await author.get(url)).json()["proposal"]
        assert proposal["body"] == "Новий рядок" and proposal["stale"] is False
        assert set(await kinds(author)) >= {"editorial_note", "editorial_proposal"}

        decide = f"{url}/proposal/{proposal['id']}"
        assert (await editor.post(decide, json={"accept": True})).status_code == 404
        assert (await author.post(decide, json={"accept": True})).status_code == 204
        assert (await author.get(f"{API}/works/{slug}")).json()["body"] == "Новий рядок"
        assert (await author.get(url)).json()["proposal"] is None


async def test_administrators_are_told_once_and_again_on_recovery(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    free = {"free": 5}
    monkeypatch.setattr(
        shutil, "disk_usage", lambda _: SimpleNamespace(total=100, used=100 - free["free"], free=free["free"])
    )
    async with world.other_client() as admin:
        await staff(world, admin, "root@example.com", "Адмін", Role.ADMINISTRATOR)
        redis = world.api.state.redis
        await alerts.beat(redis)

        async def watch() -> list[dict[str, Any]]:
            async with world.database.session() as session:
                await alerts.watch(session, redis, Path("."))
            rows = (await admin.get(f"{API}/notifications")).json()
            return [row for row in rows if row["kind"] == "system_alert"]

        first = await watch()
        assert [row["subject"] for row in first] == ["Місце на диску"]
        assert len(await watch()) == 1
        free["free"] = 90
        assert "Місце на диску: відновлено" in [row["subject"] for row in await watch()]

        state = (await admin.get(f"{API}/admin/system")).json()
        assert {check["code"]: check["level"] for check in state["checks"]}["disk"] == "ok"


async def test_server_errors_are_gathered_without_personal_data(world: World) -> None:
    async with world.other_client() as admin:
        await staff(world, admin, "root@example.com", "Адмін", Role.ADMINISTRATOR)
        client = SyncRedis.from_url(world.settings.redis_url)
        handler = errorlog.ErrorLog(client)
        logger = logging.getLogger("tests.errorlog")
        logger.addHandler(handler)
        try:
            for number in (1, 2):
                logger.error("mail %s to reader@example.com failed", number)
        finally:
            logger.removeHandler(handler)
            client.close()

        [row] = (await admin.get(f"{API}/admin/system")).json()["errors"]
        assert row["times"] == 2 and "example.com" not in row["message"]
        assert (await admin.delete(f"{API}/admin/system/errors")).status_code == 204
        assert (await admin.get(f"{API}/admin/system")).json()["errors"] == []
