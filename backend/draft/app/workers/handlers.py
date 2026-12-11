"""What each kind of job does. A handler returns a short result for the admin panel."""

import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.repositories.system import SystemRepository
from app.repositories.users import UserRepository
from app.repositories.works import WorkRepository
from app.services import editorial, email, jobs, media, notifications, stats


def delete_files(db: Session, payload: dict) -> str:
    for media_id in payload["media"]:
        media.remove_files(uuid.UUID(media_id))
    return f"{len(payload['media'])} files"


def maintenance(db: Session, payload: dict) -> str:
    now, system = datetime.now(UTC), SystemRepository(db)
    expired = UserRepository(db).delete_expired()
    finished = system.delete_finished_jobs(now - timedelta(days=30))
    tags = WorkRepository(db).delete_unused_tags()
    # An upload that was never attached to anything. A week covers an unfinished draft.
    unused = system.unused_media(now - timedelta(days=7))
    if unused:
        jobs.enqueue(db, "delete_files", {"media": [str(m.id) for m in unused]}, f"unused:{payload['day']}")
        for item in unused:
            db.delete(item)
    return f"sessions and links: {expired}, jobs: {finished}, tags: {tags}, images: {len(unused)}"


HANDLERS: dict[str, Callable[[Session, dict], str | None]] = {
    "email_link": lambda db, p: email.send_link(db, uuid.UUID(p["user"]), p["purpose"]),
    "email_notification": lambda db, p: email.send_notification(db, uuid.UUID(p["notification"])),
    "process_image": lambda db, p: media.process(db, uuid.UUID(p["media"])),
    "delete_files": delete_files,
    "notify_followers": lambda db, p: f"{editorial.notify_followers(db, uuid.UUID(p['work']))} readers",
    "deliver_announcement": lambda db, p: (
        f"{notifications.deliver_announcement(db, uuid.UUID(p['announcement']))} users"
    ),
    "apply_views": lambda db, p: f"{stats.apply_views(db, p['batch'])} views",
    "maintenance": maintenance,
}
