import base64

from app.legacy_content import edition_of, genre_of, tags_of, title_of
from app.legacy_dump import picture, read_tables, rich_text
from app.legacy_import import achievement_values, first_earned


def test_reads_copy_blocks_and_their_escapes() -> None:
    dump = [
        "COPY public.other (id) FROM stdin;\n",
        "1\n",
        "\\.\n",
        'COPY public.items (id, "position", note) FROM stdin;\n',
        "a\t1\tfirst\\nsecond\\\\third\n",
        "b\t2\t\\N\n",
        "\\.\n",
    ]
    assert read_tables(dump, ["public.items"]) == {
        "public.items": [
            {"id": "a", "position": "1", "note": "first\nsecond\\third"},
            {"id": "b", "position": "2", "note": None},
        ]
    }


def _definition(**changes: str) -> dict[str, str | None]:
    row = {
        "id": "w_poetry",
        "kind": "weekly",
        "activity": "poem",
        "target": "2",
        "reward": "18",
        "title": "Два крила",
        "description": "Опублікуй два вірші за тиждень.",
        "icon": "❧",
        "sort_order": "2",
    }
    return {**row, **changes}


def test_a_weekly_achievement_becomes_a_lasting_one() -> None:
    values = achievement_values(_definition())
    assert values["conditions"] == [{"metric": "poems", "threshold": 2}]
    assert values["description"] == "Опублікуй два вірші."
    assert values["is_active"] and values["archived_at"] is None


def test_what_the_new_site_cannot_count_is_switched_off() -> None:
    values = achievement_values(_definition(activity="like"))
    assert values["conditions"] == [] and not values["is_active"]
    assert achievement_values(_definition(kind="retired"))["archived_at"] is not None


def test_a_repeated_award_keeps_the_first_date() -> None:
    rows: list[dict[str, str | None]] = [
        {"user_id": "u", "achievement_id": "a", "awarded_at": "2026-11-20 10:00:00+00"},
        {"user_id": "u", "achievement_id": "a", "awarded_at": "2026-11-13 10:00:00+00"},
    ]
    assert first_earned(rows)[("u", "a")].day == 13


def test_only_real_pictures_are_taken_from_data_addresses() -> None:
    png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + bytes(8)).decode()
    found = picture(f"data:image/png;base64,{png}")
    assert found is not None and found[0] == "image/png"
    assert picture("data:image/png;base64,not base64!") is None
    assert picture("data:text/plain;base64,aGVsbG8=") is None
    assert picture("https://example.com/a.png") is None
    assert picture(None) is None


def test_a_title_is_the_first_line_without_its_formatting() -> None:
    assert title_of("\n**Осінь** [тут](https://example.com)\nдалі") == "Осінь тут"
    assert title_of("   ") == "Без назви"


def test_tags_are_read_from_a_database_array() -> None:
    assert tags_of('{вірш,"про море",#вірш}') == ["вірш", "про море"]
    assert tags_of("{}") == [] and tags_of(None) == []


def test_old_formatting_becomes_marks() -> None:
    old = (
        "[escfmt2]<strong>Лист. </strong>Привіт<br><em>друже</em> &amp; <u>ви</u><br>"
        '<a href="https://t.me/x" target="_blank">тут</a><blockquote>раз<br>два</blockquote>'
    )
    assert rich_text(old) == "**Лист.** Привіт\n__друже__ & ++ви++\n[тут](https://t.me/x)\n> раз\n> два"
    assert rich_text("2 < 3 &amp;") == "2 < 3 &amp;"
    assert rich_text("[escfmt1]*так* і **ні**") == "__так__ і **ні**"


def test_old_genres_become_rubrics_of_the_second_level() -> None:
    assert genre_of({"literary_direction": "poetry", "literary_genre": "free_verse"}) == "poetry-free-verse"
    assert (
        genre_of({"literary_direction": "literary_blog", "literary_genre": "book_blog"})
        == "literary-blog-book-blog"
    )
    assert genre_of({"literary_direction": "prose", "literary_genre": "other"}) is None


def test_an_edition_keeps_only_web_addresses() -> None:
    edition = edition_of({"publication_mode": "both", "purchase_url": "javascript:alert(1)", "isbn": "978"})
    assert edition["publication_mode"] == "both" and edition["isbn"] == "978"
    assert edition["purchase_url"] == ""
