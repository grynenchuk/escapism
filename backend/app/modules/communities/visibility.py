"""Which communities a person belongs to. Other modules import this rule instead of a repository."""

import uuid

from sqlalchemy import Select, select

from app.modules.communities.models import (
    Community,
    CommunityMember,
    CommunityPrivacy,
    MemberRole,
    MemberStatus,
)


def member_community_ids(user_id: uuid.UUID) -> Select[tuple[uuid.UUID]]:
    """A subquery: the communities where this person is an active member."""
    return select(CommunityMember.community_id).where(
        CommunityMember.user_id == user_id, CommunityMember.status == MemberStatus.ACTIVE
    )


def invited_or_member_ids(user_id: uuid.UUID) -> Select[tuple[uuid.UUID]]:
    """Communities whose name this person may be told: theirs, and those that ask them in."""
    return select(CommunityMember.community_id).where(
        CommunityMember.user_id == user_id,
        CommunityMember.status.in_([MemberStatus.ACTIVE, MemberStatus.INVITED]),
    )


def public_community_ids() -> Select[tuple[uuid.UUID]]:
    """A subquery: the communities whose words anyone may read."""
    return select(Community.id).where(Community.privacy == CommunityPrivacy.PUBLIC)


def hosted_community_ids(user_id: uuid.UUID) -> Select[tuple[uuid.UUID]]:
    """A subquery: the communities this person owns or administers."""
    return member_community_ids(user_id).where(CommunityMember.role.in_([MemberRole.OWNER, MemberRole.ADMIN]))
