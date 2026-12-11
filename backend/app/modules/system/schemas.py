from typing import Literal

from pydantic import BaseModel

State = Literal["ok", "failed"]


class Live(BaseModel):
    status: Literal["ok"]


class Readiness(BaseModel):
    status: State
    database: State
    redis: State
