"""The test accounts: one per role, repeatable, and never outside a local site."""

import pytest
from sqlalchemy import func, select

from app.core.config import Environment
from app.core.errors import Forbidden
from app.modules.users import seed
from app.modules.users.models import Role, User
from tests.api.conftest import World


def test_every_role_has_an_account_and_every_account_its_own_password() -> None:
    accounts = seed.accounts()
    # Extra accounts, such as a second reader, are welcome.
    assert {role.value for role in Role} <= {account.key for account in accounts}
    for field in ("email", "slug", "password"):
        assert len({getattr(account, field) for account in accounts}) == len(accounts)


async def test_seeding_twice_creates_each_account_once_and_all_can_sign_in(world: World) -> None:
    async with world.database.session() as session:
        first = await seed.seed(session, world.settings)
    async with world.database.session() as session:
        second = await seed.seed(session, world.settings)
        total = await session.scalar(select(func.count()).select_from(User))
        hashes = (await session.scalars(select(User.password_hash))).all()

    assert all(new for _, new in first) and not any(new for _, new in second)
    assert total == len(first)
    assert all(stored is not None and stored.startswith("$argon2id$") for stored in hashes)

    for account, _ in first:
        async with world.other_client() as client:
            body = {"email": account.email, "password": account.password}
            me = (await client.post("/api/v1/auth/login", json=body)).json()
        assert set(me["roles"]) == account.roles, account.key
        assert (me["slug"], me["email_verified"]) == (account.slug, True)


@pytest.mark.parametrize(
    "change",
    [
        {"environment": Environment.PRODUCTION},
        {"environment": Environment.DEVELOPMENT, "site_url": "https://escapism.top"},
    ],
)
async def test_seeding_is_refused_on_anything_but_a_local_site(
    world: World, change: dict[str, object]
) -> None:
    async with world.database.session() as session:
        with pytest.raises(Forbidden):
            await seed.seed(session, world.settings.model_copy(update=change))
        assert await session.scalar(select(func.count()).select_from(User)) == 0
