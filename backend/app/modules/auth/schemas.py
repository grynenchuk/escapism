"""Request bodies and responses of the auth module."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.api.schemas import In
from app.modules.auth.models import Session

Password = Field(min_length=10, max_length=200)


# Requests


class Registration(In):
    email: EmailStr
    password: str = Password
    alias: str = Field(min_length=1, max_length=60)
    accept_terms: Literal[True]
    # Whether others may see the person at once. It can be changed later in the settings.
    is_public: bool = False
    # From a friend's link. One that names nobody is ignored.
    invite: str | None = Field(None, max_length=64)


class Credentials(In):
    email: EmailStr
    password: str = Field(max_length=200)


class EmailOnly(In):
    email: EmailStr


class OneTimeToken(In):
    token: str = Field(min_length=10, max_length=200)


class PasswordReset(OneTimeToken):
    password: str = Password


class PasswordChange(In):
    current: str = Field("", max_length=200)
    new: str = Password


# Responses


class SessionOut(BaseModel):
    id: uuid.UUID
    user_agent: str
    created_at: datetime
    last_seen_at: datetime
    current: bool

    @classmethod
    def of(cls, device: Session, current_id: uuid.UUID) -> "SessionOut":
        return cls(
            id=device.id,
            user_agent=device.user_agent,
            created_at=device.created_at,
            last_seen_at=device.last_seen_at,
            current=device.id == current_id,
        )
