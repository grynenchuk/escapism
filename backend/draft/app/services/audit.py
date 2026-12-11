import uuid

from sqlalchemy.orm import Session

from app.models import AuditEntry, User


def record(
    db: Session,
    actor: User | None,
    action: str,
    target_type: str,
    target_id: uuid.UUID | str,
    target_label: str = "",
    **details,
) -> None:
    db.add(
        AuditEntry(
            actor_id=actor.id if actor else None,
            actor_label=f"{actor.profile.alias} <{actor.email}>"[:120] if actor else "Система",
            action=action,
            target_type=target_type,
            target_id=str(target_id),
            target_label=target_label[:200],
            details=details,
        )
    )
