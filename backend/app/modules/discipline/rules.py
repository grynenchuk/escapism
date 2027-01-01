"""When points for breaking the rules take away writing for a while. Pure, so a change here is the whole
change; the rules page repeats the numbers."""

from collections.abc import Iterable
from datetime import datetime, timedelta

# How long a violation counts.
COUNTS_FOR = timedelta(days=90)
# Reaching so many points: silent for so long. The highest first.
SILENCES = ((10, timedelta(days=30)), (6, timedelta(days=7)), (3, timedelta(days=1)))


def points_at(violations: Iterable[tuple[datetime, int]], moment: datetime) -> int:
    return sum(points for at, points in violations if moment - COUNTS_FOR < at <= moment)


def silent_until(violations: Iterable[tuple[datetime, int]]) -> datetime | None:
    """Until when the person may not write, by what stands against them; it may be in the past. A silence
    begins when a threshold is reached, and with every further violation at the highest one."""
    found = sorted(violations)
    until: datetime | None = None
    for number, (at, points) in enumerate(found):
        if not points:
            continue
        total = points_at(found[: number + 1], at)
        for threshold, length in SILENCES:
            reached = total >= threshold
            if reached and (total - points < threshold or threshold == SILENCES[0][0]):
                until = max(until or at + length, at + length)
                break
    return until
