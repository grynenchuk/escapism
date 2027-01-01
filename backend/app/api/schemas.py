"""Shapes shared by every module's requests and responses."""

from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, StringConstraints

from app.core.text import keep_indents

# A text whose layout is the writer's own: a work or a post.
Lines = Annotated[
    str,
    StringConstraints(strip_whitespace=False),
    BeforeValidator(lambda value: keep_indents(value) if isinstance(value, str) else value),
]


class In(BaseModel):
    """Unknown fields are refused, so a typo in the client is an error and not a silent no-op."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Page[T](BaseModel):
    items: list[T]
    total: int
