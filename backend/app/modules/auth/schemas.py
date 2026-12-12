import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.api.schemas import In

Password = Field(min_length=10, max_length=200)


class Registration(In):
    email: EmailStr
    password: str = Password
    alias: str = Field(min_length=1, max_length=60)
    accept_terms: Literal[True]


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


class SessionOut(BaseModel):
    id: uuid.UUID
    user_agent: str
    created_at: datetime
    last_seen_at: datetime
    current: bool
