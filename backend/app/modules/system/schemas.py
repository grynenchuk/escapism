"""Responses of the health checks."""

from typing import TYPE_CHECKING, Literal

from pydantic import BaseModel

if TYPE_CHECKING:
    from app.modules.system.service import Health

State = Literal["ok", "failed"]


class Live(BaseModel):
    status: Literal["ok"]


class Readiness(BaseModel):
    status: State
    database: State
    redis: State

    @classmethod
    def of(cls, health: "Health") -> "Readiness":
        return cls(status="ok" if health.ready else "failed", database=health.database, redis=health.redis)
