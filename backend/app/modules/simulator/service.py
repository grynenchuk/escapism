"""Who may move, and keeping each move whole: lock the character, apply a rule, store the result."""

import random
from typing import Any, cast

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.simulator import rules
from app.modules.simulator.models import SimCharacter, SimMove, SimWork
from app.modules.simulator.repository import SimulatorRepository
from app.modules.simulator.schemas import (
    ActionMove,
    EndWeekMove,
    EventMove,
    MoveIn,
    SimCharacterIn,
    SimDossierIn,
)
from app.modules.users.models import User

# The game has nothing to hide from its player, so ordinary randomness is enough.
_RNG = random.Random()

# The fields of a Game that are columns of the character under the same names.
_STATS = (
    "week",
    "hours",
    "inspiration",
    "money",
    "reputation",
    "followers",
    "skill",
    "charisma",
    "income_total",
    "income_literary",
)


def _game(row: SimCharacter) -> rules.Game:
    return rules.Game(
        direction=rules.Direction(row.direction),
        # The channel arrives in a later stage.
        has_channel=False,
        week_state=cast(rules.WeekState, row.week_state),
        message=row.last_message,
        **{name: getattr(row, name) for name in _STATS},
    )


def _columns(game: rules.Game) -> dict[str, Any]:
    return {
        **{name: getattr(game, name) for name in _STATS},
        "week_state": dict(game.week_state),
        "last_message": game.message,
    }


async def _mine(repository: SimulatorRepository, user: User, *, lock: bool = False) -> SimCharacter:
    character = await repository.character(user.id, lock=lock)
    if character is None:
        raise NotFound("Персонажа ще не створено.")
    return character


async def state(session: AsyncSession, user: User) -> tuple[SimCharacter, rules.Game]:
    character = await _mine(SimulatorRepository(session), user)
    return character, _game(character)


async def create(session: AsyncSession, user: User, data: SimCharacterIn) -> tuple[SimCharacter, rules.Game]:
    repository = SimulatorRepository(session)
    game = rules.new_game(data.direction, _RNG)
    values = {
        "user_id": user.id,
        "rules_version": rules.RULES_VERSION,
        **data.model_dump(),
        **_columns(game),
    }
    if not await repository.add_character(values):
        raise Conflict("Персонажа вже створено.", "character_exists")
    await session.commit()
    return await state(session, user)


async def update_dossier(
    session: AsyncSession, user: User, data: SimDossierIn
) -> tuple[SimCharacter, rules.Game]:
    character = await _mine(SimulatorRepository(session), user, lock=True)
    for name, value in data.model_dump().items():
        setattr(character, name, value)
    await session.commit()
    return character, _game(character)


async def restart(session: AsyncSession, user: User) -> None:
    """Delete the character and its progress. Texts written in the game stay."""
    repository = SimulatorRepository(session)
    await repository.delete_character(await _mine(repository, user, lock=True))
    await session.commit()


async def move(session: AsyncSession, user: User, data: MoveIn) -> tuple[SimCharacter, rules.Game]:
    repository = SimulatorRepository(session)
    character = await _mine(repository, user, lock=True)
    # A repeat of a move already made answers with the state as it is now.
    if await repository.has_move(character.id, data.request_id):
        return character, _game(character)
    if data.version != character.version:
        raise Conflict("Гра вже змінилася в іншій вкладці. Оновлюємо.", "stale_version")

    game = _game(character)
    match data:
        case ActionMove(action=rules.ActionId.WRITE):
            if not data.title:
                raise Conflict("Дай назву своєму твору.", "title_required")
            game, work = rules.write(game, data.title, data.body, _RNG)
            repository.add_work(
                SimWork(
                    user_id=user.id,
                    title=work.title,
                    body=work.body,
                    quality=work.quality,
                    week=work.week,
                    sheet=data.sheet,
                )
            )
        case ActionMove():
            game = rules.act(game, data.action, _RNG)
        case EventMove():
            game = rules.resolve_event(game, data.choice)
        case EndWeekMove():
            game = rules.end_week(game, _RNG)

    for name, value in _columns(game).items():
        setattr(character, name, value)
    character.version += 1
    repository.add_move(SimMove(character_id=character.id, request_id=data.request_id, type=data.type))
    await session.commit()
    return character, game


async def works(session: AsyncSession, user: User, limit: int, offset: int) -> tuple[list[SimWork], int]:
    return await SimulatorRepository(session).works(user.id, limit, offset)
