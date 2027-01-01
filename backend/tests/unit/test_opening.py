from importlib import import_module

from app.core.text import first_lines, opening


def test_a_short_text_stays_as_it_is() -> None:
    assert opening("\n  Рядок\n\nдругий \n") == "  Рядок\n\nдругий"


def test_a_long_poem_is_cut_after_a_whole_line() -> None:
    assert opening("перший рядок,\nдругий рядок,\nтретій рядок", limit=30) == "перший рядок,\nдругий рядок…"


def test_a_long_paragraph_is_cut_after_a_whole_word() -> None:
    assert opening("Дуже довгий абзац без жодного розриву", limit=20) == "Дуже довгий абзац…"


def test_first_lines_keep_a_poem_a_poem() -> None:
    assert first_lines("За  моїм вікном\r\nНе спить учора\n\n\n\nІ тремтить") == (
        "За моїм вікном\nНе спить учора\n\nІ тремтить"
    )
    long = first_lines("слово, слово\n" * 40)
    assert len(long) <= 221
    assert long.startswith("слово, слово\nслово")
    assert long.endswith("слово…")


def test_the_migration_finds_the_lines_of_an_old_excerpt() -> None:
    with_lines = import_module("migrations.versions.0076_excerpt_lines").with_lines
    body = "За моїм вікном,\n  не спить учора.\n\n\nДалі"
    assert with_lines("За моїм вікном, не спить…", body) == "За моїм вікном,\nне спить…"
    assert (
        with_lines("За моїм вікном, не спить учора. Далі", body) == "За моїм вікном,\nне спить учора.\n\nДалі"
    )
    assert with_lines("Інші слова", body) is None
    assert with_lines("За моїм", body) is None
