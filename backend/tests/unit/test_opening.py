from app.core.text import opening


def test_a_short_text_stays_as_it_is() -> None:
    assert opening("  Рядок\n\nдругий \n") == "Рядок\n\nдругий"


def test_a_long_poem_is_cut_after_a_whole_line() -> None:
    assert opening("перший рядок,\nдругий рядок,\nтретій рядок", limit=30) == "перший рядок,\nдругий рядок…"


def test_a_long_paragraph_is_cut_after_a_whole_word() -> None:
    assert opening("Дуже довгий абзац без жодного розриву", limit=20) == "Дуже довгий абзац…"
