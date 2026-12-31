"""A post or a comment as a card in a story, and the things for stories bought with Sparks."""

from tests.api.conftest import World, count_now
from tests.api.test_communities import API, community, person
from tests.api.test_economy import buy, give, shop, wear
from tests.api.test_honours import publish, writer
from tests.api.test_posts import code, write

PLACE = {"x": 40.0, "y": 60.0, "scale": 1.5, "angle": -12.0}


async def test_a_post_and_a_comment_stand_in_a_story_as_cards(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    post = await write(world.client, topic="Осінь", body="Листя шурхотить")
    work = await publish(world.client, "Тихий вечір")
    about = next(w for w in (await world.client.get(f"{API}/works")).json()["items"] if w["id"] == work)
    comment = await write(world.client, body="Дуже гарно", work_slug=about["slug"])

    made = await world.client.post(f"{API}/stories", json={"post_id": post["id"], "card": PLACE})
    assert made.status_code == 201, made.text
    story = made.json()
    assert story["post"]["text"] == "Листя шурхотить" and story["post"]["comment"] is False
    assert story["post"]["author"]["alias"] == "Ада" and story["card"] == PLACE

    url = f"{API}/stories/{story['id']}"
    changed = (await world.client.patch(url, json={"post_id": comment["id"], "card": None})).json()
    assert changed["post"]["comment"] is True and changed["card"] is None
    assert changed["post"]["work_title"] == about["title"]
    # Without the card nothing would be left.
    assert (await world.client.patch(url, json={"post_id": None})).status_code == 422

    async with world.other_client() as reader:
        await person(world, reader, "b@example.com", "Борис")
        assert [one["id"] for one in (await reader.get(f"{API}/stories")).json()] == [story["id"]]
        # The words leave the story together with the comment.
        assert (await world.client.delete(f"{API}/posts/{comment['id']}")).status_code == 204
        assert (await reader.get(f"{API}/stories")).json() == []


async def test_words_of_a_closed_community_do_not_come_out_in_a_story(world: World) -> None:
    await person(world, world.client, "a@example.com", "Ада")
    closed = await community(world.client, privacy="private")
    secret = await write(world.client, community=closed["slug"])
    refused = await world.client.post(f"{API}/stories", json={"post_id": secret["id"]})
    assert code(refused) == (422, "post_not_open")


async def test_special_things_for_stories_are_used_only_by_those_who_bought_them(world: World) -> None:
    author = await person(world, world.client, "a@example.com", "Ада")
    things = {slug: item for slug, item in (await shop(world.client)).items() if slug.startswith("story-")}
    assert len(things) == 7 + 12
    words = {"texts": [{"text": "Ніч"}]}
    for wanted in (
        {**words, "background": "starry"},
        {**words, "frame": "gold"},
        {"texts": [{"text": "Ніч", "font": "letter"}]},
    ):
        assert code(await world.client.post(f"{API}/stories", json=wanted)) == (403, "not_owned")

    await give(world, author["id"], 1000)
    assert (await buy(world.client, things["story-background-starry"])).status_code == 200
    made = await world.client.post(f"{API}/stories", json={**words, "background": "starry"})
    assert made.status_code == 201 and made.json()["background"] == "starry"
    url = f"{API}/stories/{made.json()['id']}"
    assert code(await world.client.patch(url, json={"frame": "gold"})) == (403, "not_owned")
    assert (await world.client.patch(url, json={"caption": "Тихо"})).status_code == 200
    # They are chosen in the editor of stories and never worn.
    assert code(await wear(world.client, story="story-background-starry")) == (422, "not_worn")


async def test_a_frame_bought_once_is_for_works_too(world: World) -> None:
    author = await writer(world, world.client, "a@example.com", "Ада")
    made = await world.client.post(f"{API}/me/works", json={"format": "post", "title": "Сніг"})
    url = f"{API}/manage/works/{made.json()['id']}"
    free = await world.client.patch(url, json={"frame": "double", "body": "Іде сніг"})
    assert (free.status_code, free.json()["frame"]) == (200, "double")
    assert code(await world.client.patch(url, json={"frame": "gold"})) == (403, "not_owned")
    assert (await world.client.patch(url, json={"frame": "neon"})).status_code == 422

    await give(world, author["id"], 1000)
    gold = (await shop(world.client))["story-frame-gold"]
    assert (await buy(world.client, gold)).status_code == 200
    assert (await world.client.patch(url, json={"frame": "gold"})).json()["frame"] == "gold"
    # A save that says nothing of the frame leaves it.
    assert (await world.client.patch(url, json={"summary": "Тихо"})).json()["frame"] == "gold"
    published = (await world.client.post(f"{url}/publish")).json()
    async with world.other_client() as reader:
        assert (await reader.get(f"{API}/works/{published['slug']}")).json()["frame"] == "gold"
    assert (await world.client.patch(url, json={"frame": ""})).json()["frame"] == ""


async def test_publishing_leaves_the_count_of_honours_to_the_queue(world: World) -> None:
    await writer(world, world.client, "a@example.com", "Ада")
    await count_now(world)
    await publish(world.client, "Тихий вечір")
    assert await count_now(world) == 1
