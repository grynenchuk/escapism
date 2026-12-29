from typing import Any, Literal

from app.api.schemas import In


class Snow(In):
    on: bool
    amount: Literal["light", "medium", "thick"]


class Garland(In):
    on: bool
    tone: Literal["warm", "festive"]


class Decor(In):
    """
    Every effect of the site. To add one: describe it here, give it a value in OFF, and draw it in
    frontend/src/features/decor.
    """

    snow: Snow
    garland: Garland


# How an effect is until someone saves it.
OFF: dict[str, Any] = {
    "snow": {"on": False, "amount": "light"},
    "garland": {"on": False, "tone": "warm"},
}
