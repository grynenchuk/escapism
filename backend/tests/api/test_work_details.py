"""Genres, the response an author hopes for and the edition of a book."""

from tests.api.conftest import World
from tests.api.test_communities import API, person


async def test_a_genre_is_filed_under_its_rubric_and_details_reach_readers(world: World) -> None:
    await person(world, world.client, "author@example.com", "Автор")
    created = await world.client.post(f"{API}/me/works", json={"format": "book", "title": "Книжка"})
    work = created.json()
    assert work["feedback_wanted"] == "" and work["edition"]["publication_mode"] == "online"
    url = f"{API}/manage/works/{work['id']}"

    changes = {
        "body": "Про що книжка",
        "category_id": "poetry-lyrical",
        "feedback_wanted": "critique",
        "edition": {"publication_mode": "both", "isbn": "978-0", "purchase_url": "https://example.com/buy"},
    }
    assert (await world.client.patch(url, json=changes)).status_code == 200
    # A link on a public page must lead to the web and nowhere else.
    bad = {"edition": {"purchase_url": "javascript:alert(1)"}}
    assert (await world.client.patch(url, json=bad)).status_code == 422
    assert (await world.client.post(f"{url}/publish")).status_code == 200

    page = (await world.client.get(f"{API}/works/{work['slug']}")).json()
    assert page["category"]["parent_id"] == "poetry"
    assert page["feedback_wanted"] == "critique"
    assert page["edition"]["isbn"] == "978-0"
    # The rubric lists and counts the works of its genres.
    assert (await world.client.get(f"{API}/works", params={"category_id": "poetry"})).json()["total"] == 1
    counts = {c["id"]: c["work_count"] for c in (await world.client.get(f"{API}/categories")).json()}
    assert counts["poetry"] == 1 and counts["poetry-lyrical"] == 1
