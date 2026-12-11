from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import EmailStr, Field

from app.models import Profile, User
from app.schemas.common import Image, In, Out, PersonOut, Text

Password = Field(min_length=10, max_length=200)


class RegisterIn(In):
    email: EmailStr
    password: str = Password
    alias: Text(60, 1)
    accept_terms: Literal[True]


class LoginIn(In):
    email: EmailStr
    password: str = Field(max_length=200)


class EmailIn(In):
    email: EmailStr


class TokenIn(In):
    token: Text(200, 10)


class ResetIn(TokenIn):
    password: str = Password


class ChangePasswordIn(In):
    current: str = Field("", max_length=200)
    new: str = Password


class DeleteAccountIn(In):
    email: str


class ReaderSettings(In):
    font: Literal["literata", "lora", "neucha", "plex_mono"] = "literata"
    size: int = Field(19, ge=15, le=28)
    leading: float = Field(1.65, ge=1.3, le=2.2)
    width: Literal["narrow", "normal", "wide"] = "normal"
    theme: Literal["light", "sepia", "dark"] = "light"


class ProfileIn(In):
    alias: Text(60, 1) | None = None
    name: Text(70) | None = None
    slug: Text(40) | None = None
    story: Text(1000) | None = None
    city: Text(100) | None = None
    social: Text(500) | None = None
    directions: list[str] | None = Field(None, max_length=12)
    photo_id: UUID | None = None
    is_public: bool | None = None
    email_notifications: bool | None = None
    reader_settings: ReaderSettings | None = None


class MeOut(Out):
    id: UUID
    email: str
    email_verified: bool
    has_password: bool
    has_google: bool
    email_notifications: bool
    alias: str
    name: str
    slug: str
    story: str
    city: str
    social: str
    directions: list[str]
    photo: Image | None
    is_public: bool
    reader_settings: ReaderSettings
    roles: list[str]
    permissions: list[str]
    unread: int

    @classmethod
    def of(cls, user: User, unread: int) -> "MeOut":
        p = user.profile
        return cls(
            id=user.id,
            email=user.email,
            email_verified=user.email_verified_at is not None,
            has_password=user.password_hash is not None,
            has_google=user.google_sub is not None,
            email_notifications=user.email_notifications,
            alias=p.alias,
            name=p.name,
            slug=p.slug,
            story=p.story,
            city=p.city,
            social=p.social,
            directions=p.directions,
            photo=Image.of(p.photo),
            is_public=p.is_public,
            reader_settings=ReaderSettings.model_validate(p.reader_settings),
            roles=user.roles,
            permissions=sorted(user.permissions),
            unread=unread,
        )


class SessionOut(Out):
    id: UUID
    user_agent: str
    created_at: datetime
    last_seen_at: datetime
    current: bool = False


class AuthorCard(PersonOut):
    city: str
    directions: list[str]
    works: int

    @classmethod
    def of_author(cls, profile: Profile, works: int) -> "AuthorCard":
        person = PersonOut.of(profile)
        return cls(**dict(person), city=profile.city, directions=profile.directions, works=works)


class AuthorOut(AuthorCard):
    name: str
    story: str
    social: str
    followers: int
    following: bool
