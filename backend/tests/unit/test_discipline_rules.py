from datetime import UTC, datetime, timedelta

from app.modules.discipline.rules import points_at, silent_until

DAY = timedelta(days=1)
NOW = datetime(2027, 1, 1, tzinfo=UTC)


def test_silence_begins_at_each_threshold_and_old_points_stop_counting() -> None:
    assert silent_until([(NOW, 2)]) is None
    assert silent_until([(NOW, 0), (NOW, 2), (NOW + DAY, 1)]) == NOW + 2 * DAY
    # Between thresholds another point adds nothing.
    assert silent_until([(NOW, 3), (NOW + 5 * DAY, 1)]) == NOW + DAY
    assert silent_until([(NOW, 3), (NOW + 5 * DAY, 3)]) == NOW + 12 * DAY
    # At the highest every further one silences anew.
    assert silent_until([(NOW, 5), (NOW, 5), (NOW + 40 * DAY, 1)]) == NOW + 70 * DAY
    assert points_at([(NOW, 5)], NOW + 91 * DAY) == 0
