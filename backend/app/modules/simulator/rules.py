"""The game itself: its numbers, its texts and what each move does. Nothing here touches the database.

Carried over from the old site (dist/app.js, simulator.js, dossier.js). Every move takes a `Game` and returns
a new one; chance comes from the generator passed in, so tests can fix it.
"""

import math
import random
from dataclasses import dataclass, replace
from enum import StrEnum
from typing import Literal, TypedDict

from app.core.errors import Conflict

RULES_VERSION = 1

WEEK_HOURS = 20
MAX_INSPIRATION = 100
WEEKLY_INSPIRATION = 10
ACTIONS_PER_WEEK = 2
AVATARS = 8

START_MONEY = 2500
START_INSPIRATION = 70
START_SKILL = 10
START_CHARISMA = 10

FIRST_MESSAGE = "Перший тиждень починається. Твоя історія у твоїх руках."
NEW_WEEK_MESSAGE = "Новий тиждень. Ти відновив трохи натхнення і знову маєш 20 годин."

City = Literal[
    "Львів",
    "Вінниця",
    "Київ",
    "Одеса",
    "Харків",
    "Дніпро",
    "Луцьк",
    "Чернівці",
    "Тернопіль",
    "Івано-Франківськ",
]
Style = Literal[
    "Лірична поезія",
    "Філософська поезія",
    "Урбаністична поезія",
    "Верлібр",
    "Громадянська поезія",
    "Іронічна поезія",
    "Експериментальна проза",
    "Сучасна проза",
]


class Gender(StrEnum):
    MALE = "male"
    FEMALE = "female"


class Direction(StrEnum):
    POETRY = "poetry"
    PROSE = "prose"


class Goal(StrEnum):
    COLLECTION = "collection"
    VOICE = "voice"
    WEALTH = "wealth"
    STAGE = "stage"
    READERS = "reputation"


class Sheet(StrEnum):
    """The paper a text was written on. Only its look: it changes nothing in the game."""

    RAIN = "rain"
    LETTER = "letter"
    SILENCE = "silence"
    TRAIN = "train"
    HERBARIUM = "herbarium"


TOPICS = {
    Direction.POETRY: (
        "Місто після дощу",
        "Лист, який так і не надіслали",
        "Тиша між словами",
        "Дорога додому",
    ),
    Direction.PROSE: (
        "Зустріч, що змінила все",
        "Місто, яке зберігає таємницю",
        "Лист із минулого",
        "Несподіване повернення",
    ),
}


class ActionId(StrEnum):
    WORK = "work"
    WRITE = "write"
    READ = "read"
    REST = "rest"


class Offer(TypedDict):
    """The terms of one action, rolled before the player decides."""

    time: int
    inspiration: int
    money: int
    skill: int


@dataclass(frozen=True)
class Action:
    name: str
    description: str
    log: str
    time: tuple[int, int]
    inspiration: tuple[int, int]
    money: tuple[int, int] = (0, 0)
    skill: tuple[int, int] = (0, 0)


ACTIONS: dict[ActionId, Action] = {
    ActionId.WORK: Action(
        "Попрацювати",
        "Заробити гроші, витративши час і сили.",
        "Робочий день позаду. Ти заробив гроші, але трохи втомився.",
        time=(7, 9),
        inspiration=(-12, -7),
        money=(950, 1400),
    ),
    ActionId.WRITE: Action(
        "Писати",
        "Попрацювати над новим твором.",
        "Ти присвятив час творчості. З’явилася нова чернетка, а майстерність зросла.",
        time=(3, 5),
        inspiration=(-17, -11),
        skill=(1, 3),
    ),
    ActionId.READ: Action(
        "Читати та навчатися",
        "Знайти нові ідеї й розвинути майстерність.",
        "Чужі історії відкрили тобі нові ідеї.",
        time=(2, 4),
        inspiration=(3, 10),
        skill=(1, 3),
    ),
    ActionId.REST: Action(
        "Відпочити",
        "Відновити натхнення і побути наодинці.",
        "Ти дав собі час перепочити. Натхнення повертається.",
        time=(3, 5),
        inspiration=(14, 23),
    ),
}


@dataclass(frozen=True)
class Choice:
    label: str
    cost: str
    log: str
    time: int = 0
    money: int = 0
    inspiration: int = 0
    reputation: int = 0
    followers: int = 0
    skill: int = 0


@dataclass(frozen=True)
class Situation:
    title: str
    text: str
    choices: tuple[Choice, Choice]


SITUATIONS: tuple[Situation, ...] = (
    Situation(
        "Один вільний вечір",
        "Завтра дедлайн, а на роботі пропонують додаткову зміну. На обидва плани часу не вистачить.",
        (
            Choice(
                "Взяти зміну",
                "4 год · +600 ₴",
                "Ти попрацював понаднормово й заробив додаткові гроші.",
                time=4,
                money=600,
            ),
            Choice(
                "Побути з текстом",
                "3 год · +8 натхнення",
                "Тихий вечір із текстом повернув тобі натхнення.",
                time=3,
                inspiration=8,
            ),
        ),
    ),
    Situation(
        "Неочікувана поломка",
        "Дорогою додому зламалися навушники. Можна замінити їх або поки обійтися без музики.",
        (
            Choice(
                "Купити нові",
                "−300 ₴ · +8 натхнення",
                "Нова музика допомогла знову налаштуватися на творчість.",
                money=-300,
                inspiration=8,
            ),
            Choice(
                "Побути в тиші",
                "Без витрат · +2 натхнення",
                "Тиша виявилася нагодою почути власні думки.",
                inspiration=2,
            ),
        ),
    ),
    Situation(
        "Запрошення на читання",
        (
            "Невеликий творчий вечір шукає авторів. "
            "Організатори не обіцяють гонорару, але це шанс зустріти читачів."
        ),
        (
            Choice(
                "Виступити",
                "4 год · +5 репутації · +8 підписників",
                "Ти прочитав свої тексти й познайомився з кількома слухачами.",
                time=4,
                reputation=5,
                followers=8,
            ),
            Choice(
                "Залишитися вдома",
                "Без витрат · +5 натхнення",
                "Ти залишив вечір для себе й відновив сили.",
                inspiration=5,
            ),
        ),
    ),
    Situation(
        "Сумнів перед публікацією",
        "Чернетка готова, але ти не впевнений, чи варто її показувати.",
        (
            Choice(
                "Поділитися уривком",
                "2 год · −5 натхнення · +6 підписників",
                "Уривок знайшов перших зацікавлених читачів.",
                time=2,
                inspiration=-5,
                followers=6,
            ),
            Choice(
                "Відкласти до завтра",
                "1 год · +2 майстерності",
                "Ти уважно перечитав чернетку і помітив, що хочеш змінити.",
                time=1,
                skill=2,
            ),
        ),
    ),
    Situation(
        "Прогулянка містом",
        "Випав вільний ранок. Можна подивитися на місто без поспіху або взяти невелике замовлення.",
        (
            Choice(
                "Прогулятися",
                "3 год · +15 натхнення",
                "Прогулянка подарувала кілька нових образів.",
                time=3,
                inspiration=15,
            ),
            Choice(
                "Взяти замовлення",
                "4 год · +500 ₴",
                "Додаткове замовлення трохи полегшило фінансові турботи.",
                time=4,
                money=500,
            ),
        ),
    ),
    Situation(
        "Книжка, яку радять друзі",
        "У книгарні є збірка, про яку всі говорять. Можна купити її або пошукати в бібліотеці.",
        (
            Choice(
                "Купити збірку",
                "−250 ₴ · +10 натхнення",
                "Нова книжка стала джерелом натхнення.",
                money=-250,
                inspiration=10,
            ),
            Choice(
                "Піти до бібліотеки",
                "2 год · +5 натхнення",
                "У бібліотеці ти знайшов книжку й нові ідеї.",
                time=2,
                inspiration=5,
            ),
        ),
    ),
    Situation(
        "Повідомлення від читача",
        "Незнайома людина написала, що твій текст її зачепив. Відповісти зараз чи повернутися до роботи?",
        (
            Choice(
                "Подякувати читачеві",
                "1 год · +3 репутації",
                "Тепла розмова нагадала, навіщо ти пишеш.",
                time=1,
                reputation=3,
            ),
            Choice(
                "Продовжити працювати",
                "Без витрат · +3 натхнення",
                "Слова читача залишилися з тобою протягом дня.",
                inspiration=3,
            ),
        ),
    ),
    Situation(
        "Тиждень без сил",
        "Робочі справи накопичилися, а думки плутаються. Вільний вечір можна витратити по-різному.",
        (
            Choice(
                "Дати собі відпочинок",
                "3 год · +18 натхнення",
                "Відпочинок допоміг відчути ґрунт під ногами.",
                time=3,
                inspiration=18,
            ),
            Choice(
                "Завершити підробіток",
                "4 год · +550 ₴ · −8 натхнення",
                "Ти завершив підробіток, хоча й відчув утому.",
                time=4,
                money=550,
                inspiration=-8,
            ),
        ),
    ),
)


class WeekState(TypedDict):
    """What lasts only until the week ends."""

    offers: dict[str, Offer]
    counts: dict[str, int]
    event_done: bool
    topic: str


@dataclass(frozen=True)
class Game:
    direction: Direction
    week: int
    hours: int
    inspiration: int
    money: int
    reputation: int
    followers: int
    skill: int
    charisma: int
    income_total: int
    income_literary: int
    has_channel: bool
    week_state: WeekState
    message: str


@dataclass(frozen=True)
class Work:
    """A text written in the game."""

    title: str
    body: str
    quality: int
    week: int


def _between(rng: random.Random, bounds: tuple[int, int]) -> int:
    return rng.randint(*bounds)


def roll_offer(action: ActionId, rng: random.Random) -> Offer:
    terms = ACTIONS[action]
    return Offer(
        time=_between(rng, terms.time),
        inspiration=_between(rng, terms.inspiration),
        money=_between(rng, terms.money),
        skill=_between(rng, terms.skill),
    )


def new_week_state(direction: Direction, rng: random.Random) -> WeekState:
    return WeekState(
        offers={action.value: roll_offer(action, rng) for action in ACTIONS},
        counts={},
        event_done=False,
        topic=rng.choice(TOPICS[direction]),
    )


def new_game(direction: Direction, rng: random.Random) -> Game:
    return Game(
        direction=direction,
        week=1,
        hours=WEEK_HOURS,
        inspiration=START_INSPIRATION,
        money=START_MONEY,
        reputation=0,
        followers=0,
        skill=START_SKILL,
        charisma=START_CHARISMA,
        income_total=0,
        income_literary=0,
        has_channel=False,
        week_state=new_week_state(direction, rng),
        message=FIRST_MESSAGE,
    )


def situation_of(week: int) -> Situation:
    return SITUATIONS[(week - 1) % len(SITUATIONS)]


def _clamp(inspiration: int) -> int:
    return max(0, min(MAX_INSPIRATION, inspiration))


def _shortage(game: Game, time: int, inspiration: int, money: int = 0) -> str | None:
    """Why the player cannot pay for a move, or None when they can."""
    if game.hours < time:
        return "Бракує часу цього тижня."
    if game.inspiration + min(inspiration, 0) < 0:
        return "Бракує натхнення."
    if game.money + min(money, 0) < 0:
        return "Бракує грошей."
    return None


def action_block(game: Game, action: ActionId) -> str | None:
    if game.week_state["counts"].get(action, 0) >= ACTIONS_PER_WEEK:
        return "Цю дію вже виконано двічі за тиждень."
    offer = game.week_state["offers"][action]
    return _shortage(game, offer["time"], offer["inspiration"])


def choice_block(game: Game, choice: Choice) -> str | None:
    if game.week_state["event_done"]:
        return "Подію цього тижня вже завершено."
    if choice.followers and not game.has_channel:
        return "Потрібен творчий канал."
    return _shortage(game, choice.time, choice.inspiration, choice.money)


def quality_of(skill: int, inspiration: int, roll: int) -> int:
    """The game score of a text. It does not read the text."""
    # floor(x + 0.5) rounds halves up, as the old game did; round() would not.
    return max(1, min(100, math.floor(skill * 0.5 + inspiration * 0.45 + 15 + roll + 0.5)))


def _perform(game: Game, action: ActionId, rng: random.Random, message: str) -> Game:
    """Pay for an action, take what it gives and roll the terms of the next one."""
    blocked = action_block(game, action)
    if blocked:
        raise Conflict(blocked, "move_unavailable")
    offer = game.week_state["offers"][action]
    week_state = WeekState(
        offers={**game.week_state["offers"], action.value: roll_offer(action, rng)},
        counts={**game.week_state["counts"], action.value: game.week_state["counts"].get(action, 0) + 1},
        event_done=game.week_state["event_done"],
        topic=rng.choice(TOPICS[game.direction]) if action is ActionId.WRITE else game.week_state["topic"],
    )
    return replace(
        game,
        hours=game.hours - offer["time"],
        inspiration=_clamp(game.inspiration + offer["inspiration"]),
        money=game.money + offer["money"],
        income_total=game.income_total + offer["money"],
        skill=game.skill + offer["skill"],
        week_state=week_state,
        message=message,
    )


def act(game: Game, action: ActionId, rng: random.Random) -> Game:
    """Work, read or rest. Writing has a title and goes through `write`."""
    if action is ActionId.WRITE:
        raise Conflict("Дай назву своєму твору.", "title_required")
    offer = game.week_state["offers"][action]
    gained = f"{offer['time']} год, {offer['inspiration']:+d} натхнення"
    if offer["money"]:
        gained += f", +{offer['money']} ₴"
    if offer["skill"]:
        gained += f", +{offer['skill']} майстерності"
    return _perform(game, action, rng, f"{ACTIONS[action].log} ({gained}).")


def write(game: Game, title: str, body: str, rng: random.Random) -> tuple[Game, Work]:
    after = _perform(game, ActionId.WRITE, rng, f"Твір «{title}» збережено.")
    # The score uses the state the player sat down to write in, before the cost is paid.
    quality = quality_of(game.skill, game.inspiration, rng.randint(-5, 5))
    return after, Work(title=title, body=body, quality=quality, week=game.week)


def resolve_event(game: Game, index: int) -> Game:
    choice = situation_of(game.week).choices[index]
    blocked = choice_block(game, choice)
    if blocked:
        raise Conflict(blocked, "move_unavailable")
    return replace(
        game,
        hours=game.hours - choice.time,
        money=game.money + choice.money,
        income_total=game.income_total + max(choice.money, 0),
        inspiration=_clamp(game.inspiration + choice.inspiration),
        reputation=game.reputation + choice.reputation,
        followers=game.followers + choice.followers,
        skill=game.skill + choice.skill,
        week_state={**game.week_state, "event_done": True},
        message=choice.log,
    )


def end_week(game: Game, rng: random.Random) -> Game:
    return replace(
        game,
        week=game.week + 1,
        hours=WEEK_HOURS,
        inspiration=_clamp(game.inspiration + WEEKLY_INSPIRATION),
        week_state=new_week_state(game.direction, rng),
        message=NEW_WEEK_MESSAGE,
    )
