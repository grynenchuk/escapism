"""Copies of the database made from the administration."""

from pathlib import Path

from app.modules.users.models import Role
from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_posts import code

BACKUPS = f"{API}/admin/backups"


def _files(directory: Path) -> list[Path]:
    return list(directory.iterdir())


async def test_only_the_highest_role_makes_takes_and_removes_a_copy(world: World, tmp_path: Path) -> None:
    world.settings.backup_dir = tmp_path
    async with world.other_client() as admin, world.other_client() as owner:
        for client, address, role in (
            (admin, "admin@example.com", Role.ADMINISTRATOR),
            (owner, "owner@example.com", Role.SUPER_ADMINISTRATOR),
        ):
            me = await person(world, client, address, "Команда")
            await world.grant(me["id"], role)

        assert code(await admin.get(BACKUPS)) == (403, "forbidden")
        assert code(await admin.post(BACKUPS)) == (403, "forbidden")

        made = await owner.post(BACKUPS)
        assert made.status_code == 201, made.text
        name = made.json()["name"]
        assert [row["name"] for row in (await owner.get(BACKUPS)).json()] == [name]
        assert (await admin.get(f"{BACKUPS}/{name}")).status_code == 403

        taken = await owner.get(f"{BACKUPS}/{name}")
        assert taken.content.startswith(b"PGDMP") and name in taken.headers["content-disposition"]
        assert (await owner.get(f"{BACKUPS}/..%2F..%2Fetc%2Fpasswd")).status_code == 404
        assert (await owner.get(f"{BACKUPS}/notes.txt")).status_code == 404

        assert (await owner.delete(f"{BACKUPS}/{name}")).status_code == 204
        assert (await owner.get(BACKUPS)).json() == []
    assert _files(tmp_path) == []
