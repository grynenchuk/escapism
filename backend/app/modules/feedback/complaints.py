"""Complaints: anyone signed in may make one about what they can see; moderators decide.

What is decided is answered to every person with an open complaint about the same thing. Hiding the thing
itself stays with the moderation of posts and works: this module only says what is waiting.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.errors import Conflict, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.feedback.models import (
    OPEN_COMPLAINT,
    Complaint,
    ComplaintStatus,
    ComplaintTarget,
)
from app.modules.feedback.schemas import (
    AdminComplaint,
    ComplaintDecision,
    ComplaintFilter,
    ComplaintIn,
    ComplaintOut,
    Sender,
    TargetState,
)
from app.modules.publications import service as publications
from app.modules.publications.models import Work
from app.modules.publications.repository import PublicationRepository
from app.modules.social.models import NotificationKind, Post, PostStatus
from app.modules.social.notify import notify, settle_request
from app.modules.social.visibility import public_places, visible_posts
from app.modules.users import service as users
from app.modules.users.models import Profile, User
from app.modules.users.permissions import Permission, permissions_of, require

# The database holds to one open complaint per thing; this holds to how many may wait at once.
OPEN_PER_PERSON = 20


@dataclass
class Target:
    type: ComplaintTarget
    id: uuid.UUID | None
    owner: uuid.UUID | None
    label: str
    excerpt: str
    link: str


async def _target(session: AsyncSession, user: User, body: ComplaintIn) -> Target:
    """The thing complained about, as this person sees it. What they cannot see is not found."""
    if body.target_type == ComplaintTarget.GENERAL:
        return Target(body.target_type, None, None, "Загальна скарга", body.address, "")
    if body.target_type == ComplaintTarget.POST:
        try:
            post_id = uuid.UUID(body.target)
        except ValueError:
            raise NotFound("Допис не знайдено.") from None
        query = visible_posts(user).where(Post.id == post_id)
        post: Post | None = (await session.scalars(query)).unique().one_or_none()
        if post is None:
            raise NotFound("Допис не знайдено.")
        what = "Коментар" if post.parent_id else "Допис"
        return Target(
            body.target_type,
            post.id,
            post.user_id,
            f"{what} від {post.author.alias}",
            post.body[:500],
            f"/posts/{post.id}",
        )
    if body.target_type == ComplaintTarget.WORK:
        work = await PublicationRepository(session).by_slug(body.target)
        if work is None:
            raise NotFound("Твір не знайдено.")
        return Target(
            body.target_type, work.id, work.author_id, f"Твір «{work.title}»", "", f"/works/{work.slug}"
        )
    profile = await publications.author(session, body.target)
    return Target(
        body.target_type,
        profile.user_id,
        profile.user_id,
        f"Профіль {profile.alias}",
        profile.bio[:500],
        f"/authors/{profile.slug}",
    )


def _group(row: Complaint) -> str:
    """One matter: the same thing, or one general complaint."""
    return f"request:complaint:{row.target_id or row.id}"


async def send(session: AsyncSession, user: User, body: ComplaintIn) -> ComplaintOut:
    target = await _target(session, user, body)
    if target.owner == user.id:
        raise Invalid("Це твоє: поскаржитись на себе не можна.", "own_target")

    mine = select(Complaint.id).where(Complaint.reporter_id == user.id, Complaint.status.in_(OPEN_COMPLAINT))
    same = (
        mine.where(Complaint.target_type == target.type, Complaint.target_id == target.id)
        if target.id
        else mine.where(Complaint.target_id.is_(None), Complaint.details == body.details)
    )
    repeated = "Ти вже скаржишся на це: скарга чекає на розгляд."
    if await session.scalar(same.limit(1)):
        raise Conflict(repeated, "already_reported")
    waiting = await session.scalar(select(func.count()).select_from(mine.subquery())) or 0
    if waiting >= OPEN_PER_PERSON:
        raise Conflict("Забагато скарг чекають на розгляд. Дочекайся відповіді.", "too_many_open")

    row = Complaint(
        id=uuid.uuid4(),
        reporter_id=user.id,
        target_type=target.type,
        target_id=target.id,
        target_owner_id=target.owner,
        target_label=target.label[:200],
        excerpt=target.excerpt,
        link=target.link,
        reason=body.reason,
        details=body.details,
        status=ComplaintStatus.NEW,
    )
    session.add(row)
    try:
        await session.flush()
    except IntegrityError as error:  # two presses at once
        raise Conflict(repeated, "already_reported") from error
    reviewers = set(await users.ids_with(session, Permission.COMPLAINT_REVIEW))
    reviewers -= {target.owner}
    await notify(
        session,
        reviewers,
        user.id,
        NotificationKind.REQUEST_NEW,
        group=_group(row),
        subject=f"скарга: {target.label}",
        note=body.details,
        link="/admin/complaints",
    )
    await session.commit()
    await session.refresh(row, ["created_at"])
    return ComplaintOut.of(row)


async def mine(session: AsyncSession, user: User, limit: int, offset: int) -> tuple[list[ComplaintOut], int]:
    query = select(Complaint).where(Complaint.reporter_id == user.id)
    total = await session.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = await session.scalars(
        query.order_by(Complaint.created_at.desc(), Complaint.id).limit(limit).offset(offset)
    )
    return [ComplaintOut.of(row) for row in rows], total


def _decidable(actor: User) -> ColumnElement[bool]:
    """Nobody reads or decides complaints about their own words."""
    return or_(Complaint.target_owner_id.is_(None), Complaint.target_owner_id != actor.id)


async def waiting(session: AsyncSession, actor: User) -> int:
    """Complaints nobody has taken up yet, for whoever may."""
    if Permission.COMPLAINT_REVIEW not in permissions_of(actor):
        return 0
    query = select(func.count(Complaint.id)).where(Complaint.status == ComplaintStatus.NEW, _decidable(actor))
    return await session.scalar(query) or 0


async def _states(session: AsyncSession, rows: Sequence[Complaint]) -> dict[uuid.UUID, TargetState]:
    """What has become of the things complained about."""
    ids: dict[str, set[uuid.UUID]] = {kind: set() for kind in ComplaintTarget}
    for row in rows:
        if row.target_id:
            ids[row.target_type].add(row.target_id)
    found: dict[uuid.UUID, TargetState] = {}
    if posts := ids[ComplaintTarget.POST]:
        in_public = public_places().label("in_public")
        for post_id, status, public in await session.execute(
            select(Post.id, Post.status, in_public).where(Post.id.in_(posts))
        ):
            shown: TargetState = "hidden" if status == PostStatus.HIDDEN else "visible"
            found[post_id] = shown if public else "closed"
    if works := ids[ComplaintTarget.WORK]:
        for work_id, hidden_at in await session.execute(
            select(Work.id, Work.hidden_at).where(Work.id.in_(works))
        ):
            found[work_id] = "hidden" if hidden_at else "visible"
    if profiles := ids[ComplaintTarget.PROFILE]:
        for user_id in await session.scalars(select(Profile.user_id).where(Profile.user_id.in_(profiles))):
            found[user_id] = "visible"
    return found


async def queue(
    session: AsyncSession,
    actor: User,
    *,
    status: ComplaintFilter,
    target_type: ComplaintTarget | None,
    limit: int,
    offset: int,
) -> tuple[list[AdminComplaint], int]:
    require(permissions_of(actor), Permission.COMPLAINT_REVIEW)
    query = select(Complaint).where(_decidable(actor))
    if status == "open":
        query = query.where(Complaint.status.in_(OPEN_COMPLAINT))
    elif status != "all":
        query = query.where(Complaint.status == status)
    if target_type:
        query = query.where(Complaint.target_type == target_type)
    total = await session.scalar(select(func.count()).select_from(query.subquery())) or 0
    # What waits longest comes first; what is decided, newest first.
    open_queue = status in ("open", "new", "reviewing")
    order = Complaint.created_at.asc() if open_queue else Complaint.created_at.desc()
    rows = (await session.scalars(query.order_by(order, Complaint.id).limit(limit).offset(offset))).all()

    targets = {row.target_id for row in rows if row.target_id}
    counted: dict[tuple[str, uuid.UUID | None], int] = {}
    if targets:
        grouped = (
            select(Complaint.target_type, Complaint.target_id, func.count())
            .where(Complaint.target_id.in_(targets), Complaint.status.in_(OPEN_COMPLAINT))
            .group_by(Complaint.target_type, Complaint.target_id)
        )
        counted = {(kind, key): number for kind, key, number in await session.execute(grouped)}
    states = await _states(session, rows)

    def view(row: Complaint) -> AdminComplaint:
        state: TargetState = "none"
        if row.target_id:
            state = states.get(row.target_id, "gone")
        return AdminComplaint(
            **ComplaintOut.of(row).model_dump(),
            target_id=row.target_id,
            excerpt=row.excerpt,
            reporter=Sender(id=row.reporter_id, alias=row.reporter.alias, slug=row.reporter.slug),
            decided_by=row.decider.alias if row.decider else None,
            same=counted.get((row.target_type, row.target_id), 1),
            state=state,
        )

    return [view(row) for row in rows], total


async def decide(
    session: AsyncSession, actor: User, complaint_id: uuid.UUID, body: ComplaintDecision
) -> None:
    require(permissions_of(actor), Permission.COMPLAINT_REVIEW)
    row: Complaint | None = (
        await session.scalars(
            select(Complaint)
            .where(Complaint.id == complaint_id, _decidable(actor))
            .with_for_update(of=Complaint)
        )
    ).one_or_none()
    if row is None:
        raise NotFound("Скаргу не знайдено.")
    if row.status not in OPEN_COMPLAINT:
        raise Conflict("Скаргу вже розглянуто.", "already_decided")

    rows: Sequence[Complaint] = [row]
    if row.target_id:
        rows = (
            await session.scalars(
                select(Complaint)
                .where(
                    Complaint.target_type == row.target_type,
                    Complaint.target_id == row.target_id,
                    Complaint.status.in_(OPEN_COMPLAINT),
                )
                .with_for_update(of=Complaint)
            )
        ).all()

    status = ComplaintStatus(body.status)
    final = status not in OPEN_COMPLAINT
    for each in rows:
        each.status = status
        if final:
            each.answer, each.decided_by, each.decided_at = body.answer, actor.id, datetime.now(UTC)
    audit.record(
        session, actor, f"complaint.{status}", "complaint", row.id, row.target_label, answer=body.answer
    )
    if final:
        await settle_request(session, _group(row))
        outcome = "вжито заходів" if status == ComplaintStatus.RESOLVED else "порушень не знайдено"
        for each in rows:
            # From the platform: who decided is not said.
            await notify(
                session,
                [each.reporter_id],
                None,
                NotificationKind.COMPLAINT_DECIDED,
                group=f"complaint:{each.id}",
                subject=f"{outcome}: {each.target_label}",
                note=body.answer,
                link="/complaint",
            )
    await session.commit()
