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
    "likes_given": "Вподобані чужі твори",
    "reactions_given": "Реакції на чужі дописи",
    "saves": "Чужі твори на твоїй полиці",
    "following": "Автори, з якими ти дружиш",
    "friends": "Взаємні підписки",
    "replies": "Змістовні відповіді іншим",
    "commenters": "Читачі, які прокоментували твої твори",
    "reposted": "Поширення твоїх творів",
    "best_work": "Вподобань у найулюбленішого твору",
    "views": "Перегляди твоїх творів",
    "genres": "Різні рубрики твоїх творів",
    "chapters": "Опубліковані розділи книжок",
    "characters": "Описані персонажі",
    "communities": "Спільноти, у яких ти є",
    "circle": "Учасників у твоїй спільноті",
    "events_hosted": "Проведені тобою події",
    "chat_days": "Дні розмов у чатах",
    "dialogues": "Листування, де відповіли обоє",
    "visits": "Дні на платформі",
    "visit_streak": "Днів на платформі поспіль",
    "letters": "Відкриті листи",
    "spins": "Оберти колеса фортуни",
    "jackpots": "Джекпоти",
    "collection": "Предмети в колекції",
    "treasures": "Легендарні та міфічні предмети",
    "author_weeks": "Тижні в ролі автора тижня або на видноті",
    "honours": "Отримані досягнення",
    "invited": "Запрошені друзі, які прижилися",
    "full_months": "Пройдені місяці подій",
    "dawn_works": "Твори, опубліковані на світанку",
    "weekdays": "Дні тижня з публікаціями",
    "hours": "Години доби з публікаціями",
    "months": "Місяці року з публікаціями",
    "week_streak": "Тижнів із публікаціями поспіль",
    "festive_days": "Різні свята з публікаціями",
    "poem_words": "Слова у віршах",
    "miniatures": "Вірші-мініатюри, до 30 слів",
    "grand_poems": "Поеми, від 300 слів",
    "night_poems": "Вірші, опубліковані вночі",
    "poem_day": "Найбільше віршів за день",
    "poem_weeks": "Тижнів із віршами поспіль",
    "prose_words": "Слова в прозі",
    "stories": "Оповідання, від 1 000 слів",
    "novellas": "Повісті, від 10 000 слів",
    "prose_weeks": "Тижнів із прозою поспіль",
    "books": "Опубліковані книжки",
}

# Sparks paid once, when an achievement is earned, by its rarity.
REWARDS: dict[str, int] = {"common": 20, "uncommon": 50, "rare": 120, "epic": 300, "legendary": 800}

# Night is from midnight to this hour.
NIGHT_ENDS = 5
# Sizes in words.
MINIATURE, GRAND_POEM = 30, 300
STORY, NOVELLA = 1_000, 10_000
# Dawn follows it, up to this hour.
DAWN_ENDS = 9

# (month, day) of the feasts that have one date every year.
FEASTS: dict[tuple[int, int], str] = {
    (1, 1): "Новий рік",
    (1, 22): "День Соборності",
    (2, 14): "День закоханих",
    (2, 21): "День рідної мови",
    (2, 25): "День народження Лесі Українки",
    (3, 8): "Міжнародний жіночий день",
    (3, 9): "День народження Тараса Шевченка",
    (3, 21): "День поезії",
    (4, 23): "День книги",
    (8, 24): "День Незалежності",
    (8, 27): "День народження Івана Франка",
    (10, 1): "День захисників і захисниць",
    (10, 27): "День української писемності та мови",
    (12, 6): "День Миколая",
    (12, 25): "Різдво",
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


def dawn_count(moments: Iterable[datetime]) -> int:
    """The moments are in local time."""
    return sum(NIGHT_ENDS <= moment.hour < DAWN_ENDS for moment in moments)


def longest_week_streak(days: Iterable[date]) -> int:
    """Weeks in a row, from Monday, that have at least one of the days."""
    mondays = {day - timedelta(days=day.weekday()) for day in days}
    return longest_streak(date.fromordinal(monday.toordinal() // 7) for monday in mondays)


def feasts(days: Iterable[date]) -> int:
    """How many different feasts, of any year, have a publication."""
    return len({(day.month, day.day) for day in days} & FEASTS.keys())


def by_kind(texts: Iterable[tuple[str, int, datetime]]) -> dict[str, int]:
    """What poets and prose writers are known by. A text is its kind, its words and when, in local time, it
    first came out."""
    texts = list(texts)
    poems = [(words, moment) for kind, words, moment in texts if kind == "poetry"]
    prose = [(words, moment) for kind, words, moment in texts if kind == "prose"]
    return {
        "poem_words": sum(words for words, _ in poems),
        "miniatures": sum(words <= MINIATURE for words, _ in poems),
        "grand_poems": sum(words >= GRAND_POEM for words, _ in poems),
        "night_poems": night_count(moment for _, moment in poems),
        "poem_day": busiest_day(moment for _, moment in poems),
        "poem_weeks": longest_week_streak(moment.date() for _, moment in poems),
        "prose_words": sum(words for words, _ in prose),
        "stories": sum(words >= STORY for words, _ in prose),
        "novellas": sum(words >= NOVELLA for words, _ in prose),
        "prose_weeks": longest_week_streak(moment.date() for _, moment in prose),
    }


def busiest_day(moments: Iterable[datetime]) -> int:
    return max(Counter(moment.date() for moment in moments).values(), default=0)


def full_years(since: date, today: date) -> int:
    return max(0, today.year - since.year - ((today.month, today.day) < (since.month, since.day)))
