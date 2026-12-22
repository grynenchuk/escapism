"""Who is told of what, how notifications are gathered and paged, what is switched off, and that
nothing private comes out through them."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import psycopg
from alembic import command
from alembic.config import Config
from sqlalchemy import make_url, text

from app.core.config import Settings
from app.modules.social.models import NotificationKind, category_of
from tests.api.conftest import World
from tests.api.test_communities import API, community, person
from tests.api.test_contests import contest, enter, move_to
from tests.api.test_events import published
from tests.api.test_posts import someone, write


async def inbox(client: httpx.AsyncClient, **params: Any) -> list[dict[str, Any]]:
    response = await client.get(f"{API}/notifications", params=params)
    assert response.status_code == 200, response.text
    return list(response.json())


async def kinds(client: httpx.AsyncClient) -> list[str]:
    return [item["kind"] for item in await inbox(client)]


async def unread(client: httpx.AsyncClient) -> int:
    return int((await client.get(f"{API}/me/counts")).json()["notifications"])


def test_every_kind_can_be_switched_off() -> None:
    for kind in NotificationKind:
        assert category_of(kind)


async def test_reactions_are_gathered_paged_and_read_together(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    post = await write(world.client, "Осінь", topic="Т")
    other = await write(world.client, "Зима", topic="Т")
    names = ["Боян", "Віра", "Гнат", "Дана"]
    for number, name in enumerate(names):
        async with someone(world, f"{number}@example.com", name) as (client, _):
            await client.put(f"{API}/posts/{post['id']}/like")
            if number == 0:
                await client.put(f"{API}/posts/{other['id']}/like")

    items = await inbox(world.client)
    assert [(i["kind"], i["count"], i["post_id"]) for i in items] == [
        ("like", 4, post["id"]),
        ("like", 1, other["id"]),
    ]
    assert [actor["alias"] for actor in items[0]["actors"]] == ["Дана", "Гнат", "Віра"]
    assert items[0]["actor"]["alias"] == "Дана" and items[0]["snippet"] == "Осінь"
    assert items[0]["target"] == {"type": "post", "id": post["id"], "slug": None, "title": None}
    assert await unread(world.client) == 2

    first = await inbox(world.client, limit=1)
    rest = await inbox(world.client, limit=1, before=first[0]["created_at"])
    assert [i["post_id"] for i in first + rest] == [post["id"], other["id"]]

    # Reading one entry reads all that was gathered in it.
    done = await world.client.post(f"{API}/notifications/read", json={"ids": [items[0]["id"]]})
    assert done.status_code == 204
    assert await unread(world.client) == 1
    assert [i["post_id"] for i in await inbox(world.client, unread=True)] == [other["id"]]
    assert [(i["read"], i["count"]) for i in await inbox(world.client)] == [(True, 4), (False, 1)]


async def test_mentions_replies_and_preferences(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    async with (
        someone(world, "b@example.com", "Боян") as (boyan, b),
        someone(world, "v@example.com", "Віра") as (vira, v),
    ):
        post = await write(world.client, f"Привіт @{b['slug']}", topic="Т")
        assert await kinds(boyan) == ["mention"]
        # Editing tells only those newly named.
        await world.client.patch(
            f"{API}/posts/{post['id']}", json={"body": f"Привіт @{b['slug']} @{v['slug']}"}
        )
        assert await kinds(vira) == ["mention"] and await kinds(boyan) == ["mention"]

        # A reply that names the one it answers says it once.
        ada = (await world.client.get(f"{API}/me")).json()["slug"]
        await write(boyan, f"Дякую @{ada}", parent_id=post["id"])
        assert await kinds(world.client) == ["reply"]

        # A draft tells nobody; a scheduled post tells when it comes out.
        draft = await write(world.client, f"@{b['slug']} чернетка", topic="Т", status="draft")
        assert len(await inbox(boyan)) == 1
        soon = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
        scheduled = {"status": "scheduled", "publish_at": soon}
        await world.client.patch(f"{API}/posts/{draft['id']}", json=scheduled)
        assert len(await inbox(boyan)) == 1 and await unread(boyan) == 1
        async with world.database.session() as session:
            for table, column in (("posts", "published_at"), ("notifications", "created_at")):
                await session.execute(
                    text(
                        f"update app.{table} set {column} = now() - interval '1 minute' "
                        f"where {column} > now()"
                    )
                )
            await session.commit()
        assert len(await inbox(boyan)) == 2

        url = f"{API}/me/notification-preferences"
        chosen = (await boyan.get(url)).json()["preferences"]
        assert {item["frequency"] for item in chosen} == {"instant"} and len(chosen) == 14
        off = {"preferences": [{"category": "mentions", "frequency": "off"}]}
        saved = (await boyan.put(url, json=off)).json()["preferences"]
        assert [i["category"] for i in saved if i["frequency"] == "off"] == ["mentions"]
        daily = {"preferences": [{"category": "mentions", "frequency": "daily"}]}
        assert (await boyan.put(url, json=daily)).status_code == 422
        await write(world.client, f"Ще @{b['slug']}", topic="Т")
        assert len(await inbox(boyan)) == 2


async def test_nothing_private_comes_out_through_notifications(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    made = await community(world.client, name="Таємне коло", privacy="hidden")
    slug = made["slug"]
    async with (
        someone(world, "b@example.com", "Боян") as (boyan, b),
        someone(world, "v@example.com", "Віра") as (vira, v),
    ):
        members = f"{API}/communities/{slug}/members"
        invitations = f"{API}/communities/{slug}/invitations"
        invited = await world.client.post(invitations, json={"user_slug": b["slug"]})
        assert invited.status_code == 200, invited.text
        await world.client.post(invitations, json={"user_slug": b["slug"]})  # said twice, shown once
        [note] = await inbox(boyan)
        assert (note["kind"], note["count"], note["target"]["title"]) == (
            "community_invite",
            1,
            "Таємне коло",
        )

        # An outsider named in a post of a closed place learns nothing of it.
        await write(world.client, f"ТАЄМНО @{v['slug']}", community=slug)
        assert await inbox(vira) == [] and await unread(vira) == 0

        # Taking the invitation back takes the notification with it.
        assert (await world.client.delete(f"{members}/{b['slug']}")).status_code == 204
        assert await inbox(boyan) == [] and await unread(boyan) == 0


async def test_events_tell_of_invitations_changes_and_cancellation(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    slug = await published(world.client, title="Читання")
    base = f"{API}/events/{slug}"
    async with (
        someone(world, "b@example.com", "Боян") as (boyan, b),
        someone(world, "v@example.com", "Віра") as (vira, v),
    ):
        invited = await world.client.post(f"{base}/invitations", json={"user_slug": b["slug"]})
        assert invited.status_code == 200, invited.text
        role = {"user_slug": v["slug"], "role": "moderator"}
        assert (await world.client.post(f"{base}/team", json=role)).status_code == 201
        assert await kinds(boyan) == ["event_invite"] and await kinds(vira) == ["team_invite"]
        await vira.put(f"{base}/team/me", json={"role": "moderator", "accept": True})

        # A new summary is not news; a new place is, and two moves before reading are one entry.
        await world.client.patch(base, json={"summary": "Інше"})
        assert await kinds(boyan) == ["event_invite"]
        for place in ("Львів", "Одеса"):
            assert (await world.client.patch(base, json={"location": place})).status_code == 200
        assert await kinds(boyan) == ["event_changed", "event_invite"]
        assert await kinds(vira) == ["event_changed", "team_invite"]
        # The organiser is told of the answer to their invitation, not of their own changes.
        assert await kinds(world.client) == ["invite_accepted"]

        assert (await world.client.post(f"{base}/cancel")).status_code == 200
        [cancelled, *_] = await inbox(boyan)
        assert cancelled["kind"] == "event_cancelled" and cancelled["target"]["slug"] == slug


async def test_contest_results_reach_the_entrants_once(world: World) -> None:
    await person(world, world.client, "curator@example.com", "Марта")
    slug = await contest(world, world.client, title="Осінь")
    async with someone(world, "b@example.com", "Боян") as (boyan, _):
        async with world.database.session() as session:
            await session.execute(text("update app.users set email_verified_at = now()"))
            await session.commit()
        await enter(boyan, slug, "Вірш")
        await move_to(world, slug, "finished")
        for _ in range(2):
            assert (await boyan.get(f"{API}/contests/{slug}/results")).status_code == 200
        # Once each: that the entry was taken, and the results.
        # An achievement may arrive too: it is not news of the contest.
        notes = [note for note in await inbox(boyan) if note["kind"] != "honour_granted"]
        assert sorted(note["kind"] for note in notes) == ["contest_joined", "contest_results"]
        assert {note["target"]["title"] for note in notes} == {"Осінь"}


def test_old_notifications_get_their_groups(
    settings: Settings, migrated: None, alembic_config: Config
) -> None:
    url = make_url(settings.database_url).set(drivername="postgresql")
    reader, actor, post, answer = (uuid.uuid4() for _ in range(4))
    command.downgrade(alembic_config, "0020")
    try:
        with psycopg.connect(url.render_as_string(hide_password=False), autocommit=True) as connection:
            for user, address in ((reader, "r@example.com"), (actor, "w@example.com")):
                connection.execute(
                    "insert into app.users (id, email, status) values (%s, %s, 'active')", [user, address]
                )
            for item, author, parent in ((post, reader, None), (answer, actor, post)):
                connection.execute(
                    "insert into app.posts (id, user_id, parent_id, body, published_at) "
                    "values (%s, %s, %s, 'x', now())",
                    [item, author, parent],
                )
            for kind, about in (("like", post), ("reply", answer), ("follow", None)):
                connection.execute(
                    "insert into app.notifications (id, user_id, actor_id, kind, post_id) "
                    "values (%s, %s, %s, %s, %s)",
                    [uuid.uuid4(), reader, actor, kind, about],
                )
            command.upgrade(alembic_config, "head")
            found: dict[str, str] = dict(
                connection.execute("select kind, group_key from app.notifications").fetchall()
            )
            assert found == {"like": f"like:{post}", "reply": f"reply:{post}", "follow": "follow"}
    finally:
        command.upgrade(alembic_config, "head")
        with psycopg.connect(url.render_as_string(hide_password=False), autocommit=True) as connection:
            connection.execute("truncate app.users cascade")
