"""Titles and ranks. The rules give some; people give others. History is never removed."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.achievements import rules
from app.modules.audit import service as audit
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.titles.models import CREATOR, Title, TitleKind, UserTitle
from app.modules.titles.repository import TitleRepository
from app.modules.titles.schemas import (
    Condition,
    TitleGrant,
    TitleHolderOut,
    TitleIn,
    TitleOut,
    TitleUpdate,
    UserTitleOut,
)
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require


async def _tell(
    session: AsyncSession,
    user_id: uuid.UUID,
    kind: NotificationKind,
    row_id: uuid.UUID,
    name: str,
    note: str = "",
) -> None:
    await notify(
        session,
        [user_id],
        None,
        kind,
        group=f"{kind}:title:{row_id}",
        subject=f"титул «{name}»",
        note=note,
        link="/achievements",
    )


def _active(grant: UserTitle, now: datetime) -> bool:
    return grant.revoked_at is None and (grant.expires_at is None or grant.expires_at > now)


async def evaluate(session: AsyncSession, user_id: uuid.UUID, metrics: dict[str, int]) -> None:
    """Gives the titles whose rules are now met. One ever held, or revoked, is not given again."""
    repository = TitleRepository(session)
    held = {grant.title_id for grant in await repository.of_user(user_id)}
    for title in await repository.titles():
        if title.is_active and title.id not in held and rules.satisfied(title.conditions, metrics):
            expires = datetime.now(UTC) + timedelta(days=title.duration_days) if title.duration_days else None
            row = UserTitle(user_id=user_id, title_id=title.id, expires_at=expires)
            await repository.add(row)
            await _tell(session, user_id, NotificationKind.HONOUR_GRANTED, row.id, title.name)


async def next_rank(session: AsyncSession, user_id: uuid.UUID, metrics: dict[str, int]) -> Title | None:
    """The lowest rank never held and not yet earned: what to work towards."""
    repository = TitleRepository(session)
    held_ids = {grant.title_id for grant in await repository.of_user(user_id)}
    ahead = [
        title
        for title in await repository.titles()
        if title.kind == TitleKind.RANK
        and title.is_active
        and title.id not in held_ids
        and not rules.satisfied(title.conditions, metrics)
    ]
    return min(ahead, key=lambda title: title.priority, default=None)


async def held(session: AsyncSession, user_id: uuid.UUID) -> list[UserTitleOut]:
    """What the author's page shows: current ones first, then the expired. Revoked ones are not public."""
    now = datetime.now(UTC)
    grants = [g for g in await TitleRepository(session).of_user(user_id) if g.revoked_at is None]
    views = [UserTitleOut.of(g, active=_active(g, now)) for g in grants]
    return sorted(views, key=lambda v: (not v.active, -v.priority))


def primary(views: list[UserTitleOut]) -> UserTitleOut | None:
    """The chosen one, otherwise the highest that is still valid."""
    current = [v for v in views if v.active]
    return next((v for v in current if v.primary), current[0] if current else None)


async def choose_primary(session: AsyncSession, user_id: uuid.UUID, grant_id: uuid.UUID) -> None:
    repository = TitleRepository(session)
    grant = await repository.grant_row(grant_id)
    if grant is None or grant.user_id != user_id or not _active(grant, datetime.now(UTC)):
        raise NotFound("Титул не знайдено.")
    await repository.clear_primary(user_id)
    grant.is_primary = True


# Administration


def _require_admin(user: User) -> None:
    require(permissions_of(user), Permission.HONOURS_MANAGE)


def _conditions(items: list[Condition], kind: str) -> list[dict[str, Any]]:
    if any(item.metric not in rules.METRICS for item in items):
        raise Invalid("Невідомий показник.", "unknown_metric")
    if kind == TitleKind.HONORARY and items:
        raise Invalid("Почесний титул присвоює тільки людина.", "honorary_has_rules")
    if kind == TitleKind.RANK and not items:
        raise Invalid("Ранг потребує умови.", "rank_needs_rules")
    return [item.model_dump() for item in items]


async def listing(session: AsyncSession, user: User) -> list[TitleOut]:
    _require_admin(user)
    return [TitleOut.of(row) for row in await TitleRepository(session).titles()]


async def create(session: AsyncSession, user: User, body: TitleIn) -> TitleOut:
    _require_admin(user)
    repository = TitleRepository(session)
    if await repository.by_code(body.code):
        raise Conflict("Титул з таким кодом уже є.", "duplicate_code")
    values = body.model_dump(exclude={"conditions"})
    row = Title(**values, conditions=_conditions(body.conditions, body.kind))
    await repository.add(row)
    audit.record(session, user, "title.create", "title", row.id, row.name)
    await session.commit()
    return TitleOut.of(row)


async def _title(session: AsyncSession, title_id: uuid.UUID) -> Title:
    row = await TitleRepository(session).title(title_id)
    if row is None:
        raise NotFound("Титул не знайдено.")
    return row


async def update(session: AsyncSession, user: User, title_id: uuid.UUID, body: TitleUpdate) -> TitleOut:
    """Switching a title off stops new grants; those already made stay."""
    _require_admin(user)
    row = await _title(session, title_id)
    if row.code == CREATOR and (body.duration_days or body.conditions):
        raise Invalid("Цю відзнаку дають люди й назавжди: терміну та умов у неї немає.", "permanent_title")
    changes = body.model_dump(exclude_unset=True, exclude={"conditions"})
    for name, value in changes.items():
        if value is not None or name == "duration_days":
            setattr(row, name, value)
    if body.conditions is not None:
        row.conditions = _conditions(body.conditions, row.kind)
        changes["conditions"] = row.conditions
    audit.record(session, user, "title.update", "title", row.id, row.name, changes=changes)
    await session.commit()
    return TitleOut.of(row)


async def grant(session: AsyncSession, user: User, title_id: uuid.UUID, body: TitleGrant) -> UserTitleOut:
    _require_admin(user)
    title = await _title(session, title_id)
    profile = await publications.author(session, body.author_slug)
    if profile.user_id == user.id:
        raise Forbidden("Не можна присвоїти титул самому собі.", "self_award")
    repository = TitleRepository(session)
    now = datetime.now(UTC)
    if title.code == CREATOR and body.expires_at:
        raise Invalid("Ця відзнака дається назавжди.", "permanent_title")
    if body.expires_at and body.expires_at <= now:
        raise Invalid("Термін дії вже минув.", "past")
    if any(g.title_id == title.id and _active(g, now) for g in await repository.of_user(profile.user_id)):
        raise Conflict("Автор уже має цей титул.", "duplicate_title")
    expires = body.expires_at or (now + timedelta(days=title.duration_days) if title.duration_days else None)
    row = UserTitle(
        user_id=profile.user_id, title_id=title.id, granted_by=user.id, reason=body.reason, expires_at=expires
    )
    if body.primary:
        await repository.clear_primary(profile.user_id)
        row.is_primary = True
    await repository.add(row)
    await session.refresh(row)
    audit.record(session, user, "title.grant", "user", profile.user_id, profile.alias, title=title.name)
    await _tell(
        session, profile.user_id, NotificationKind.HONOUR_GRANTED, row.id, title.name, body.reason or ""
    )
    await session.commit()
    return UserTitleOut.of(row, active=True)


async def make_creator(session: AsyncSession, email: str, reason: str) -> bool:
    """For the server's operator, who may be one of the creators. False if the account already has it."""
    user = await users.by_email(session, email)
    if user is None:
        raise NotFound("Обліковий запис не знайдено.")
    made = await give_creator_mark(session, user, reason)
    await session.commit()
    return made


async def give_creator_mark(session: AsyncSession, user: User, reason: str, *, again: bool = True) -> bool:
    """Leaves the commit to the caller. With `again` off, a mark that was taken away stays away."""
    repository = TitleRepository(session)
    title = await repository.by_code(CREATOR)
    if title is None:
        raise NotFound("Відзнаки немає в базі: спершу виконай міграції.")
    now = datetime.now(UTC)
    held = [grant for grant in await repository.of_user(user.id) if grant.title_id == title.id]
    if any(not again or _active(grant, now) for grant in held):
        return False
    row = UserTitle(user_id=user.id, title_id=title.id, reason=reason)
    await repository.add(row)
    audit.record(session, None, "title.grant", "user", user.id, user.profile.alias, title=title.name)
    await _tell(session, user.id, NotificationKind.HONOUR_GRANTED, row.id, title.name, reason)
    return True


async def revoke(session: AsyncSession, user: User, grant_id: uuid.UUID, reason: str) -> None:
    _require_admin(user)
    row = await TitleRepository(session).grant_row(grant_id)
    if row is None or row.revoked_at is not None:
        raise NotFound("Титул не знайдено.")
    row.revoked_at, row.revoke_reason, row.is_primary = datetime.now(UTC), reason, False
    audit.record(session, user, "title.revoke", "user", row.user_id, row.title.name, reason=reason)
    await _tell(session, row.user_id, NotificationKind.HONOUR_REVOKED, row.id, row.title.name, reason)
    await session.commit()


async def holders(
    session: AsyncSession, user: User, limit: int, offset: int
) -> tuple[list[TitleHolderOut], int]:
    _require_admin(user)
    rows, total = await TitleRepository(session).holders(limit, offset)
    now = datetime.now(UTC)
    return [
        TitleHolderOut(
            id=g.id,
            title=UserTitleOut.of(g, active=_active(g, now)),
            author_alias=p.alias,
            author_slug=p.slug,
            reason=g.reason,
            revoked_at=g.revoked_at,
            revoke_reason=g.revoke_reason,
        )
        for g, p in rows
    ], total
