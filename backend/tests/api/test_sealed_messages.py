"""Private messages are not kept as typed."""

from sqlalchemy import text

from app.infrastructure.sealed import SEALED, opened, seal
from tests.api.conftest import World
from tests.api.test_communities import API, person


async def test_a_private_message_is_kept_encrypted_and_read_as_written(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    async with world.other_client() as reader:
        other = await person(world, reader, "lesia@example.com", "Леся")
        opened_at = await world.client.post(f"{API}/conversations", json={"slug": other["slug"]})
        assert opened_at.is_success, opened_at.text
        url = f"{API}/conversations/{opened_at.json()['id']}/messages"
        secret = "Таємниця 🌿" * 180  # long, and four bytes to a sign in places
        sent = await world.client.post(url, json={"body": secret[:2000]})
        assert sent.is_success, sent.text
        assert (await reader.get(url)).json()[-1]["body"] == secret[:2000]
    async with world.database.session() as session:
        [kept] = (await session.execute(text("select body from app.messages"))).scalars().all()
    assert kept.startswith(SEALED) and "Таємниця" not in kept


def test_what_was_written_before_is_read_as_it_is() -> None:
    assert opened("Привіт") == "Привіт"
    assert seal("") == ""
    assert opened(seal("enc1:не шифр")) == "enc1:не шифр"
