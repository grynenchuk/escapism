"""Request bodies and responses of the users module. Responses are built from rows with `of`."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.api.schemas import In
from app.modules.publications.publishing import may_publish
from app.modules.users.appearance import is_premium, public_appearance, worn
from app.modules.users.models import Role, User, UserStatus
from app.modules.users.permissions import Permission, permissions_of, roles_of, standing_of

# Responses


class Me(BaseModel):
    id: uuid.UUID
    email: str
    email_verified: bool
    has_password: bool
    has_google: bool
    alias: str
    slug: str
    is_public: bool
    bio: str
    social_url: str
    roles: list[Role]
    permissions: list[Permission]
    may_publish_directly: bool
    # Everything worn, including what only the owner sees (theme, font, background).
    appearance: dict[str, str]
    # Null when there is no Premium now.
    premium_until: datetime | None
    # False: the walk through the site is still to be offered.
    toured: bool
    # Whether the editors may work with their texts.
    editorial_ok: bool
    # Premium: not counted among those on the site.
    hide_online: bool

    @classmethod
    def of(cls, user: User) -> "Me":
        profile = user.profile
        return cls(
            id=user.id,
            email=user.email,
            email_verified=user.email_verified_at is not None,
            has_password=user.password_hash is not None,
            has_google=user.google_sub is not None,
            alias=profile.alias,
            slug=profile.slug,
            is_public=profile.is_public,
            bio=profile.bio,
            social_url=profile.social_url,
            roles=roles_of(user),
            permissions=sorted(permissions_of(user)),
            may_publish_directly=may_publish(standing_of(profile)),
            appearance=worn(profile.appearance, profile.premium_until),
            premium_until=profile.premium_until if is_premium(profile.premium_until) else None,
            toured=profile.toured_at is not None,
            editorial_ok=profile.editorial_ok,
            hide_online=profile.hide_online,
        )


# Requests


class TourEnd(BaseModel):
    # Walked to the end, not refused.
    finished: bool


class ProfileChange(In):
    alias: str | None = Field(None, min_length=1, max_length=60)
    slug: str | None = Field(None, min_length=3, max_length=40)
    is_public: bool | None = None
    bio: str | None = Field(None, max_length=600)
    social_url: str | None = Field(None, max_length=500)
    editorial_ok: bool | None = None
    hide_online: bool | None = None


class OnlineOut(BaseModel):
    count: int


class DeleteAccount(In):
    email: str = Field(max_length=254)


class UserSummary(BaseModel):
    id: uuid.UUID
    email: str
    alias: str
    slug: str
    status: UserStatus
    status_reason: str | None
    roles: list[Role]
    email_verified: bool
    created_at: datetime
    last_seen_at: datetime | None
    # What others see next to the name, the person's picture included.
    appearance: dict[str, str]

    @classmethod
    def of(cls, user: User) -> "UserSummary":
        return cls(
            id=user.id,
            email=user.email,
            alias=user.profile.alias,
            slug=user.profile.slug,
            status=UserStatus(user.status),
            status_reason=user.status_reason,
            roles=roles_of(user),
            email_verified=user.email_verified_at is not None,
            created_at=user.created_at,
            last_seen_at=user.last_seen_at,
            appearance=public_appearance(user.profile.appearance, user.profile.premium_until),
        )


class UserListItem(UserSummary):
    published_works: int

    @classmethod
    def listed(cls, user: User, published_works: int) -> "UserListItem":
        return cls(**UserSummary.of(user).model_dump(), published_works=published_works)


class RolesChange(In):
    roles: set[Role] = Field(max_length=6)


class Suspension(In):
    reason: str = Field(min_length=3, max_length=500)


UserSort = Literal["newest", "oldest", "active", "alias", "works"]
