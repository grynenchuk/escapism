"""Shapes shared by every module's requests and responses."""

from pydantic import BaseModel, ConfigDict


class In(BaseModel):
    """Unknown fields are refused, so a typo in the client is an error and not a silent no-op."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Page[T](BaseModel):
    items: list[T]
    total: int
