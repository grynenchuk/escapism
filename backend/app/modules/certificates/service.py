"""Issuing, checking, reissuing and revoking certificates.

What is printed is copied when a certificate is issued, and the PDF is drawn from that copy on demand, so a
document can always be produced again and never changes under its number.
"""

import asyncio
import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.awards.models import Award, AwardKind
from app.modules.certificates import pdf
from app.modules.certificates.models import Certificate, CertificateStatus, TemplateKind
from app.modules.certificates.repository import CertificateRepository
from app.modules.certificates.schemas import (
    CertificateAdminOut,
    CertificateIssue,
    CertificateOut,
    TemplateOut,
    TemplateUpdate,
)
from app.modules.publications import service as publications
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

_HONOURS = {AwardKind.DEBUT, AwardKind.DISCOVERY, AwardKind.CONTRIBUTION, AwardKind.LAUREATE}


def award_source(award_id: uuid.UUID) -> str:
    return f"award:{award_id}"


def _template_of(award: Award) -> TemplateKind:
    if award.kind == AwardKind.PLACE:
        return TemplateKind.WINNER if award.place == 1 else TemplateKind.PLACE
    if award.kind == AwardKind.FINALIST:
        return TemplateKind.FINALIST
    if award.kind == AwardKind.PARTICIPANT:
        return TemplateKind.PARTICIPANT
    return TemplateKind.HONOUR if award.kind in _HONOURS else TemplateKind.JURY


async def numbers(session: AsyncSession, sources: list[str]) -> dict[str, str]:
    return await CertificateRepository(session).numbers(sources)


async def of_user(session: AsyncSession, user_id: uuid.UUID) -> list[CertificateOut]:
    """Every valid certificate of a person, whatever it was issued for."""
    return [CertificateOut.of(row) for row in await CertificateRepository(session).of_user(user_id)]


async def _issue(
    session: AsyncSession,
    actor: User,
    *,
    user_id: uuid.UUID,
    template: TemplateKind,
    source: str,
    data: dict[str, str],
    signer: str = "",
) -> Certificate:
    """One valid certificate for one thing: asking again returns it."""
    repository = CertificateRepository(session)
    if existing := await repository.issued_for(source):
        return existing
    wording = await repository.template(template)
    profile = await repository.profile(user_id)
    if wording is None or profile is None:
        raise NotFound("Шаблон або автора не знайдено.")
    row = Certificate(
        number=f"ESC-{datetime.now(UTC).year}-{secrets.token_hex(6).upper()}",
        user_id=user_id,
        template=template,
        source=source,
        issued_by=actor.id,
        data={
            "heading": wording.heading,
            "line": wording.line,
            "accent": wording.accent,
            # A contest is signed by its organiser; everything else by the platform's signer.
            "signer_name": signer or wording.signer_name or "Команда Escapism",
            "signer_title": "Організатор конкурсу" if signer else wording.signer_title,
            "recipient": profile.alias,
            **data,
        },
    )
    await repository.add(row)
    return row


async def for_award(session: AsyncSession, actor: User, award: Award) -> Certificate:
    """In the caller's transaction, which has already checked that the actor may."""
    return await _issue(
        session,
        actor,
        user_id=award.user_id,
        template=_template_of(award),
        source=award_source(award.id),
        signer=award.issuer if award.issuer != "Escapism" else "",
        data={
            "title": award.title,
            "contest_title": award.contest_title,
            "nomination": award.nomination,
            "entry_title": award.entry_title,
            "place": str(award.place or ""),
        },
    )


async def revoke_source(session: AsyncSession, source: str, reason: str) -> None:
    if row := await CertificateRepository(session).issued_for(source):
        row.status, row.revoke_reason = CertificateStatus.REVOKED, reason
        await session.flush()


async def _tell(session: AsyncSession, row: Certificate, kind: NotificationKind, note: str = "") -> None:
    await notify(
        session,
        [row.user_id],
        None,
        kind,
        group=f"{kind}:certificate:{row.number}",
        subject=f"сертифікат «{row.data.get('title') or row.data.get('heading', '')}»",
        note=note,
        link=f"/certificates/{row.number}",
    )


# Anyone


async def _found(session: AsyncSession, number: str, *, lock: bool = False) -> Certificate:
    row = await CertificateRepository(session).by_number(number.strip().upper(), lock=lock)
    if row is None:
        raise NotFound("Сертифіката з таким номером немає.")
    return row


async def verify(session: AsyncSession, number: str) -> CertificateOut:
    return CertificateOut.of(await _found(session, number))


async def document(session: AsyncSession, number: str, site_url: str) -> tuple[str, bytes]:
    row = await _found(session, number)
    if row.status != CertificateStatus.ISSUED:
        raise Conflict("Цей сертифікат більше не чинний.", "not_valid")
    link = f"{site_url.rstrip('/')}/certificates/{row.number}"
    content = await asyncio.to_thread(pdf.render, row.number, row.data, row.issued_at, link)
    return row.number, content


# Administration


def _require_admin(user: User) -> None:
    require(permissions_of(user), Permission.HONOURS_MANAGE)


async def listing(
    session: AsyncSession, user: User, limit: int, offset: int
) -> tuple[list[CertificateAdminOut], int]:
    _require_admin(user)
    rows, total = await CertificateRepository(session).search(limit, offset)
    return [
        CertificateAdminOut(
            certificate=CertificateOut.of(row), author_slug=profile.slug, revoke_reason=row.revoke_reason
        )
        for row, profile in rows
    ], total


async def issue(session: AsyncSession, user: User, body: CertificateIssue) -> CertificateOut:
    _require_admin(user)
    if body.award_id:
        # Imported here: awards issue certificates, so they import this module.
        from app.modules.awards import service as awards

        row = await for_award(session, user, await awards.confirmed(session, body.award_id))
    elif body.author_slug and body.achievement_id:
        from app.modules.achievements import service as honours

        profile = await publications.author(session, body.author_slug)
        title = await honours.earned_title(session, profile.user_id, body.achievement_id)
        if title is None:
            raise NotFound("Такого досягнення в автора немає.")
        row = await _issue(
            session,
            user,
            user_id=profile.user_id,
            template=TemplateKind.ACHIEVEMENT,
            source=f"achievement:{profile.user_id}:{body.achievement_id}",
            data={"title": title},
        )
    else:
        raise Invalid("Вкажи нагороду або досягнення автора.", "nothing_to_certify")
    audit.record(session, user, "certificate.issue", "certificate", row.number, row.data.get("title", ""))
    await _tell(session, row, NotificationKind.HONOUR_GRANTED)
    await session.commit()
    return CertificateOut.of(row)


async def reissue(session: AsyncSession, user: User, number: str) -> CertificateOut:
    """A new number with the template's and the author's current wording; the old one is kept."""
    _require_admin(user)
    old = await _found(session, number, lock=True)
    if old.status != CertificateStatus.ISSUED:
        raise Conflict("Перевидати можна тільки чинний сертифікат.", "not_valid")
    old.status = CertificateStatus.SUPERSEDED
    await session.flush()
    kept = ("title", "contest_title", "nomination", "entry_title", "place")
    signer = old.data.get("signer_name", "") if old.data.get("signer_title") == "Організатор конкурсу" else ""
    new = await _issue(
        session,
        user,
        user_id=old.user_id,
        template=TemplateKind(old.template),
        source=old.source,
        data={name: old.data.get(name, "") for name in kept},
        signer=signer,
    )
    old.replaced_by = new.number
    audit.record(session, user, "certificate.reissue", "certificate", old.number, replaced_by=new.number)
    await _tell(session, new, NotificationKind.HONOUR_GRANTED, "Перевидано з новим номером.")
    await session.commit()
    return CertificateOut.of(new)


async def revoke(session: AsyncSession, user: User, number: str, reason: str) -> None:
    _require_admin(user)
    row = await _found(session, number, lock=True)
    if row.status != CertificateStatus.ISSUED:
        raise Conflict("Сертифікат уже не чинний.", "not_valid")
    row.status, row.revoke_reason = CertificateStatus.REVOKED, reason
    audit.record(session, user, "certificate.revoke", "certificate", row.number, reason=reason)
    await _tell(session, row, NotificationKind.HONOUR_REVOKED, reason)
    await session.commit()


async def templates(session: AsyncSession, user: User) -> list[TemplateOut]:
    _require_admin(user)
    return [TemplateOut.of(row) for row in await CertificateRepository(session).templates()]


async def change_template(
    session: AsyncSession, user: User, kind: TemplateKind, body: TemplateUpdate
) -> TemplateOut:
    """Documents already issued keep their wording."""
    _require_admin(user)
    row = await CertificateRepository(session).template(kind)
    if row is None:
        raise NotFound("Шаблон не знайдено.")
    changes = body.model_dump(exclude_none=True)
    for name, value in changes.items():
        setattr(row, name, value)
    audit.record(session, user, "certificate.template", "certificate_template", kind, changes=changes)
    await session.commit()
    return TemplateOut.of(row)
