"""Who may see, join and run a community."""

import secrets
import uuid
from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.core.text import slugify
from app.modules.achievements.signals import touched
from app.modules.audit import service as audit
from app.modules.communities.models import (
    Community,
    CommunityImage,
    CommunityImageKind,
    CommunityMember,
    CommunityPrivacy,
    CommunityTopic,
    MemberRole,
    MemberStatus,
)
from app.modules.communities.repository import CommunityRepository
from app.modules.communities.schemas import (
    CommunityCreate,
    CommunityImageOut,
    CommunityOut,
    CommunityUpdate,
    MemberOut,
    MemberUpdate,
    image_url,
)
from app.modules.communities.visibility import hosted_community_ids, member_community_ids
from app.modules.contests import participation as contests
from app.modules.media import service as media_service
from app.modules.media.models import MediaPurpose
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify, retract, settle_request
from app.modules.users.models import Profile, User
from app.modules.users.permissions import Permission, permissions_of

FIRST_TOPIC = "Загальна"
RANK = {MemberRole.OWNER: 3, MemberRole.ADMIN: 2, MemberRole.MODERATOR: 1, MemberRole.MEMBER: 0}
# People for whom even a hidden community exists.
INSIDE = frozenset({MemberStatus.ACTIVE, MemberStatus.INVITED})


def _request_group(community_id: uuid.UUID) -> str:
    return f"request:community:{community_id}"


async def _tell(
    session: AsyncSession,
    community: Community,
    user_id: uuid.UUID,
    kind: NotificationKind,
    actor_id: uuid.UUID,
    subject: str,
    note: str = "",
) -> None:
    """Kept without `community_id`: someone refused may no longer be inside, and must still be told."""
    await notify(
        session,
        [user_id],
        actor_id,
        kind,
        group=f"{kind}:community:{community.id}",
        subject=subject,
        note=note,
        link=f"/communities/{community.slug}",
    )


async def _answered(
    session: AsyncSession,
    community: Community,
    user_id: uuid.UUID,
    actor_id: uuid.UUID,
    approved: bool,
    note: str = "",
) -> None:
    await settle_request(session, _request_group(community.id), user_id)
    kind = NotificationKind.REQUEST_APPROVED if approved else NotificationKind.REQUEST_REJECTED
    subject = f"запит на вступ у спільноту «{community.name}»"
    await _tell(session, community, user_id, kind, actor_id, subject, note)


def rank_in(member: CommunityMember | None) -> int:
    """-1 for anyone who is not an active member."""
    if member is None or member.status != MemberStatus.ACTIVE:
        return -1
    return RANK[MemberRole(member.role)]


def is_host(member: CommunityMember | None) -> bool:
    """The owner and the admins run a community and may create events in it."""
    return rank_in(member) >= RANK[MemberRole.ADMIN]


def is_staff(member: CommunityMember | None) -> bool:
    """Moderators and above look after the people."""
    return rank_in(member) >= RANK[MemberRole.MODERATOR]


def require_public_profile(user: User) -> None:
    if not user.profile.is_public:
        raise Forbidden("Спершу відкрий свій профіль.", "profile_private")


def _may_see(community: Community, mine: CommunityMember | None) -> bool:
    return community.privacy != CommunityPrivacy.HIDDEN or (mine is not None and mine.status in INSIDE)


async def _find(
    session: AsyncSession, viewer: User | None, slug: str
) -> tuple[Community, CommunityMember | None]:
    """A community the viewer may see, with their place in it."""
    repository = CommunityRepository(session)
    community = await repository.by_slug(slug)
    if community is not None:
        mine = await repository.membership(community.id, viewer.id) if viewer else None
        if _may_see(community, mine):
            return community, mine
    raise NotFound("Спільноту не знайдено.")


async def _views(session: AsyncSession, rows: Sequence[Community], viewer: User | None) -> list[CommunityOut]:
    repository = CommunityRepository(session)
    ids = [row.id for row in rows]
    counts = await repository.member_counts(ids)
    mine = await repository.memberships(viewer.id, ids) if viewer else {}
    return [CommunityOut.of(row, counts.get(row.id, 0), mine.get(row.id)) for row in rows]


async def listing(
    session: AsyncSession,
    viewer: User | None,
    *,
    q: str,
    category: str,
    mine: bool,
    sort: str = "newest",
    limit: int,
    offset: int,
) -> tuple[list[CommunityOut], int]:
    if mine and viewer is None:
        return [], 0
    own = viewer.id if mine and viewer else None
    rows, total = await CommunityRepository(session).search(q, category, own, sort, limit, offset)
    return await _views(session, rows, viewer), total


async def categories(session: AsyncSession) -> list[str]:
    return await CommunityRepository(session).categories()


async def find(
    session: AsyncSession, viewer: User | None, slug: str
) -> tuple[Community, CommunityMember | None]:
    """For the community's own modules: the same rule of who may know it exists."""
    return await _find(session, viewer, slug)


async def host_ids(session: AsyncSession, community_id: uuid.UUID) -> list[uuid.UUID]:
    """The owner and the admins: those who answer for the community's events."""
    return await CommunityRepository(session).staff_ids(community_id, (MemberRole.OWNER, MemberRole.ADMIN))


async def get(session: AsyncSession, viewer: User | None, slug: str) -> CommunityOut:
    community, _ = await _find(session, viewer, slug)
    return (await _views(session, [community], viewer))[0]


async def create(session: AsyncSession, user: User, body: CommunityCreate) -> CommunityOut:
    require_public_profile(user)
    repository = CommunityRepository(session)
    # The random ending keeps the address unique and never equal to the site's own "new" page.
    slug = f"{slugify(body.name, 'spilnota', 80)}-{secrets.token_hex(3)}"
    community = Community(slug=slug, owner_id=user.id, **body.model_dump())
    await repository.add(community)
    await repository.add_member_once(community.id, user.id, MemberRole.OWNER, MemberStatus.ACTIVE)
    session.add(CommunityTopic(community_id=community.id, title=FIRST_TOPIC))
    await touched(session, user.id)
    await session.commit()
    return await get(session, user, slug)


async def update(session: AsyncSession, user: User, slug: str, body: CommunityUpdate) -> CommunityOut:
    community, mine = await _find(session, user, slug)
    if not is_host(mine):
        raise Forbidden()
    changes = body.model_dump(exclude_none=True)
    if changes.get("privacy", community.privacy) != community.privacy and community.owner_id != user.id:
        raise Forbidden("Видимість спільноти змінює тільки власник.", "owner_only")
    for name, value in changes.items():
        setattr(community, name, value)
    await session.commit()
    return await get(session, user, slug)


async def delete(session: AsyncSession, user: User, slug: str) -> None:
    repository = CommunityRepository(session)
    if Permission.COMMENT_MODERATE in permissions_of(user):
        community = await repository.by_slug(slug)
        if community is None:
            raise NotFound("Спільноту не знайдено.")
    else:
        community, _ = await _find(session, user, slug)
        if community.owner_id != user.id:
            raise Forbidden()
    audit.record(session, user, "community.delete", "community", community.id, community.name)
    await contests.community_deleted(session, user.id, community.id)
    await repository.remove(community)
    await session.commit()


# Membership


async def join(session: AsyncSession, user: User, slug: str) -> CommunityOut:
    """A public community takes people at once, a private one records a request, and an invitation is
    accepted either way."""
    community, mine = await _find(session, user, slug)
    if mine is None:
        private = community.privacy == CommunityPrivacy.PRIVATE
        status = MemberStatus.PENDING if private else MemberStatus.ACTIVE
        await CommunityRepository(session).add_member_once(community.id, user.id, MemberRole.MEMBER, status)
        if private:
            await notify(
                session,
                await CommunityRepository(session).staff_ids(community.id),
                user.id,
                NotificationKind.REQUEST_NEW,
                group=_request_group(community.id),
                subject=f"запит на вступ у спільноту «{community.name}»",
                link=f"/communities/{community.slug}",
            )
    elif mine.status == MemberStatus.BLOCKED:
        raise Forbidden("Тебе заблоковано в цій спільноті.", "blocked")
    elif mine.status == MemberStatus.INVITED:
        mine.status = MemberStatus.ACTIVE
    await session.flush()
    await contests.member_returned(session, community.id, user.id)
    await touched(session, user.id)
    await session.commit()
    return await get(session, user, slug)


async def leave(session: AsyncSession, user: User, slug: str) -> None:
    """Also withdraws a request and declines an invitation. A block stays."""
    community, mine = await _find(session, user, slug)
    if community.owner_id == user.id:
        raise Conflict("Власник не може вийти зі своєї спільноти.", "owner_cannot_leave")
    if mine is not None and mine.status != MemberStatus.BLOCKED:
        await settle_request(session, _request_group(community.id), user.id)
        await CommunityRepository(session).remove(mine)
        await contests.member_left(session, community.id, user.id, forced=False)
        await session.commit()


async def members(
    session: AsyncSession,
    viewer: User | None,
    slug: str,
    status: MemberStatus,
    limit: int,
    offset: int,
) -> tuple[list[MemberOut], int]:
    community, mine = await _find(session, viewer, slug)
    joined = mine is not None and mine.status == MemberStatus.ACTIVE
    staff = is_staff(mine)
    closed = community.privacy != CommunityPrivacy.PUBLIC and not joined
    if closed or (status != MemberStatus.ACTIVE and not staff):
        raise NotFound("Список учасників не знайдено.")
    rows, total = await CommunityRepository(session).members(
        community.id,
        status,
        everyone=staff,
        viewer=viewer.id if viewer else None,
        limit=limit,
        offset=offset,
    )
    return [MemberOut.of(member, profile) for member, profile in rows], total


async def invite(session: AsyncSession, actor: User, slug: str, user_slug: str) -> MemberOut:
    """Someone who had already asked to join is let in at once."""
    community, mine = await _find(session, actor, slug)
    if not is_staff(mine):
        raise Forbidden()
    profile = await publications.author(session, user_slug)
    repository = CommunityRepository(session)
    await repository.add_member_once(community.id, profile.user_id, MemberRole.MEMBER, MemberStatus.INVITED)
    member = await repository.membership(community.id, profile.user_id)
    if member is None:
        raise NotFound("Учасника не знайдено.")
    if member.status == MemberStatus.BLOCKED:
        raise Conflict("Спершу зніми блокування.", "blocked")
    if member.status == MemberStatus.PENDING:
        member.status = MemberStatus.ACTIVE
        await _answered(session, community, profile.user_id, actor.id, True)
    if member.status == MemberStatus.INVITED:
        await notify(
            session,
            [profile.user_id],
            actor.id,
            NotificationKind.COMMUNITY_INVITE,
            group=f"community_invite:{community.id}",
            community_id=community.id,
        )
    await session.commit()
    return MemberOut.of(member, profile)


async def _target(
    session: AsyncSession, actor: User, slug: str, user_slug: str
) -> tuple[Community, CommunityMember, CommunityMember, Profile]:
    """The one who acts and the one acted on, who must rank lower."""
    community, mine = await _find(session, actor, slug)
    if mine is None or not is_staff(mine):
        raise Forbidden()
    found = await CommunityRepository(session).member_by_slug(community.id, user_slug)
    if found is None:
        raise NotFound("Учасника не знайдено.")
    member, profile = found
    if RANK[MemberRole(member.role)] >= rank_in(mine):
        raise Forbidden("Не можна змінювати учасника з такою самою або вищою роллю.", "rank")
    return community, mine, member, profile


async def update_member(
    session: AsyncSession, actor: User, slug: str, user_slug: str, body: MemberUpdate
) -> MemberOut:
    community, mine, member, profile = await _target(session, actor, slug, user_slug)
    before, role_before = member.status, member.role
    if body.status == "blocked":
        member.status, member.role = MemberStatus.BLOCKED, MemberRole.MEMBER
    elif body.status == "active":
        if member.status == MemberStatus.INVITED:
            raise Conflict("Запрошення приймає сама людина.", "invited")
        member.status = MemberStatus.ACTIVE
    if body.role is not None and body.role != member.role:
        if RANK[MemberRole(body.role)] >= rank_in(mine):
            raise Forbidden("Можна надати лише роль, нижчу за свою.", "rank")
        if member.status != MemberStatus.ACTIVE:
            raise Invalid("Роль отримує тільки активний учасник.", "not_active")
        member.role = body.role
    await session.flush()
    if before == MemberStatus.PENDING and member.status != MemberStatus.PENDING:
        approved = member.status == MemberStatus.ACTIVE
        await _answered(session, community, member.user_id, actor.id, approved, body.reason or "")
    elif body.status == "blocked" and before != MemberStatus.BLOCKED:
        subject = f"спільнота «{community.name}»: доступ заблоковано"
        kind = NotificationKind.MEMBER_REMOVED
        await _tell(session, community, member.user_id, kind, actor.id, subject, body.reason or "")
    if member.role != role_before and body.status != "blocked":
        names = {"admin": "адміністратор", "moderator": "модератор", "member": "учасник"}
        subject = f"ти тепер {names[member.role]} спільноти «{community.name}»"
        await _tell(session, community, member.user_id, NotificationKind.ROLE_CHANGED, actor.id, subject)
    if body.status == "blocked":
        await contests.member_left(session, member.community_id, member.user_id, forced=True)
    elif body.status == "active":
        await contests.member_returned(session, member.community_id, member.user_id)
        await touched(session, member.user_id)
    await session.commit()
    return MemberOut.of(member, profile)


async def remove_member(
    session: AsyncSession, actor: User, slug: str, user_slug: str, reason: str = ""
) -> None:
    """Removes a member, refuses a request, takes back an invitation or lifts a block."""
    community, _, member, _ = await _target(session, actor, slug, user_slug)
    if member.status == MemberStatus.PENDING:
        await _answered(session, community, member.user_id, actor.id, False, reason)
    elif member.status != MemberStatus.INVITED:
        blocked = member.status == MemberStatus.BLOCKED
        kind = NotificationKind.MODERATION_LIFTED if blocked else NotificationKind.MEMBER_REMOVED
        what = "блокування знято" if blocked else "тебе прибрано з учасників"
        subject = f"спільнота «{community.name}»: {what}"
        await _tell(session, community, member.user_id, kind, actor.id, subject, reason)
    await retract(session, member.user_id, f"community_invite:{member.community_id}")
    community_id, user_id, was_in = member.community_id, member.user_id, member.status == MemberStatus.ACTIVE
    await CommunityRepository(session).remove(member)
    if was_in:
        await contests.member_left(session, community_id, user_id, forced=True)
    await session.commit()


# Pictures


async def set_image(
    session: AsyncSession, user: User, slug: str, kind: CommunityImageKind, declared: str, data: bytes
) -> CommunityImageOut:
    community, mine = await _find(session, user, slug)
    if not is_host(mine):
        raise Forbidden()
    avatar = kind == CommunityImageKind.AVATAR
    purpose = MediaPurpose.COMMUNITY_AVATAR if avatar else MediaPurpose.COMMUNITY_COVER
    media = await media_service.store(session, user.id, purpose, declared, data)
    repository = CommunityRepository(session)
    await repository.lock(community.id)
    if old := await repository.image(community.id, kind):
        await repository.remove(old)
        await media_service.discard(session, [old.media])
    image = CommunityImage(
        id=uuid.uuid4(), community_id=community.id, kind=kind, media_id=media.id, media=media
    )
    await repository.add(image)
    await session.commit()
    return CommunityImageOut(kind=kind, url=image_url(slug, kind, image.id))


async def image(
    session: AsyncSession, viewer: User | None, slug: str, kind: CommunityImageKind
) -> tuple[bytes, str]:
    community, _ = await _find(session, viewer, slug)
    found = await CommunityRepository(session).image(community.id, kind)
    if found is None:
        raise NotFound("Зображення не знайдено.")
    return await media_service.content(session, found.media), found.content_type


async def delete_image(session: AsyncSession, user: User, slug: str, kind: CommunityImageKind) -> None:
    repository = CommunityRepository(session)
    moderator = Permission.COMMENT_MODERATE in permissions_of(user)
    if moderator:
        community = await repository.by_slug(slug)
        if community is None:
            raise NotFound("Спільноту не знайдено.")
        mine = await repository.membership(community.id, user.id)
    else:
        community, mine = await _find(session, user, slug)
        if not is_host(mine):
            raise Forbidden()
    found = await repository.image(community.id, kind)
    if found is None:
        raise NotFound("Зображення не знайдено.")
    if not is_host(mine):
        audit.record(session, user, "community.image_delete", "community", community.id, community.name)
    await repository.remove(found)
    await media_service.discard(session, [found.media])
    await session.commit()


# For the events module.


async def host_of(session: AsyncSession, user: User, community_id: uuid.UUID) -> None:
    """Refuses unless this person may create events in the community."""
    repository = CommunityRepository(session)
    community = await repository.by_id(community_id)
    mine = await repository.membership(community_id, user.id)
    if community is None or not _may_see(community, mine):
        raise NotFound("Спільноту не знайдено.")
    if not is_host(mine):
        raise Forbidden("Події в спільноті створюють власник та адміністратори.", "not_host")


async def find_id(session: AsyncSession, viewer: User | None, slug: str) -> uuid.UUID | None:
    try:
        community, _ = await _find(session, viewer, slug)
    except NotFound:
        return None
    return community.id


async def visible_among(
    session: AsyncSession, viewer: User | None, rows: Sequence[Community]
) -> set[uuid.UUID]:
    """Which of these communities the viewer may know about."""
    mine = (
        await CommunityRepository(session).memberships(viewer.id, [row.id for row in rows]) if viewer else {}
    )
    return {row.id for row in rows if _may_see(row, mine.get(row.id))}


async def members_among(
    session: AsyncSession, community_id: uuid.UUID, user_ids: Sequence[uuid.UUID]
) -> set[uuid.UUID]:
    """Which of these people are active members."""
    return await CommunityRepository(session).active_among(community_id, user_ids)


async def is_host_of(session: AsyncSession, user_id: uuid.UUID, community_id: uuid.UUID) -> bool:
    return is_host(await CommunityRepository(session).membership(community_id, user_id))


async def seen_by(session: AsyncSession, viewer: User, slug: str) -> tuple[uuid.UUID, str, bool]:
    """A community the viewer may see: its id, its name, and whether they host it."""
    community, mine = await _find(session, viewer, slug)
    return community.id, community.name, is_host(mine)


async def standing(session: AsyncSession, user_id: uuid.UUID, community_id: uuid.UUID) -> tuple[int, bool]:
    """Rank in the community (-1 outside it) and whether this is one of those who look after it."""
    mine = await CommunityRepository(session).membership(community_id, user_id)
    return rank_in(mine), is_staff(mine)


async def readable(session: AsyncSession, viewer: User | None, slug: str) -> uuid.UUID:
    """A community whose words the viewer may read: a public one, or one they belong to."""
    community, mine = await _find(session, viewer, slug)
    if community.privacy != CommunityPrivacy.PUBLIC and rank_in(mine) < 0:
        raise NotFound("Спільноту не знайдено.")
    return community.id


async def names(session: AsyncSession, ids: set[uuid.UUID]) -> dict[uuid.UUID, tuple[str, str]]:
    """Slug and name. The caller shows them only beside something the viewer may already read."""
    return await CommunityRepository(session).names(ids)


async def hosted(session: AsyncSession, user_id: uuid.UUID) -> list[tuple[uuid.UUID, str, str]]:
    """Id, slug and name of the communities this person owns or administers."""
    ids = set(await session.scalars(hosted_community_ids(user_id)))
    found = await CommunityRepository(session).names(ids) if ids else {}
    return sorted(((key, slug, name) for key, (slug, name) in found.items()), key=lambda row: row[2])


async def joined_ids(session: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
    return set(await session.scalars(member_community_ids(user_id)))


async def may_read(session: AsyncSession, viewer: User | None, community_id: uuid.UUID) -> bool:
    """A public community, or one the viewer belongs to."""
    repository = CommunityRepository(session)
    community = await repository.by_id(community_id)
    if community is None:
        return False
    if community.privacy == CommunityPrivacy.PUBLIC:
        return True
    return viewer is not None and rank_in(await repository.membership(community_id, viewer.id)) >= 0
