"""Which communities a person belongs to. Other modules import this rule instead of a repository."""

import uuid

from sqlalchemy import Select, select

from app.modules.communities.models import CommunityMember, MemberStatus


def member_community_ids(user_id: uuid.UUID) -> Select[tuple[uuid.UUID]]:
    """A subquery: the communities where this person is an active member."""
    return select(CommunityMember.community_id).where(
        CommunityMember.user_id == user_id, CommunityMember.status == MemberStatus.ACTIVE
    )
