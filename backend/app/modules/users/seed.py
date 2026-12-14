"""Test accounts, one per role, for a developer's own computer. Listed in docs/TEST_ACCOUNTS.md.

Accounts are made by the same service functions as real ones, so they get hashed passwords, consents and
audit entries. Running it again creates nothing new and puts the listed accounts back as described.

The passwords are public, so this refuses to run anywhere but a local development or test site.
"""

import json
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import Environment, Settings
from app.core.errors import Forbidden
from app.modules.users import service
from app.modules.users.models import Role

FILE = Path(__file__).with_name("test_accounts.json")
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


@dataclass(frozen=True)
class TestAccount:
    key: str
    email: str
    slug: str
    alias: str
    password: str
    roles: frozenset[Role]
    public: bool


def accounts() -> list[TestAccount]:
    return [
        TestAccount(**{**item, "roles": frozenset(Role(role) for role in item["roles"])})
        for item in json.loads(FILE.read_text(encoding="utf-8"))
    ]


def require_local(settings: Settings) -> None:
    """Both must hold: a server mistakenly set to "development" still has a public address."""
    host = urlsplit(settings.site_url).hostname or ""
    local = host in LOCAL_HOSTS or host.endswith((".localhost", ".test"))
    if settings.environment is Environment.PRODUCTION or not local:
        raise Forbidden("Тестові облікові записи створюються лише в локальному середовищі.", "not_local")


async def seed(session: AsyncSession, settings: Settings) -> list[tuple[TestAccount, bool]]:
    """Returns each account with whether it was new."""
    require_local(settings)
    done = []
    for account in accounts():
        user = await service.by_email(session, account.email)
        new = user is None
        if user is None:
            password_hash = await security.hash_password(account.password)
            user = await service.create(
                session, account.email, account.alias, password_hash=password_hash, verified=True
            )
        elif not await security.verify_password(account.password, user.password_hash):
            service.set_password_hash(user, await security.hash_password(account.password))
        await service.provision(session, user, account.slug, set(account.roles), public=account.public)
        done.append((account, new))
    return done
