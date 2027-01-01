"""Likes, saves and reposts of a work, kept by the server."""

from tests.api.conftest import World
from tests.api.test_communities import API, person
from tests.api.test_posts import write


async def test_marks_are_personal_and_repeatable(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    created = await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Вірш"})
    work = created.json()
    await world.client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Рядок"})
    async with world.other_client() as reader, world.other_client() as guest:
        await person(world, reader, "lesia@example.com", "Леся", public=False)
        url = f"{API}/works/{work['slug']}"
        # A draft is nobody's to mark.
        assert (await reader.put(f"{url}/like")).status_code == 404
        assert (await world.client.post(f"{API}/manage/works/{work['id']}/publish")).status_code == 200

        assert (await reader.get(f"{url}/marks")).json() == {
            "liked": False,
            "saved": False,
            "reposted": False,
        }
        for _ in range(2):
            assert (await reader.put(f"{url}/like")).status_code == 204
        assert (await reader.get(f"{url}/marks")).json() == {"liked": True, "saved": False, "reposted": False}
        # The page says how many like it, and whether the one reading is among them.
        mine, theirs = (await reader.get(url)).json(), (await guest.get(url)).json()
        assert (mine["like_count"], mine["liked"]) == (1, True)
        assert (theirs["like_count"], theirs["liked"]) == (1, False)
        assert (await reader.put(f"{url}/save")).status_code == 204
        assert (await world.client.get(f"{url}/marks")).json() == {
            "liked": False,
            "saved": False,
            "reposted": False,
        }
        for _ in range(2):
            assert (await reader.delete(f"{url}/like")).status_code == 204
        assert (await reader.get(f"{url}/marks")).json() == {"liked": False, "saved": True, "reposted": False}
        assert (await reader.delete(f"{url}/save")).status_code == 204

        assert (await guest.get(f"{url}/marks")).status_code == 401
        assert (await guest.put(f"{url}/like")).status_code == 401


async def test_a_repost_puts_the_work_on_the_readers_page_and_cards_count_reactions(world: World) -> None:
    author = await person(world, world.client, "author@example.com", "Автор")
    created = await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Вірш"})
    work = created.json()
    await world.client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Рядок"})
    assert (await world.client.post(f"{API}/manage/works/{work['id']}/publish")).status_code == 200
    url = f"{API}/works/{work['slug']}"
    # One's own work is on the page already.
    assert (await world.client.put(f"{url}/repost")).json()["error"]["code"] == "own_work"

    async with world.other_client() as reader, world.other_client() as guest:
        lesia = await person(world, reader, "lesia@example.com", "Леся")
        assert (await guest.put(f"{url}/repost")).status_code == 401
        for _ in range(2):
            assert (await reader.put(f"{url}/repost")).status_code == 204
        assert (await reader.put(f"{url}/like")).status_code == 204
        comment = await reader.post(f"{API}/posts", json={"body": "Гарно", "work_slug": work["slug"]})
        assert comment.status_code == 201, comment.text
        reply = await world.client.post(
            f"{API}/posts", json={"body": "Дякую", "parent_id": comment.json()["id"]}
        )
        assert reply.status_code == 201, reply.text

        card = (await reader.get(f"{API}/authors/{author['slug']}")).json()["works"]["items"][0]
        assert (card["like_count"], card["comment_count"], card["repost_count"]) == (1, 2, 1)
        assert (card["liked"], card["saved"], card["reposted"]) == (True, False, True)

        # Others see the numbers, but not whose the likes are.
        page = (await guest.get(f"{API}/authors/{lesia['slug']}")).json()
        assert (page["works"]["total"], page["repost_count"]) == (0, 1)
        shared = (await guest.get(f"{API}/authors/{lesia['slug']}/reposts")).json()
        assert shared["total"] == 1
        assert shared["items"][0]["author"]["slug"] == author["slug"]
        assert (shared["items"][0]["like_count"], shared["items"][0]["liked"]) == (1, False)

        # A work taken back by its author leaves the pages it was shared on.
        await world.client.post(f"{API}/manage/works/{work['id']}/unpublish")
        assert (await guest.get(f"{API}/authors/{lesia['slug']}/reposts")).json() == {"items": [], "total": 0}


async def test_the_shelf_holds_only_what_the_reader_saved(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    slugs, ids = [], []
    for title in ("Перший", "Другий", "Третій"):
        work = (await world.client.post(f"{API}/me/works", json={"format": "post", "title": title})).json()
        await world.client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Рядок"})
        assert (await world.client.post(f"{API}/manage/works/{work['id']}/publish")).status_code == 200
        slugs.append(work["slug"])
        ids.append(work["id"])
    async with world.other_client() as reader, world.other_client() as guest:
        await person(world, reader, "lesia@example.com", "Леся", public=False)
        for slug in slugs[:2]:
            assert (await reader.put(f"{API}/works/{slug}/save")).status_code == 204
        # A like alone does not put a work on the shelf.
        assert (await reader.put(f"{API}/works/{slugs[2]}/like")).status_code == 204

        shelf = (await reader.get(f"{API}/me/shelf")).json()
        assert [item["title"] for item in shelf["items"]] == ["Другий", "Перший"]
        assert shelf["total"] == 2
        assert all(item["saved"] for item in shelf["items"])
        second = (await reader.get(f"{API}/me/shelf", params={"limit": 1, "offset": 1})).json()
        assert [item["title"] for item in second["items"]] == ["Перший"]

        # Each shelf is one's own, and a guest has none.
        assert (await world.client.get(f"{API}/me/shelf")).json() == {"items": [], "total": 0}
        assert (await guest.get(f"{API}/me/shelf")).status_code == 401

        # Taken off by the reader, or taken back by the author, a work leaves the shelf.
        assert (await reader.delete(f"{API}/works/{slugs[0]}/save")).status_code == 204
        await world.client.post(f"{API}/manage/works/{ids[1]}/unpublish")
        assert (await reader.get(f"{API}/me/shelf")).json() == {"items": [], "total": 0}


async def test_the_author_learns_who_liked_the_work(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    work = (await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Сніг"})).json()
    await world.client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Рядок"})
    assert (await world.client.post(f"{API}/manage/works/{work['id']}/publish")).status_code == 200
    like, likes = f"{API}/works/{work['slug']}/like", f"{API}/works/{work['slug']}/likes"

    async def news() -> list[tuple[str, str, str, str]]:
        rows = (await world.client.get(f"{API}/notifications")).json()
        return [(n["kind"], n["actor"]["alias"], n["subject"], n["link"]) for n in rows if n["actor"]]

    async with world.other_client() as reader:
        await person(world, reader, "lesia@example.com", "Леся")
        # One's own like is not news.
        await world.client.put(like)
        assert await news() == []
        for _ in range(2):
            assert (await reader.put(like)).status_code == 204
        assert await news() == [("like", "Леся", "Сніг", f"/works/{work['slug']}")]
        people = (await world.client.get(likes)).json()
        assert [row["person"]["alias"] for row in people] == ["Леся", "Автор"]
        # Others see only how many.
        assert (await reader.get(likes)).status_code == 403

        await reader.delete(like)
        assert await news() == []
        await reader.put(like)
        await world.client.delete(f"{API}/manage/works/{work['id']}")
        assert await news() == []


async def test_the_author_of_a_post_sees_who_reacted(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    post = await write(world.client, "Перший сніг", topic="Зима")
    where = f"{API}/posts/{post['id']}"
    async with world.other_client() as reader:
        await person(world, reader, "lesia@example.com", "Леся")
        assert (await reader.put(f"{where}/reaction", json={"kind": "moon"})).status_code == 204
        people = (await world.client.get(f"{where}/likes")).json()
        assert [(row["person"]["alias"], row["kind"]) for row in people] == [("Леся", "moon")]
        assert (await reader.get(f"{where}/likes")).status_code == 403


async def test_the_author_hears_of_shares_and_shelves_and_the_reader_keeps_a_history(world: World) -> None:
    author = await person(world, world.client, "author@example.com", "Автор")
    work = (await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Сніг"})).json()
    await world.client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Рядок"})
    assert (await world.client.post(f"{API}/manage/works/{work['id']}/publish")).status_code == 200
    url = f"{API}/works/{work['slug']}"

    async def news() -> set[str]:
        rows = (await world.client.get(f"{API}/notifications")).json()
        return {row["kind"] for row in rows}

    async with world.other_client() as reader, world.other_client() as guest:
        await person(world, reader, "lesia@example.com", "Леся")
        assert (await guest.get(f"{API}/me/activity")).status_code == 401
        for mark in ("save", "repost"):
            for _ in range(2):
                assert (await reader.put(f"{url}/{mark}")).status_code == 204
        assert await news() == {"save", "repost"}
        follow = await reader.put(f"{API}/follows/{author['slug']}")
        assert follow.is_success, follow.text
        comment = await reader.post(f"{API}/posts", json={"body": "Гарно", "work_slug": work["slug"]})
        assert comment.status_code == 201, comment.text
        reply = await reader.post(f"{API}/posts", json={"body": "І ще", "parent_id": comment.json()["id"]})
        assert reply.status_code == 201, reply.text

        done = (await reader.get(f"{API}/me/activity")).json()
        assert [row["kind"] for row in done] == ["comment", "comment", "follow", "repost", "save"]
        assert [(row["title"], row["text"]) for row in done[:2]] == [("Сніг", "І ще"), ("Сніг", "Гарно")]
        older = await reader.get(f"{API}/me/activity", params={"before": done[2]["created_at"], "limit": 1})
        assert [row["kind"] for row in older.json()] == ["repost"]
        only = await reader.get(f"{API}/me/activity", params={"kind": "save"})
        assert [row["kind"] for row in only.json()] == ["save"]
        fresh = await reader.get(f"{API}/me/activity", params={"after": done[2]["created_at"]})
        assert [row["kind"] for row in fresh.json()] == ["comment", "comment", "follow"]
        # Each history is one's own.
        assert (await world.client.get(f"{API}/me/activity")).json() == []

        # What is taken back leaves both the history and the author's notifications.
        for mark in ("save", "repost"):
            assert (await reader.delete(f"{url}/{mark}")).status_code == 204
        assert not {"save", "repost"} & await news()
        # A work its author took back is no longer named in anyone's history.
        assert (await reader.put(f"{url}/like")).status_code == 204
        await world.client.post(f"{API}/manage/works/{work['id']}/unpublish")
        assert "like" not in [row["kind"] for row in (await reader.get(f"{API}/me/activity")).json()]
