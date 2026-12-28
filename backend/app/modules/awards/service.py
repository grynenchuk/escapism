"""Giving and taking back awards. An award is never deleted: revoking keeps it in the history."""

import uuid
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.awards.models import Award, AwardKind, AwardStatus
from app.modules.awards.repository import AwardRepository
from app.modules.awards.schemas import AwardAdminOut, AwardIn, AwardOut
from app.modules.certificates import service as certificates
from app.modules.contests import participation
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

PLATFORM = "Escapism"
_WEIGHT = {
    AwardKind.LAUREATE: 1,
    AwardKind.PLACE: 2,
    AwardKind.JURY: 3,
    AwardKind.DISCOVERY: 4,
    AwardKind.DEBUT: 5,
    AwardKind.CONTRIBUTION: 6,
    AwardKind.AUDIENCE: 7,
    AwardKind.FINALIST: 8,
    AwardKind.PARTICIPANT: 9,
}


async def counts(session: AsyncSession, user_id: uuid.UUID) -> tuple[int, int]:
    return await AwardRepository(session).counts(user_id)


async def confirmed(session: AsyncSession, award_id: uuid.UUID) -> Award:
    award = await AwardRepository(session).get(award_id)
    if award is None or award.status != AwardStatus.CONFIRMED:
        raise NotFound("Чинну нагороду не знайдено.")
    return award


async def of_contest(session: AsyncSession, contest_id: uuid.UUID) -> list[Award]:
    return await AwardRepository(session).of_contest(contest_id)


async def of_contest_public(session: AsyncSession, contest_id: uuid.UUID, slug: str) -> list[AwardOut]:
    rows = await AwardRepository(session).of_contest(contest_id)
    shown = [row for row in rows if row.kind != AwardKind.PARTICIPANT]
    return await _views(session, [(row, slug) for row in shown])


async def give(
    session: AsyncSession,
    actor: User | None,
    *,
    user_id: uuid.UUID,
    dedupe_key: str,
    certificate: bool = False,
    **values: object,
) -> Award | None:
    """In the caller's transaction, which has already decided that the actor may. Without an actor the rules
    give it, and then there is no certificate. None if already held."""
    award = await AwardRepository(session).add_once(
        user_id=user_id, dedupe_key=dedupe_key[:300], created_by=actor.id if actor else None, **values
    )
    if award is not None and actor is not None and certificate:
        await certificates.for_award(session, actor, award)
    if award is not None and award.kind != AwardKind.PARTICIPANT:
        await _tell(session, award, NotificationKind.HONOUR_GRANTED, award.note)
    return award


async def _tell(session: AsyncSession, award: Award, kind: NotificationKind, note: str) -> None:
    await notify(
        session,
        [award.user_id],
        None,
        kind,
        group=f"{kind}:award:{award.id}",
        subject=f"нагороду «{award.title}»",
        note=note,
        link="/achievements",
    )


async def take_back(session: AsyncSession, award: Award, reason: str) -> None:
    """The award and its certificate stop being valid; both stay on record."""
    award.status, award.revoked_at, award.revoke_reason = AwardStatus.REVOKED, datetime.now(UTC), reason
    await certificates.revoke_source(session, certificates.award_source(award.id), reason)
    if award.kind != AwardKind.PARTICIPANT:
        await _tell(session, award, NotificationKind.HONOUR_REVOKED, reason)


async def _views(session: AsyncSession, rows: list[tuple[Award, str | None]]) -> list[AwardOut]:
    numbers = await certificates.numbers(session, [certificates.award_source(row.id) for row, _ in rows])
    return [AwardOut.of(row, slug, numbers.get(certificates.award_source(row.id))) for row, slug in rows]


async def of_user(session: AsyncSession, user_id: uuid.UUID) -> list[AwardOut]:
    return await _views(session, await AwardRepository(session).of_user(user_id))


def most_important(items: list[AwardOut]) -> AwardOut | None:
    return min(items, key=lambda a: (_WEIGHT[a.kind], a.place or 0), default=None)


async def of_author(session: AsyncSession, slug: str) -> list[AwardOut]:
    profile = await publications.author(session, slug)
    return await of_user(session, profile.user_id)


async def get(session: AsyncSession, award_id: uuid.UUID) -> AwardOut:
    """A confirmed award of a public author."""
    repository = AwardRepository(session)
    found = await repository.with_slug(award_id)
    confirmed_one = found is not None and found[0].status == AwardStatus.CONFIRMED
    if found and confirmed_one and await publications.is_public_author(session, found[0].user_id):
        return (await _views(session, [found]))[0]
    raise NotFound("Нагороду не знайдено.")


# Administration


async def listing(
    session: AsyncSession, user: User, author_slug: str | None, limit: int, offset: int
) -> tuple[list[AwardAdminOut], int]:
    require(permissions_of(user), Permission.HONOURS_MANAGE)
    author_id = (await publications.author(session, author_slug)).user_id if author_slug else None
    rows, total = await AwardRepository(session).search(author_id, limit, offset)
    views = await _views(session, [(award, slug) for award, slug, _ in rows])
    return [
        AwardAdminOut(
            award=view,
            author_alias=profile.alias,
            author_slug=profile.slug,
            revoke_reason=award.revoke_reason,
            revoked_at=award.revoked_at,
        )
        for view, (award, _, profile) in zip(views, rows, strict=True)
    ], total


async def grant(session: AsyncSession, user: User, body: AwardIn) -> AwardOut:
    require(permissions_of(user), Permission.HONOURS_MANAGE)
    profile = await publications.author(session, body.author_slug)
    if profile.user_id == user.id:
        raise Forbidden("Не можна присвоїти нагороду самому собі.", "self_award")
    if (body.kind == AwardKind.PLACE) != (body.place is not None):
        raise Invalid("Місце вказують тільки для нагороди за місце.", "bad_place")
    contest = None
    if body.contest_slug:
        contest = await participation.contest_named(session, body.contest_slug)
        if contest is None:
            raise NotFound("Конкурс не знайдено.")
    named = f"{body.kind}:{body.place}:{body.nomination}:{body.title}:{body.contest_slug}"
    key = f"manual:{profile.user_id}:{named}"
    award = await give(
        session,
        user,
        user_id=profile.user_id,
        dedupe_key=key,
        certificate=body.certificate,
        kind=body.kind,
        title=body.title,
        description=body.description,
        contest_id=contest.id if contest else None,
        contest_title=contest.title if contest else "",
        nomination=body.nomination,
        place=body.place,
        note=body.note,
        issuer=PLATFORM,
    )
    if award is None:
        raise Conflict("Автор уже має таку нагороду.", "duplicate_award")
    audit.record(session, user, "award.grant", "award", award.id, award.title, author=profile.slug)
    await _refresh(session, profile.user_id)
    await session.commit()
    return await get_any(session, award.id)


async def get_any(session: AsyncSession, award_id: uuid.UUID) -> AwardOut:
    found = await AwardRepository(session).with_slug(award_id)
    if found is None:
        raise NotFound("Нагороду не знайдено.")
    return (await _views(session, [found]))[0]


async def revoke(session: AsyncSession, user: User, award_id: uuid.UUID, reason: str) -> None:
    require(permissions_of(user), Permission.HONOURS_MANAGE)
    award = await AwardRepository(session).get(award_id, lock=True)
    if award is None:
        raise NotFound("Нагороду не знайдено.")
    if award.status == AwardStatus.REVOKED:
        raise Conflict("Нагороду вже відкликано.", "revoked")
    await take_back(session, award, reason)
    audit.record(session, user, "award.revoke", "award", award.id, award.title, reason=reason)
    await _refresh(session, award.user_id)
    await session.commit()


async def _refresh(session: AsyncSession, user_id: uuid.UUID) -> None:
    # Imported here: the honours count awards, so they import this module.
    from app.modules.achievements import service as honours

    await honours.refresh(session, user_id)
