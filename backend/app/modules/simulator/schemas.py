"""Shapes of the simulator's requests and answers. The client names a move; every number is the server's."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field

from app.api.schemas import In
from app.modules.simulator import rules
from app.modules.simulator.models import SimCharacter, SimWork

Avatar = Annotated[int, Field(ge=0, lt=rules.AVATARS)]


class SimDossierIn(In):
    """What the player may change at any time."""

    city: rules.City | Literal[""] = ""
    style: rules.Style | Literal[""] = ""
    goal: rules.Goal | Literal[""] = ""
    avatar_index: Avatar = 0


class SimCharacterIn(SimDossierIn):
    name: str = Field(min_length=1, max_length=70)
    nickname: str = Field(min_length=1, max_length=40)
    job: str = Field(default="", max_length=80)
    story: str = Field(default="", max_length=500)
    gender: rules.Gender
    direction: rules.Direction


class MoveBase(In):
    # Made by the client for each press, so a repeated request is not a second move.
    request_id: uuid.UUID
    # The version of the state the player was looking at.
    version: int = Field(ge=1)


class ActionMove(MoveBase):
    type: Literal["action"]
    action: rules.ActionId
    # Only for writing.
    title: str = Field(default="", max_length=100)
    body: str = Field(default="", max_length=12_000)
    sheet: rules.Sheet | Literal[""] = ""


class EventMove(MoveBase):
    type: Literal["event"]
    choice: int = Field(ge=0, le=1)


class EndWeekMove(MoveBase):
    type: Literal["end_week"]


MoveIn = Annotated[ActionMove | EventMove | EndWeekMove, Field(discriminator="type")]


class SimCharacterOut(In):
    name: str
    nickname: str
    job: str
    story: str
    gender: rules.Gender
    direction: rules.Direction
    city: str
    style: str
    goal: str
    avatar_index: int

    @classmethod
    def of(cls, row: SimCharacter) -> "SimCharacterOut":
        return cls.model_validate({name: getattr(row, name) for name in cls.model_fields})


class SimStatsOut(In):
    week: int
    hours: int
    inspiration: int
    money: int
    reputation: int
    followers: int
    skill: int
    charisma: int


class SimActionOut(In):
    id: rules.ActionId
    name: str
    description: str
    # The terms on offer now: hours to spend and how each number changes.
    time: int
    inspiration: int
    money: int
    skill: int
    done: int
    limit: int
    # Why it cannot be done, or null when it can.
    blocked: str | None


class SimChoiceOut(In):
    label: str
    cost: str
    blocked: str | None


class SimEventOut(In):
    title: str
    text: str
    done: bool
    choices: list[SimChoiceOut]


class SimulatorOut(In):
    version: int
    message: str
    character: SimCharacterOut
    stats: SimStatsOut
    actions: list[SimActionOut]
    event: SimEventOut
    # A theme offered for the next text.
    topic: str

    @classmethod
    def of(cls, row: SimCharacter, game: rules.Game) -> "SimulatorOut":
        week = game.week_state
        situation = rules.situation_of(game.week)
        actions = [
            SimActionOut(
                id=action_id,
                name=action.name,
                description=action.description,
                **week["offers"][action_id],
                done=week["counts"].get(action_id, 0),
                limit=rules.ACTIONS_PER_WEEK,
                blocked=rules.action_block(game, action_id),
            )
            for action_id, action in rules.ACTIONS.items()
        ]
        event = SimEventOut(
            title=situation.title,
            text=situation.text,
            done=week["event_done"],
            choices=[
                SimChoiceOut(label=item.label, cost=item.cost, blocked=rules.choice_block(game, item))
                for item in situation.choices
            ],
        )
        return cls(
            version=row.version,
            message=game.message,
            character=SimCharacterOut.of(row),
            stats=SimStatsOut.model_validate(
                {name: getattr(game, name) for name in SimStatsOut.model_fields}
            ),
            actions=actions,
            event=event,
            topic=week["topic"],
        )


class SimWorkOut(In):
    id: int
    title: str
    body: str
    quality: int | None
    week: int
    sheet: rules.Sheet | Literal[""]
    created_at: datetime

    @classmethod
    def of(cls, row: SimWork) -> "SimWorkOut":
        return cls.model_validate({name: getattr(row, name) for name in cls.model_fields})
