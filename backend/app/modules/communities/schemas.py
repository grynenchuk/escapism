"""API shapes for communities."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, Field, StringConstraints

from app.api.schemas import In
from app.modules.communities.models import (
    Community,
    CommunityImageKind,
    CommunityMember,
    CommunityPrivacy,
    MemberRole,
    MemberStatus,
)
from app.modules.publications.schemas import AuthorOut
from app.modules.users.models import Profile


def _unique(tags: list[str]) -> list[str]:
    return list(dict.fromkeys(tags))


TagName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
Tags = Annotated[list[TagName], Field(max_length=10), AfterValidator(_unique)]
Language = Annotated[str, Field(pattern="^[a-z]{2,3}(-[A-Z]{2})?$")]
ProfileSlug = Annotated[str, Field(min_length=1, max_length=90)]


class CommunityCreate(In):
    name: str = Field(min_length=1, max_length=120)
    summary: str = Field("", max_length=240)
    description: str = Field("", max_length=5000)
    category: str = Field("", max_length=60)
    tags: Tags = Field(default_factory=list)
    rules: str = Field("", max_length=5000)
    language: Language = "uk"
    privacy: CommunityPrivacy = CommunityPrivacy.PUBLIC


class CommunityUpdate(In):
    """A field that is left out, or null, stays as it is."""

    name: str | None = Field(None, min_length=1, max_length=120)
    summary: str | None = Field(None, max_length=240)
    description: str | None = Field(None, max_length=5000)
    category: str | None = Field(None, max_length=60)
    tags: Tags | None = None
    rules: str | None = Field(None, max_length=5000)
    language: Language | None = None
    privacy: CommunityPrivacy | None = None


class MemberUpdate(In):
    """`status`: `active` accepts a request or lifts a block, `blocked` shuts someone out.

    `role` can only be one below the caller's own.
    """

    role: Literal["admin", "moderator", "member"] | None = None
    status: Literal["active", "blocked"] | None = None
    # Said to the person who is shut out.
    reason: str | None = Field(default=None, max_length=500)


class Removal(In):
    """Why a request is refused or a person removed; they are told."""

    reason: str = Field(default="", max_length=500)


class Invitation(In):
    user_slug: ProfileSlug


class CommunityOut(In):
    id: uuid.UUID
    slug: str
    name: str
    summary: str
    description: str
    category: str
    tags: list[str]
    rules: str
    language: str
    privacy: CommunityPrivacy
    owner_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    members_count: int
    my_role: MemberRole | None
    my_status: MemberStatus | None
    avatar_url: str | None
    cover_url: str | None

    @classmethod
    def of(cls, row: Community, members_count: int, mine: CommunityMember | None) -> "CommunityOut":
        urls = {image.kind: image_url(row.slug, image.kind, image.id) for image in row.images}
        return cls(
            id=row.id,
            slug=row.slug,
            name=row.name,
            summary=row.summary,
            description=row.description,
            category=row.category,
            tags=row.tags,
            rules=row.rules,
            language=row.language,
            privacy=CommunityPrivacy(row.privacy),
            owner_id=row.owner_id,
            created_at=row.created_at,
            updated_at=row.updated_at,
            members_count=members_count,
            my_role=MemberRole(mine.role) if mine else None,
            my_status=MemberStatus(mine.status) if mine else None,
            avatar_url=urls.get(CommunityImageKind.AVATAR),
            cover_url=urls.get(CommunityImageKind.COVER),
        )


def image_url(slug: str, kind: str, image_id: uuid.UUID) -> str:
    return f"/api/v1/communities/{slug}/images/{kind}?v={image_id.hex[:12]}"


class CommunityImageOut(In):
    kind: CommunityImageKind
    url: str


class MemberOut(In):
    user: AuthorOut
    role: MemberRole
    status: MemberStatus
    joined_at: datetime

    @classmethod
    def of(cls, member: CommunityMember, profile: Profile) -> "MemberOut":
        return cls(
            user=AuthorOut.of(profile),
            role=MemberRole(member.role),
            status=MemberStatus(member.status),
            joined_at=member.joined_at,
        )
