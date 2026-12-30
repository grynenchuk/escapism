"""Uploaded pictures: who may read and remove one, what is kept and what is thrown away."""

import struct
import uuid
from datetime import UTC, datetime, timedelta

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import func, make_url, select, update

from app.core.config import Settings
from app.core.images import image_size
from app.infrastructure.database import Base
from app.modules.media import router as media_router
from app.modules.media import service as media_service
from app.modules.media.models import Media, MediaBlob
from app.modules.stories import router as stories_router
from app.workers.handlers import HANDLERS, MEDIA_REFERENCES
from tests.api.conftest import World
from tests.api.test_communities import API, PNG, community, person

PNG_HEADERS = {"Content-Type": "image/png"}
SIZED = b"\x89PNG\r\n\x1a\n" + struct.pack(">I4sII", 13, b"IHDR", 640, 480) + b"\x08\x02\x00\x00\x00"


async def stored(world: World) -> tuple[int, int]:
    async with world.database.session() as session:
        media = await session.scalar(select(func.count()).select_from(Media))
        blobs = await session.scalar(select(func.count()).select_from(MediaBlob))
    return media or 0, blobs or 0


@pytest.mark.parametrize(
    ("data", "size"),
    [
        (SIZED, (640, 480)),
        (b"\xff\xd8\xff\xe0\x00\x04ab\xff\xc0\x00\x11\x08\x01\xe0\x02\x80\x03", (640, 480)),
        (b"RIFF\0\0\0\0WEBPVP8X\x0a\0\0\0\0\0\0\0\x7f\x02\0\xdf\x01\0", (640, 480)),
        (b"RIFF\0\0\0\0WEBPVP8 \0\0\0\0\0\0\0\x9d\x01\x2a\x80\x02\xe0\x01", (640, 480)),
        (PNG, None),
        (b"\xff\xd8\xff", None),
    ],
)
def test_the_size_is_read_from_the_header(data: bytes, size: tuple[int, int] | None) -> None:
    assert image_size(data) == size


async def test_an_upload_is_its_owners_alone_until_something_shows_it(world: World) -> None:
    async with world.other_client() as visitor, world.other_client() as other:
        refused = await visitor.post(f"{API}/media", content=SIZED, headers=PNG_HEADERS)
        assert refused.status_code == 401
        await person(world, world.client, "a@example.com", "Ада")
        await person(world, other, "b@example.com", "Боян")
        lying = await world.client.post(f"{API}/media", content=b"<svg/>", headers=PNG_HEADERS)
        assert lying.status_code == 422
        large = await world.client.post(f"{API}/media", content=PNG + b"0" * 925_000, headers=PNG_HEADERS)
        assert large.status_code == 422

        made = (await world.client.post(f"{API}/media", content=SIZED, headers=PNG_HEADERS)).json()
        assert (made["width"], made["height"], made["size"]) == (640, 480, len(SIZED))
        for url in (made["url"], made["thumb_url"]):
            served = await world.client.get(url)
            assert served.content == SIZED and served.headers["content-type"] == "image/png"
            assert (await other.get(url)).status_code == 404
            assert (await visitor.get(url)).status_code == 404
        assert (await other.delete(made["url"])).status_code == 404
        assert (await world.client.delete(made["url"])).status_code == 204
        assert await stored(world) == (0, 0)


async def test_uploads_are_limited_by_the_day(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(media_service, "DAILY_UPLOADS", 2)
    await person(world, world.client, "a@example.com", "Ада")
    codes = [
        (await world.client.post(f"{API}/media", content=PNG, headers=PNG_HEADERS)).status_code
        for _ in range(3)
    ]
    assert codes == [201, 201, 409]


async def test_replaced_pictures_go_at_once_and_orphans_after_a_day(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    slug = (await community(world.client))["slug"]
    cover = f"{API}/communities/{slug}/images/cover"
    for body in (PNG, SIZED):
        assert (await world.client.post(cover, content=body, headers=PNG_HEADERS)).status_code == 201
    assert await stored(world) == (1, 1)
    assert (await world.client.get(cover)).content == SIZED
    loose = (await world.client.post(f"{API}/media", content=PNG, headers=PNG_HEADERS)).json()

    async def clean() -> str | None:
        async with world.database.session() as session:
            summary = await HANDLERS["media.cleanup"](session, {})
            await session.commit()
        return summary

    assert await clean() == "removed: 0"  # too new
    async with world.database.session() as session:
        await session.execute(update(Media).values(created_at=datetime.now(UTC) - timedelta(days=2)))
        await session.commit()
    assert await clean() == "removed: 1"
    assert (await world.client.get(loose["url"])).status_code == 404
    assert (await world.client.get(cover)).status_code == 200

    # Deleting the community leaves its picture to the next clean-up.
    assert (await world.client.delete(f"{API}/communities/{slug}")).status_code == 204
    assert await clean() == "removed: 1"
    assert await stored(world) == (0, 0)


def test_the_clean_up_knows_every_reference_to_a_picture() -> None:
    """One it did not know about would be refused by the database, and would stop the clean-up."""
    pointing = {
        (table.name, key.parent.name)
        for table in Base.metadata.tables.values()
        for key in table.foreign_keys
        if key.column.table is Base.metadata.tables["app.media"]
    }
    assert pointing == {(column.class_.__tablename__, column.key) for column in MEDIA_REFERENCES}


def test_pictures_stored_before_the_shared_store_move_into_it_and_back(
    settings: Settings, migrated: None, alembic_config: Config
) -> None:
    url = make_url(settings.database_url).set(drivername="postgresql")
    owner, group, picture = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    command.downgrade(alembic_config, "0016")
    try:
        with psycopg.connect(url.render_as_string(hide_password=False), autocommit=True) as connection:
            connection.execute(
                "insert into app.users (id, email, status) values (%s, 'old@example.com', 'active')", [owner]
            )
            connection.execute(
                "insert into app.communities (id, slug, name, owner_id) values (%s, 'old', 'Old', %s)",
                [group, owner],
            )
            connection.execute(
                "insert into app.community_images (id, community_id, kind, content_type, data) "
                "values (%s, %s, 'cover', 'image/png', %s)",
                [picture, group, PNG],
            )
            command.upgrade(alembic_config, "head")
            moved = connection.execute(
                "select i.media_id, m.purpose, m.size, b.data from app.community_images i "
                "join app.media m on m.id = i.media_id join app.media_blobs b on b.key = m.storage_key"
            ).fetchall()
            assert moved == [(picture, "community_cover", len(PNG), PNG)]
            command.downgrade(alembic_config, "0016")
            back = connection.execute("select content_type, data from app.community_images").fetchall()
            assert back == [("image/png", PNG)]
    finally:
        command.upgrade(alembic_config, "head")
        with psycopg.connect(url.render_as_string(hide_password=False), autocommit=True) as connection:
            connection.execute("truncate app.users, app.communities cascade")


async def test_a_kept_copy_is_checked_without_sending_the_file_again(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    url = (await world.client.post(f"{API}/media", content=SIZED, headers=PNG_HEADERS)).json()["url"]
    tag = (await world.client.get(url)).headers["etag"]
    again = await world.client.get(url, headers={"If-None-Match": tag})
    assert (again.status_code, again.content) == (304, b"")
    async with world.other_client() as visitor:
        assert (await visitor.get(url, headers={"If-None-Match": tag})).status_code == 404


async def test_a_long_video_is_sent_in_pieces(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(media_router, "PIECE", 100)
    await person(world, world.client, "a@example.com", "Ада")
    clip = b"\0\0\0\x18ftypmp42" + bytes(range(250))
    video = {"Content-Type": "video/mp4"}
    # Videos are closed for now; those published before still have to play.
    refused = await world.client.post(f"{API}/stories/media", content=clip, headers=video)
    assert refused.json()["error"]["code"] == "video_off", refused.text
    monkeypatch.setattr(stories_router, "VIDEO_UPLOADS", True)
    made = await world.client.post(
        f"{API}/stories/media", content=clip, headers={"Content-Type": "video/mp4"}
    )
    url, got = made.json()["url"], b""
    while len(got) < len(clip):
        piece = await world.client.get(url, headers={"Range": f"bytes={len(got)}-"})
        assert piece.status_code == 206
        assert piece.headers["content-range"].startswith(f"bytes {len(got)}-")
        assert 0 < len(piece.content) <= 100
        got += piece.content
    assert got == clip
    assert (await world.client.get(url)).content == clip
    tail = await world.client.get(url, headers={"Range": "bytes=-5"})
    assert tail.content == clip[-5:]
