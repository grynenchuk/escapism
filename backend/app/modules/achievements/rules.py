"""The rule engine. A rule is a list of conditions on measured numbers; all must hold.

A new kind of number is one entry in `METRICS` and one line where `service.measure` counts it. A new
achievement or rank made of existing numbers needs no code at all.
"""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

METRICS: dict[str, str] = {
    "works": "Опубліковані твори",
    "poems": "Вірші",
    "prose": "Прозові твори",
    "words": "Написані слова",
    "active_days": "Дні творчої активності",
    "streak": "Найдовша серія днів поспіль",
    "contests": "Участь у конкурсах",
    "wins": "Перемоги",
    "duels": "Проведені дуелі",
    "duel_wins": "Перемоги в дуелях",
    "awards": "Нагороди",
    "project_posts": "Дописи в спільнотах і подіях",
    "events_joined": "Участь у подіях",
    "initiatives": "Участь у літературних ініціативах",
    "years": "Років на платформі",
}


@dataclass(frozen=True)
class Progress:
    metric: str
    value: int
    threshold: int

    @property
    def met(self) -> bool:
        return self.value >= self.threshold


def progress(conditions: Iterable[Mapping[str, Any]], metrics: Mapping[str, int]) -> list[Progress]:
    return [
        Progress(c["metric"], metrics.get(c["metric"], 0), int(c["threshold"]))
        for c in conditions
        if c["metric"] in METRICS
    ]


def satisfied(conditions: Sequence[Mapping[str, Any]], metrics: Mapping[str, int]) -> bool:
    """A rule with no condition, or with one that names no known number, is never met by itself."""
    found = progress(conditions, metrics)
    return bool(conditions) and len(found) == len(conditions) and all(item.met for item in found)


def longest_streak(days: Iterable[date]) -> int:
    best = run = 0
    previous: date | None = None
    for day in sorted(set(days)):
        run = run + 1 if previous is not None and day - previous == timedelta(days=1) else 1
        best, previous = max(best, run), day
    return best


def full_years(since: date, today: date) -> int:
    return max(0, today.year - since.year - ((today.month, today.day) < (since.month, since.day)))
