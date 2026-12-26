"""The rule engine. A rule is a list of conditions on measured numbers; all must hold.

A new kind of number is one entry in `METRICS` and one line where `service.measure` counts it. A new
achievement or rank made of existing numbers needs no code at all.
"""

from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from itertools import pairwise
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
    "night_works": "Твори, опубліковані вночі",
    "best_day": "Найбільше творів за день",
    "longest_work": "Слів у найдовшому творі",
    "seasons": "Пори року з публікаціями",
    "comeback": "Днів тиші перед поверненням",
    "finished_works": "Дочитані чужі твори",
    "reposts": "Поширені чужі твори",
    "reviewed_works": "Чужі твори з твоїм відгуком",
    "quoted_works": "Чужі твори з відгуком на цитату",
    "votes": "Голосування в конкурсах і дуелях",
    "judged": "Оцінені в журі роботи",
    "likes_received": "Вподобання твоїх творів",
    "followers": "Підписники",
}

# Sparks paid once, when an achievement is earned, by its rarity.
REWARDS: dict[str, int] = {"common": 20, "uncommon": 50, "rare": 120, "epic": 300, "legendary": 800}

# Night is from midnight to this hour.
NIGHT_ENDS = 5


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


def series(conditions: Sequence[Mapping[str, Any]]) -> tuple[str, int] | None:
    """The number and the goal of a rule about one number: such rules are steps of one ladder."""
    if len(conditions) != 1 or conditions[0]["metric"] not in METRICS:
        return None
    return conditions[0]["metric"], int(conditions[0]["threshold"])


def longest_streak(days: Iterable[date]) -> int:
    best = run = 0
    previous: date | None = None
    for day in sorted(set(days)):
        run = run + 1 if previous is not None and day - previous == timedelta(days=1) else 1
        best, previous = max(best, run), day
    return best


def longest_pause(days: Iterable[date]) -> int:
    """The most days between two publications: a silence counts only once it was broken."""
    ordered = sorted(set(days))
    return max(((after - before).days for before, after in pairwise(ordered)), default=0)


def seasons(days: Iterable[date]) -> int:
    """How many of the four seasons, of any year, have a publication."""
    return len({day.month % 12 // 3 for day in days})


def night_count(moments: Iterable[datetime]) -> int:
    """The moments are in local time."""
    return sum(moment.hour < NIGHT_ENDS for moment in moments)


def busiest_day(moments: Iterable[datetime]) -> int:
    return max(Counter(moment.date() for moment in moments).values(), default=0)


def full_years(since: date, today: date) -> int:
    return max(0, today.year - since.year - ((today.month, today.day) < (since.month, since.day)))
