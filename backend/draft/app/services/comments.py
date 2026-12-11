import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, NotFound
from app.domain.enums import ReportStatus
from app.domain.permissions import Permission
from app.models import Comment, CommentReport, User
from app.repositories.reading import ReadingRepository
from app.repositories.works import WorkRepository
from app.services import audit
from app.services.access import require
from app.services.notifications import notify
from app.services.settings import get_config


def add(
    db: Session, user: User, work_id: uuid.UUID, body: str, parent_id: uuid.UUID | None, quote: str | None
) -> Comment:
    if not get_config(db).comments_enabled:
        raise Forbidden("Коментарі тимчасово вимкнено.", "comments_disabled")
    work = WorkRepository(db).public_by_id(work_id)
    if work is None:
        raise NotFound("Твір не знайдено.")
    if not user.profile.is_public:  # legacy rule: comments are signed with an open profile
        raise Forbidden("Щоб коментувати, відкрий свій профіль у налаштуваннях.", "profile_required")
    if ReadingRepository(db).is_blocked(work.author_id, user.id):
        raise Forbidden("Автор обмежив твої коментарі до своїх творів.", "blocked")
    parent = db.get(Comment, parent_id) if parent_id else None
    if parent_id and (parent is None or parent.work_id != work.id or parent.deleted_at):
        raise NotFound("Коментар, на який ти відповідаєш, видалено.")
    # One level of replies: an answer to a reply joins the same thread.
    root_id = (parent.parent_id or parent.id) if parent else None
    comment = Comment(
        id=uuid.uuid4(), work_id=work.id, user_id=user.id, parent_id=root_id, body=body, quote=quote or None
    )
    db.add(comment)
    db.flush()
    link = f"/works/{work.slug}#comment-{comment.id}"
    people = {work.author_id: f"{user.profile.alias} коментує «{work.title}»"}
    if parent:
        people[parent.user_id] = f"{user.profile.alias} відповідає на твій коментар"
    for person, title in people.items():
        if person != user.id:
            notify(
                db,
                [person],
                kind="comment",
                title=title,
                body=body[:300],
                link=link,
                key=f"comment:{comment.id}",
            )
    db.commit()
    db.refresh(comment)
    return comment


def _live(db: Session, comment_id: uuid.UUID) -> Comment:
    comment = db.get(Comment, comment_id, with_for_update={"of": Comment})
    if comment is None or comment.deleted_at:
        raise NotFound("Коментар не знайдено.")
    return comment


def edit(db: Session, user: User, comment_id: uuid.UUID, body: str) -> Comment:
    comment = _live(db, comment_id)
    if comment.user_id != user.id:
        raise Forbidden()
    comment.body, comment.edited_at = body, datetime.now(UTC)
    db.commit()
    return comment


def _erase(comment: Comment) -> None:
    """Replies keep their place, so the row stays and its text goes."""
    comment.body, comment.quote, comment.deleted_at = "", None, datetime.now(UTC)


def delete(db: Session, user: User, comment_id: uuid.UUID) -> None:
    comment = _live(db, comment_id)
    if comment.user_id != user.id:
        require(user, Permission.COMMENT_MODERATE)
        audit.record(
            db, user, "comment.delete", "comment", comment.id, comment.author.alias, text=comment.body[:500]
        )
        _close_reports(db, user, comment.id, ReportStatus.UPHELD)
    _erase(comment)
    db.commit()


def report(db: Session, user: User, comment_id: uuid.UUID, reason: str) -> None:
    comment = _live(db, comment_id)
    if comment.user_id == user.id:
        raise Conflict("Це твій коментар: його можна просто видалити.")
    if ReadingRepository(db).count(CommentReport, comment_id=comment.id, reporter_id=user.id):
        raise Conflict("Ти вже поскаржився на цей коментар.")
    db.add(CommentReport(comment_id=comment.id, reporter_id=user.id, reason=reason))
    db.commit()


def _close_reports(db: Session, user: User, comment_id: uuid.UUID, status: ReportStatus) -> None:
    for item in ReadingRepository(db).open_reports_on(comment_id):
        item.status, item.resolved_by, item.resolved_at = status, user.id, datetime.now(UTC)


def resolve_report(db: Session, user: User, report_id: uuid.UUID, uphold: bool) -> None:
    """Upholding removes the comment. Either decision closes every open report on it."""
    require(user, Permission.COMMENT_MODERATE)
    item = db.get(CommentReport, report_id)
    if item is None:
        raise NotFound("Скаргу не знайдено.")
    if item.status != ReportStatus.OPEN:
        raise Conflict("Цю скаргу вже розглянуто.")
    comment = item.comment
    audit.record(
        db, user, "report.uphold" if uphold else "report.dismiss", "comment", comment.id,
        comment.author.alias, text=comment.body[:500], reason=item.reason,
    )  # fmt: skip
    _close_reports(db, user, comment.id, ReportStatus.UPHELD if uphold else ReportStatus.DISMISSED)
    if uphold and not comment.deleted_at:
        _erase(comment)
    db.commit()
