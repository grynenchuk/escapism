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
