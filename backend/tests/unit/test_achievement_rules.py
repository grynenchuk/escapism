"""The numbers behind achievements that depend on when something was published."""

from datetime import date, datetime

from app.modules.achievements import rules


def test_a_pause_counts_only_once_it_was_broken() -> None:
    assert rules.longest_pause([]) == 0
    assert rules.longest_pause([date(2026, 1, 1)]) == 0
    assert rules.longest_pause([date(2026, 4, 1), date(2026, 1, 1), date(2026, 4, 2)]) == 90


def test_seasons_are_counted_over_any_years() -> None:
    assert rules.seasons([date(2025, 12, 1), date(2026, 1, 5), date(2026, 2, 28)]) == 1
    assert rules.seasons([date(2023, 12, 1), date(2024, 3, 1), date(2025, 6, 1), date(2026, 9, 1)]) == 4


def test_night_ends_at_five() -> None:
    hours = [datetime(2026, 5, 1, hour, minute) for hour, minute in ((0, 0), (4, 59), (5, 0), (23, 59))]
    assert rules.night_count(hours) == 2


def test_the_busiest_day_is_one_day() -> None:
    moments = [datetime(2026, 5, 1, 10), datetime(2026, 5, 1, 23), datetime(2026, 5, 2, 0)]
    assert rules.busiest_day(moments) == 2
    assert rules.busiest_day([]) == 0


def test_weeks_in_a_row_run_over_the_new_year() -> None:
    days = [date(2026, 12, 21), date(2026, 12, 30), date(2027, 1, 3), date(2027, 1, 4), date(2027, 1, 18)]
    assert rules.longest_week_streak(days) == 3
    assert rules.longest_week_streak([]) == 0


def test_a_feast_counts_once_over_the_years() -> None:
    assert rules.feasts([date(2025, 3, 21), date(2026, 3, 21), date(2026, 8, 24), date(2026, 8, 25)]) == 2


def test_dawn_follows_the_night() -> None:
    hours = [datetime(2026, 5, 1, hour, minute) for hour, minute in ((4, 59), (5, 0), (8, 59), (9, 0))]
    assert rules.dawn_count(hours) == 2


def test_poets_and_prose_writers_are_known_by_different_numbers() -> None:
    night, day = datetime(2026, 5, 1, 2), datetime(2026, 5, 1, 12)
    found = rules.by_kind(
        [
            ("poetry", 30, night),
            ("poetry", 300, day),
            ("prose", 1_000, night),
            ("prose", 10_000, day),
            ("other", 5_000, day),
        ]
    )
    assert (found["miniatures"], found["grand_poems"], found["night_poems"], found["poem_day"]) == (
        1,
        1,
        1,
        2,
    )
    assert (found["poem_words"], found["prose_words"]) == (330, 11_000)
    assert (found["stories"], found["novellas"], found["prose_weeks"]) == (2, 1, 1)
