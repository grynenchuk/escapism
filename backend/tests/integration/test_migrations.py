import psycopg
from alembic import command
from alembic.config import Config
from sqlalchemy import make_url

from app.core.config import Settings


def test_migrations_match_the_models(migrated: None, alembic_config: Config) -> None:
    command.check(alembic_config)


def test_every_migration_can_be_reversed(migrated: None, alembic_config: Config) -> None:
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")
    command.check(alembic_config)


def test_the_monobank_jar_is_added_once(settings: Settings, migrated: None, alembic_config: Config) -> None:
    url = make_url(settings.database_url).set(drivername="postgresql").render_as_string(hide_password=False)
    jar = "https://send.monobank.ua/jar/7MmEGyV1Ar"
    with psycopg.connect(url, autocommit=True) as connection:
        connection.execute("truncate app.support_methods")
        command.downgrade(alembic_config, "0094")
        command.upgrade(alembic_config, "head")
        added = connection.execute("select name, url, hidden from app.support_methods").fetchall()
        assert added == [("Банка Monobank", jar, False)]
        # One that an administrator has added already stays as it was written.
        command.downgrade(alembic_config, "0094")
        connection.execute(
            "insert into app.support_methods (id, position, name, url) "
            "values (gen_random_uuid(), 0, 'Наша банка', %s)",
            [jar],
        )
        command.upgrade(alembic_config, "head")
        kept = connection.execute("select name from app.support_methods").fetchall()
        assert kept == [("Наша банка",)]
