"""Permissions to organise and to judge contests. Apart from roles: a role never grants one, and one grants
no role."""

import uuid
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.communities import service as communities
from app.modules.contests.access import BASIC_RUNNING_LIMIT
from app.modules.contests.models import (
    ContestQualification,
    QualificationKind,
    QualificationLevel,
    QualificationStatus,
)
from app.modules.contests.repository import ContestRepository
from app.modules.contests.schemas import (
    CommunityRef,
    ContestAccess,
    QualificationDecision,
    QualificationGrant,
    QualificationOut,
    QualificationRequest,
)
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify, settle_request
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

OPEN = (QualificationStatus.PENDING, QualificationStatus.ACTIVE)


async def access(session: AsyncSession, user: User) -> ContestAccess:
    repository = ContestRepository(session)
    level = await repository.organizer_level(user.id)
    return ContestAccess(
        organizer_level=QualificationLevel(level) if level else None,
        communities=[
            CommunityRef(id=key, slug=slug, name=name)
            for key, slug, name in await communities.hosted(session, user.id)
        ],
        followers=level is not None,
        official=Permission.CONTEST_OFFICIAL in permissions_of(user),
        followers_running=await repository.running_followers_contests(user.id, datetime.now(UTC)),
        followers_limit=BASIC_RUNNING_LIMIT if level == QualificationLevel.BASIC else None,
        qualifications=[QualificationOut.of(row) for row in await repository.qualifications_of(user.id)],
    )


async def public(session: AsyncSession, slug: str) -> list[QualificationOut]:
    """An author's confirmed permissions, without the words exchanged about them."""
    profile = await publications.author(session, slug)
    rows = await ContestRepository(session).qualifications_of(profile.user_id)
    return [
        QualificationOut.of(row).model_copy(update={"message": "", "note": ""})
        for row in rows
        if row.status == QualificationStatus.ACTIVE
    ]


async def _category(session: AsyncSession, kind: QualificationKind, category_id: str | None) -> None:
    if category_id is None:
        return
    if kind != QualificationKind.JUDGE:
        raise Invalid("Категорію мають лише суддівські повноваження.", "bad_category")
    if not await ContestRepository(session).is_category(category_id):
        message = "Такої категорії немає."
        raise Invalid(message, "bad_category", {"category_id": message})


async def _add(session: AsyncSession, row: ContestQualification) -> None:
    """One open request or grant for the same thing: the database holds to it."""
    try:
        await ContestRepository(session).add(row)
    except IntegrityError as error:
        raise Conflict("Така заявка чи повноваження вже є.", "duplicate") from error


async def _view(session: AsyncSession, row_id: uuid.UUID) -> QualificationOut:
    row = await ContestRepository(session).qualification(row_id)
    assert row is not None
    await session.refresh(row, ["profile", "category"])
    return QualificationOut.of(row)


def _rights(row: ContestQualification) -> str:
    return "організатор конкурсів" if row.kind == QualificationKind.ORGANIZER else "суддя конкурсів"


def _request_group(row: ContestQualification) -> str:
    return f"request:qualification:{row.id}"


async def _tell_holder(
    session: AsyncSession, row: ContestQualification, kind: NotificationKind, subject: str
) -> None:
    """From the platform: which administrator decided is not said."""
    await notify(
        session,
        [row.user_id],
        None,
        kind,
        group=f"{kind}:qualification:{row.id}",
        subject=subject,
        note=row.note,
        link="/account?tab=contests",
    )


async def waiting(session: AsyncSession, actor: User) -> int:
    """Requests this person may decide."""
    if Permission.ORGANIZERS_MANAGE not in permissions_of(actor):
        return 0
    return await ContestRepository(session).pending_qualifications(actor.id)


async def request(session: AsyncSession, user: User, body: QualificationRequest) -> QualificationOut:
    communities.require_public_profile(user)
    await _category(session, body.kind, body.category_id)
    row = ContestQualification(
        id=uuid.uuid4(),
        user_id=user.id,
        kind=body.kind,
        category_id=body.category_id,
        status=QualificationStatus.PENDING,
        message=body.message,
    )
    await _add(session, row)
    await notify(
        session,
        await users.ids_with(session, Permission.ORGANIZERS_MANAGE),
        user.id,
        NotificationKind.REQUEST_NEW,
        group=_request_group(row),
        subject=f"заявка: {_rights(row)}",
        note=row.message,
        link="/admin/organizers",
    )
    await session.commit()
    return await _view(session, row.id)


async def listing(
    session: AsyncSession, actor: User, status: QualificationStatus, limit: int, offset: int
) -> tuple[list[QualificationOut], int]:
    require(permissions_of(actor), Permission.ORGANIZERS_MANAGE)
    rows, total = await ContestRepository(session).qualifications(status, limit, offset)
    return [QualificationOut.of(row) for row in rows], total


def _not_oneself(actor: User, user_id: uuid.UUID) -> None:
    if actor.id == user_id:
        raise Forbidden("Власні повноваження вирішує інший адміністратор.", "self")


def _record(session: AsyncSession, actor: User, action: str, row: ContestQualification) -> None:
    audit.record(
        session,
        actor,
        f"qualification.{action}",
        "user",
        row.user_id,
        kind=row.kind,
        level=row.level,
        category=row.category_id,
        note=row.note,
    )


def _level(kind: str, level: QualificationLevel | None) -> str | None:
    return (level or QualificationLevel.BASIC) if kind == QualificationKind.ORGANIZER else None


async def decide(
    session: AsyncSession, actor: User, qualification_id: uuid.UUID, body: QualificationDecision
) -> QualificationOut:
    require(permissions_of(actor), Permission.ORGANIZERS_MANAGE)
    row = await ContestRepository(session).qualification(qualification_id)
    if row is None:
        raise NotFound("Заявку не знайдено.")
    _not_oneself(actor, row.user_id)
    if row.status != QualificationStatus.PENDING:
        raise Conflict("Заявку вже розглянули.", "decided")
    row.status = QualificationStatus.ACTIVE if body.approve else QualificationStatus.REJECTED
    row.level = _level(row.kind, body.level) if body.approve else None
    row.note, row.decided_by, row.decided_at = body.note, actor.id, datetime.now(UTC)
    _record(session, actor, "approve" if body.approve else "reject", row)
    await settle_request(session, _request_group(row))
    decided = NotificationKind.REQUEST_APPROVED if body.approve else NotificationKind.REQUEST_REJECTED
    await _tell_holder(session, row, decided, f"заявка: {_rights(row)}")
    await session.commit()
    return await _view(session, qualification_id)


async def grant(session: AsyncSession, actor: User, body: QualificationGrant) -> QualificationOut:
    """Without a request, and in place of whatever was open for the same thing: so a level is changed."""
    require(permissions_of(actor), Permission.ORGANIZERS_MANAGE)
    profile = await publications.author(session, body.user)
    _not_oneself(actor, profile.user_id)
    await _category(session, body.kind, body.category_id)
    repository = ContestRepository(session)
    now = datetime.now(UTC)
    for old in await repository.qualifications_of(profile.user_id):
        if old.kind == body.kind and old.category_id == body.category_id and old.status in OPEN:
            await settle_request(session, _request_group(old))
            old.status, old.decided_by, old.decided_at = QualificationStatus.REVOKED, actor.id, now
    await session.flush()
    row = ContestQualification(
        id=uuid.uuid4(),
        user_id=profile.user_id,
        kind=body.kind,
        level=_level(body.kind, body.level),
        category_id=body.category_id,
        status=QualificationStatus.ACTIVE,
        note=body.note,
        decided_by=actor.id,
        decided_at=now,
    )
    await _add(session, row)
    _record(session, actor, "grant", row)
    await _tell_holder(session, row, NotificationKind.HONOUR_GRANTED, f"повноваження: {_rights(row)}")
    await session.commit()
    return await _view(session, row.id)


async def revoke(session: AsyncSession, actor: User, qualification_id: uuid.UUID, note: str) -> None:
    require(permissions_of(actor), Permission.ORGANIZERS_MANAGE)
    row = await ContestRepository(session).qualification(qualification_id)
    if row is None:
        raise NotFound("Повноваження не знайдено.")
    _not_oneself(actor, row.user_id)
    if row.status != QualificationStatus.ACTIVE:
        raise Conflict("Ці повноваження не чинні.", "not_active")
    row.status, row.note = QualificationStatus.REVOKED, note
    row.decided_by, row.decided_at = actor.id, datetime.now(UTC)
    _record(session, actor, "revoke", row)
    await _tell_holder(session, row, NotificationKind.HONOUR_REVOKED, f"повноваження: {_rights(row)}")
    await session.commit()
