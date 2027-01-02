"""Writing and reading works: stable addresses, tags, chapters of books and the pages for crawlers."""

import io
from typing import Any

from PIL import Image

from tests.api.conftest import World

API = "/api/v1"


async def author(world: World, address: str = "lina@example.com") -> None:
    await world.register(address, alias="Ліна")
    response = await world.client.patch(f"{API}/me", json={"is_public": True})
    assert response.status_code == 200, response.text


async def new_work(world: World, format: str, title: str = "Сад") -> dict[str, Any]:
    response = await world.client.post(f"{API}/me/works", json={"format": format, "title": title})
    assert response.status_code == 201, response.text
    created: dict[str, Any] = response.json()
    return created


async def test_saving_the_same_title_keeps_the_address(world: World) -> None:
    await author(world)
    work = await new_work(world, "post")
    url = f"{API}/manage/works/{work['id']}"

    same = (await world.client.patch(url, json={"title": "Сад", "body": "Текст."})).json()
    assert same["slug"] == work["slug"]
    renamed = (await world.client.patch(url, json={"title": "Город"})).json()
    assert renamed["slug"] != work["slug"]


async def test_a_work_may_be_left_unnamed(world: World) -> None:
    await author(world)
    work = await new_work(world, "post", "  ")
    assert work["title"] == "Без назви"
    url = f"{API}/manage/works/{work['id']}"

    # The editor sends an empty title with every save: the name and the address stay.
    saved = (await world.client.patch(url, json={"title": "", "body": "Текст."})).json()
    assert (saved["title"], saved["unnamed"], saved["slug"]) == ("Текст.", True, work["slug"])
    # The name follows the text until the author gives one.
    retold = (await world.client.patch(url, json={"title": "", "body": "\n***\nІнший рядок\nі ще"})).json()
    assert (retold["title"], retold["slug"]) == ("Інший рядок", work["slug"])
    named = (await world.client.patch(url, json={"title": "Сад"})).json()
    assert (named["title"], named["unnamed"]) == ("Сад", False)
    kept = (await world.client.patch(url, json={"title": "Сад", "body": "Новий рядок"})).json()
    assert kept["title"] == "Сад"
    assert (await world.client.patch(url, json={"title": " "})).json()["title"] == "Новий рядок"
    published = await world.client.post(f"{API}/manage/works/{work['id']}/publish")
    assert published.status_code == 200, published.text
    shown = (await world.client.get(f"{API}/works/{published.json()['slug']}")).json()
    assert shown["title"] == "Новий рядок"


async def test_an_unnamed_book_goes_by_its_first_chapter(world: World) -> None:
    await author(world)
    book = await new_work(world, "book", "")
    chapters = f"{API}/manage/works/{book['id']}/chapters"
    chapter = (await world.client.post(chapters, json={"title": ""})).json()["id"]
    text = {"body": "Було темно.\nДалі."}
    assert (await world.client.patch(f"{chapters}/{chapter}", json=text)).status_code == 200
    saved = await world.client.patch(f"{API}/manage/works/{book['id']}", json={"title": "", "body": ""})
    assert saved.json()["title"] == "Було темно."


async def test_tags_are_cleaned_shared_and_limited(world: World) -> None:
    await author(world)
    work = await new_work(world, "post")
    url = f"{API}/manage/works/{work['id']}"

    saved = (await world.client.patch(url, json={"tags": ["#Весна", " весна ", "Тихий  вечір"]})).json()
    assert saved["tags"] == ["весна", "тихий вечір"]
    other = await new_work(world, "post", "Інший")
    again = await world.client.patch(f"{API}/manage/works/{other['id']}", json={"tags": ["весна"]})
    assert again.json()["tags"] == ["весна"]

    too_many = await world.client.patch(url, json={"tags": [f"м{i}" for i in range(9)]})
    assert too_many.status_code == 422
    assert (await world.client.patch(url, json={"tags": ["<b>"]})).status_code == 422
    assert (await world.client.patch(url, json={"tags": []})).json()["tags"] == []


async def test_a_book_is_written_and_read_chapter_by_chapter(world: World) -> None:
    await author(world)
    book = await new_work(world, "book", "Дорога")
    base = f"{API}/manage/works/{book['id']}/chapters"

    first = (await world.client.post(base, json={"title": "Початок"})).json()
    second = (await world.client.post(base, json={})).json()
    assert (first["position"], second["position"]) == (1, 2)
    await world.client.patch(f"{base}/{first['id']}", json={"body": "Ранок був тихий."})

    published = await world.client.post(f"{API}/manage/works/{book['id']}/publish")
    assert published.status_code == 200, published.text
    page = (await world.client.get(f"{API}/works/{book['slug']}")).json()
    assert [item["title"] for item in page["chapters"]] == ["Початок"]  # the empty one stays a draft
    assert page["word_count"] == 3

    # A published chapter is edited in place but never emptied, and an empty one is not published.
    edited = await world.client.patch(f"{base}/{first['id']}", json={"body": "Ранок був дуже тихий."})
    assert edited.status_code == 200, edited.text
    assert (await world.client.get(f"{API}/works/{book['slug']}")).json()["word_count"] == 4
    assert (await world.client.patch(f"{base}/{first['id']}", json={"body": " "})).status_code == 409
    assert (await world.client.post(f"{base}/{second['id']}/publish")).status_code == 409

    # The book goes on after it is public.
    await world.client.patch(f"{base}/{second['id']}", json={"body": "Потім настав вечір."})
    assert (await world.client.post(f"{base}/{second['id']}/publish")).status_code == 200
    chapter = await world.client.get(f"{API}/works/{book['slug']}/chapters/2")
    assert chapter.json()["body"] == "Потім настав вечір."

    assert (await world.client.delete(f"{base}/{first['id']}")).status_code == 204
    left = (await world.client.get(f"{API}/me/works/{book['id']}/chapters")).json()
    assert [(item["id"], item["position"]) for item in left] == [(second["id"], 1)]


async def test_chapters_belong_to_the_books_author(world: World) -> None:
    await author(world)
    book = await new_work(world, "book")
    post = await new_work(world, "post", "Допис")
    base = f"{API}/manage/works/{book['id']}/chapters"
    assert (await world.client.post(f"{API}/manage/works/{post['id']}/chapters", json={})).status_code == 404

    async with world.other_client() as stranger:
        await world.register("other@example.com", alias="Інший", client=stranger)
        # An author too, so the refusal is about whose book it is.
        assert (await stranger.patch(f"{API}/me", json={"is_public": True})).status_code == 200
        assert (await stranger.post(base, json={})).status_code == 404
        assert (await stranger.get(f"{API}/me/works/{book['id']}/chapters")).status_code == 404


def picture(width: int = 2400, height: int = 3600) -> bytes:
    out = io.BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "Camera maker"
    Image.new("RGB", (width, height), "navy").save(out, "JPEG", exif=exif)
    return out.getvalue()


async def test_a_cover_is_rewritten_served_replaced_and_removed(world: World) -> None:
    await author(world)
    work = await new_work(world, "post")
    url = f"{API}/manage/works/{work['id']}/cover"
    kind = {"Content-Type": "image/jpeg"}

    first = (await world.client.put(url, content=picture(), headers=kind)).json()["cover_url"]
    served = await world.client.get(first)
    assert served.status_code == 200 and served.headers["content-type"] == "image/webp"
    with Image.open(io.BytesIO(served.content)) as stored:
        assert stored.size == (1200, 1800)
        assert not stored.getexif()  # what the camera recorded is gone

    await world.client.patch(f"{API}/manage/works/{work['id']}", json={"body": "Сад цвіте."})
    published = await world.client.post(f"{API}/manage/works/{work['id']}/publish")
    assert published.status_code == 200, published.text
    page = f"{API}/works/{published.json()['slug']}"
    shown = (await world.client.get(page)).json()
    assert (shown["cover_width"], shown["cover_height"]) == (1200, 1800)  # room is kept for it on the page

    second = (await world.client.put(url, content=picture(20, 30), headers=kind)).json()["cover_url"]
    shown = (await world.client.get(page)).json()
    assert (shown["cover_width"], shown["cover_height"]) == (20, 30)
    assert second != first
    assert (await world.client.get(first)).status_code == 404

    assert (await world.client.delete(url)).json()["cover_url"] is None
    assert (await world.client.get(second)).status_code == 404


async def test_only_pictures_of_a_sensible_size_from_the_author_are_accepted(world: World) -> None:
    await author(world)
    work = await new_work(world, "post")
    url = f"{API}/manage/works/{work['id']}/cover"

    assert (await world.client.put(url, content=b"<svg></svg>")).status_code == 422
    assert (await world.client.put(url, content=picture()[:200])).status_code == 422
    assert (await world.client.put(url, content=b"0" * (8 * 1024 * 1024 + 1))).status_code == 422
    async with world.other_client() as stranger:
        await world.register("other@example.com", alias="Інший", client=stranger)
        assert (await stranger.patch(f"{API}/me", json={"is_public": True})).status_code == 200
        assert (await stranger.put(url, content=picture(20, 30))).status_code == 404
    assert (await world.client.get("/media/covers/..%2F..%2Fetc")).status_code == 404


async def test_cover_files_go_with_the_work_and_with_the_account(world: World) -> None:
    await author(world)
    covers = []
    ids = []
    for title in ("Перший", "Другий"):
        work = await new_work(world, "post", title)
        url = f"{API}/manage/works/{work['id']}/cover"
        covers.append((await world.client.put(url, content=picture(20, 30))).json()["cover_url"])
        ids.append(work["id"])

    assert (await world.client.delete(f"{API}/manage/works/{ids[0]}")).status_code == 204
    assert (await world.client.get(covers[0])).status_code == 404
    gone = await world.client.request("DELETE", f"{API}/me", json={"email": "lina@example.com"})
    assert gone.status_code == 204, gone.text
    assert (await world.client.get(covers[1])).status_code == 404


async def test_pinned_works_lead_the_authors_page(world: World) -> None:
    await author(world)
    works = []
    for title in ("Один", "Два", "Три", "Чотири"):
        work = await new_work(world, "post", title)
        await world.client.post(f"{API}/manage/works/{work['id']}/publish")
        works.append(work)
    slug = (await world.client.get(f"{API}/me")).json()["slug"]

    def pin(index: int) -> str:
        return f"{API}/manage/works/{works[index]['id']}/pin"

    assert (await world.client.put(pin(0))).json()["pinned"] is True
    listed = (await world.client.get(f"{API}/authors/{slug}")).json()["works"]["items"]
    assert [(item["title"], item["pinned"]) for item in listed[:2]] == [("Один", True), ("Чотири", False)]

    for index in (1, 2):
        assert (await world.client.put(pin(index))).status_code == 200
    assert (await world.client.put(pin(3))).status_code == 409
    assert (await world.client.delete(pin(0))).json()["pinned"] is False
    assert (await world.client.put(pin(3))).status_code == 200

    # A draft is not on the page, so it holds no place there.
    await world.client.post(f"{API}/manage/works/{works[3]['id']}/unpublish")
    assert (await world.client.put(pin(3))).status_code == 404
    assert (await world.client.put(pin(0))).status_code == 200


async def test_a_published_work_is_edited_at_the_same_address(world: World) -> None:
    await author(world)
    work = await new_work(world, "post")
    url = f"{API}/manage/works/{work['id']}"
    await world.client.patch(url, json={"body": "Перший варіант."})
    assert (await world.client.post(f"{url}/publish")).status_code == 200

    assert (await world.client.get(f"{API}/me/works/{work['id']}")).status_code == 200
    edited = await world.client.patch(url, json={"title": "Новий сад", "body": "Другий варіант."})
    assert edited.status_code == 200, edited.text
    assert (edited.json()["status"], edited.json()["slug"]) == ("published", work["slug"])
    page = (await world.client.get(f"{API}/works/{work['slug']}")).json()
    assert (page["title"], page["body"]) == ("Новий сад", "Другий варіант.")

    async with world.other_client() as stranger:
        await world.register("other@example.com", alias="Інший", client=stranger)
        assert (await stranger.patch(f"{API}/me", json={"is_public": True})).status_code == 200
        assert (await stranger.patch(url, json={"body": "Чуже."})).status_code == 404


async def test_the_author_chooses_how_the_lines_stand(world: World) -> None:
    await author(world)
    work = await new_work(world, "article")
    assert work["align"] == ""
    address = f"{API}/manage/works/{work['id']}"
    changed = await world.client.patch(address, json={"align": "center"})
    assert changed.status_code == 200 and changed.json()["align"] == "center"
    # Saving something else keeps the choice; an unknown side is refused.
    assert (await world.client.patch(address, json={"body": "Рядок"})).json()["align"] == "center"
    assert (await world.client.patch(address, json={"align": "middle"})).status_code == 422
    # The lines are aligned apart from their block.
    both = (await world.client.patch(address, json={"line_align": "right"})).json()
    assert (both["align"], both["line_align"]) == ("center", "right")
