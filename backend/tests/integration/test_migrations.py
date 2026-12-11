from alembic import command
from alembic.config import Config


def test_migrations_match_the_models(migrated: None, alembic_config: Config) -> None:
    command.check(alembic_config)


def test_every_migration_can_be_reversed(migrated: None, alembic_config: Config) -> None:
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")
    command.check(alembic_config)
