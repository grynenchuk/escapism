import uuid

from sqlalchemy.orm import Session

from app.core.errors import Conflict
from app.domain.enums import UserStatus
from app.domain.permissions import Permission
from app.models import Announcement, User
from app.repositories.system import SystemRepository
from app.services import audit, jobs
from app.services.access import require


def notify(
    db: Session,
    user_ids: list[uuid.UUID],
    *,
    kind: str,
    title: str,
    key: str,
    body: str = "",
    link: str = "",
    email: bool = False,
) -> int:
    """Adds in-app notifications and, when asked, one email job per new notification."""
    values = {"kind": kind, "title": title[:200], "body": body, "link": link, "dedupe_key": key}
    created = SystemRepository(db).notify(user_ids, values)
    if email:
        for notification_id, _ in created:
            jobs.enqueue(
                db, "email_notification", {"notification": str(notification_id)}, str(notification_id)
            )
    return len(created)


def announce(db: Session, actor: User, title: str, body: str, link: str) -> Announcement:
    require(actor, Permission.ANNOUNCE)
    item = Announcement(id=uuid.uuid4(), title=title, body=body, link=link, created_by=actor.id)
    db.add(item)
    db.flush()
    jobs.enqueue(db, "deliver_announcement", {"announcement": str(item.id)}, str(item.id))
    audit.record(db, actor, "notification.announce", "announcement", item.id, title)
    db.commit()
    db.refresh(item)
    return item


def deliver_announcement(db: Session, announcement_id: uuid.UUID) -> int:
    item = db.get(Announcement, announcement_id)
    if item is None:
        raise Conflict("Оголошення вже видалено.")
    users = SystemRepository(db).active_user_ids()
    for start in range(0, len(users), 1000):
        notify(
            db,
            users[start : start + 1000],
            kind="announcement",
            title=item.title,
            body=item.body,
            link=item.link,
            key=f"announcement:{item.id}",
        )
    item.recipients = len(users)
    return len(users)


def wants_email(user: User) -> bool:
    return user.status == UserStatus.ACTIVE and user.email_notifications
