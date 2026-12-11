"""Status changes, publication and featuring. The only module that writes `Work.status`."""

import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.db import session_scope
from app.core.errors import AppError, Conflict, Invalid
from app.domain.enums import WorkStatus as S
from app.domain.permissions import ROLE_PERMISSIONS, Permission
from app.domain.workflow import FEEDBACK_REQUIRED, Actor, actors_for, available, check_transition
from app.models import User, Work, WorkEvent
from app.repositories.reading import ReadingRepository
from app.repositories.users import UserRepository
from app.repositories.works import WorkRepository
from app.services import audit, jobs
from app.services.access import require
from app.services.notifications import notify
from app.services.works import check_ready, get_for

log = logging.getLogger(__name__)


def actors_of(user: User, work: Work) -> frozenset[Actor]:
    return actors_for(work.author_id == user.id, user.permissions)


def available_to(user: User, work: Work) -> list[S]:
    return available(S(work.status), actors_of(user, work))


def transition(
    db: Session,
    user: User,
    work_id: uuid.UUID,
    target: S,
    *,
    message: str = "",
    scheduled_for: datetime | None = None,
    rights_confirmed: bool = False,
) -> Work:
    """The row stays locked until commit, so of two simultaneous decisions the second sees the first."""
    work = get_for(db, user, work_id, lock=True)
    current = S(work.status)
    check_transition(current, target, actors_of(user, work))
    message = message.strip()
    if target in FEEDBACK_REQUIRED and not message:
        raise Invalid("Поясни авторові своє рішення.", "feedback_required")
    if target == S.SUBMITTED:
        check_ready(work)
        if not rights_confirmed:
            raise Invalid("Підтверди, що маєш права на цей текст.", "rights_required")
    if target == S.SCHEDULED:
        if scheduled_for is None or scheduled_for.tzinfo is None or scheduled_for <= datetime.now(UTC):
            raise Invalid("Обери час публікації в майбутньому.", "bad_schedule")
        work.scheduled_for = scheduled_for
    if target == S.IN_REVIEW:
        work.reviewer_id = user.id
    _apply(db, work, target, user, message)
    if work.author_id != user.id:
        audit.record(db, user, "work.status", "work", work.id, work.title, **{"from": current, "to": target})
    db.commit()
    db.refresh(work)
    return work


def _apply(db: Session, work: Work, target: S, actor: User | None, message: str) -> None:
    now = datetime.now(UTC)
    previous = S(work.status)
    work.status = target
    if target == S.SUBMITTED:
        work.submitted_at = now
    if target != S.SCHEDULED:
        work.scheduled_for = None
    if target == S.PUBLISHED:
        work.published_at = work.published_at or now
    elif previous == S.PUBLISHED:
        work.featured_at = None
    event = WorkEvent(
        id=uuid.uuid4(),
        work_id=work.id,
        actor_id=actor.id if actor else None,
        from_status=previous,
        to_status=target,
        message=message,
    )
    db.add(event)
    db.flush()
    _tell(db, work, target, event, by_author=actor is not None and actor.id == work.author_id)


_AUTHOR_NEWS = {
    S.IN_REVIEW: "Редакція взяла на розгляд «{}»",
    S.CHANGES_REQUESTED: "Редакція просить доопрацювати «{}»",
    S.REJECTED: "Редакція відхилила «{}»",
    S.APPROVED: "«{}» схвалено",
    S.SCHEDULED: "Публікацію «{}» заплановано",
    S.PUBLISHED: "«{}» опубліковано",
    S.ARCHIVED: "«{}» перенесено в архів",
}
_WORTH_EMAIL = {S.CHANGES_REQUESTED, S.REJECTED, S.PUBLISHED}


def _tell(db: Session, work: Work, target: S, event: WorkEvent, by_author: bool) -> None:
    if target == S.SUBMITTED:
        roles = [role for role, granted in ROLE_PERMISSIONS.items() if Permission.WORK_REVIEW in granted]
        editors = [u for u in UserRepository(db).ids_with_roles(roles) if u != work.author_id]
        notify(
            db, editors, kind="submission", title=f"Нове подання: «{work.title}»", body=work.author.alias,
            link=f"/editorial/{work.id}", key=f"event:{event.id}",
        )  # fmt: skip
    elif target in _AUTHOR_NEWS and not by_author:
        link = f"/works/{work.slug}" if target == S.PUBLISHED else f"/write/{work.id}"
        notify(
            db, [work.author_id], kind=f"work_{target}", title=_AUTHOR_NEWS[target].format(work.title),
            body=event.message, link=link, key=f"event:{event.id}", email=target in _WORTH_EMAIL,
        )  # fmt: skip
    if target == S.PUBLISHED:
        # Keyed by the work: publishing again after a correction does not notify followers twice.
        jobs.enqueue(db, "notify_followers", {"work": str(work.id)}, str(work.id))


def notify_followers(db: Session, work_id: uuid.UUID) -> int:
    work = WorkRepository(db).public_by_id(work_id)
    if work is None:
        return 0
    return notify(
        db,
        ReadingRepository(db).follower_ids(work.author_id),
        kind="new_work",
        title=f"{work.author.alias}: «{work.title}»",
        body=work.summary or work.excerpt,
        link=f"/works/{work.slug}",
        key=f"new_work:{work.id}",
        email=True,
    )


def publish_due() -> int:
    """Publishes works whose time has come. Each has its own transaction, so one failure does not hold up
    the others, and the locked status check prevents publishing twice."""
    with session_scope() as db:
        due = WorkRepository(db).due(datetime.now(UTC))
    published = 0
    for work_id in due:
        try:
            with session_scope() as db:
                work = WorkRepository(db).get(work_id, lock=True)
                if work is None or work.status != S.SCHEDULED or work.scheduled_for is None:
                    continue
                if work.scheduled_for > datetime.now(UTC):
                    continue  # rescheduled meanwhile
                check_transition(S(work.status), S.PUBLISHED, frozenset({Actor.SYSTEM}))
                _apply(db, work, S.PUBLISHED, None, "")
                published += 1
        except Exception:
            log.exception("scheduled publication failed", extra={"work": str(work_id)})
    return published


def set_featured(db: Session, user: User, work_id: uuid.UUID, featured: bool) -> Work:
    require(user, Permission.WORK_FEATURE)
    work = get_for(db, user, work_id, lock=True)
    if featured and work.status != S.PUBLISHED:
        raise Conflict("На головну можна винести лише опублікований твір.")
    work.featured_at = datetime.now(UTC) if featured else None
    audit.record(db, user, "work.feature" if featured else "work.unfeature", "work", work.id, work.title)
    db.commit()
    db.refresh(work)
    return work


def bulk(db: Session, user: User, ids: list[uuid.UUID], target: S) -> list[dict]:
    """Applies one change to many works. Works that cannot change are reported, not skipped silently."""
    results = []
    for work_id in ids:
        try:
            transition(db, user, work_id, target)
            results.append({"id": work_id, "ok": True, "error": None})
        except AppError as error:
            db.rollback()
            results.append({"id": work_id, "ok": False, "error": error.message})
    return results
