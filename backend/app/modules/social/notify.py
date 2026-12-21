"""The one way to tell someone something. Other modules call this; none writes notifications itself.

A notification holds no words of its own: what it is about is looked up when it is read, under the reader's
rights of that moment. Callers commit.
"""

import uuid
from collections.abc import Iterable
from datetime import UTC, datetime

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.social.models import (
    Notification,
    NotificationChannel,
    NotificationFrequency,
    NotificationKind,
    NotificationPreference,
    category_of,
)


async def notify(
    session: AsyncSession,
    recipients: Iterable[uuid.UUID],
    actor_id: uuid.UUID,
    kind: NotificationKind,
    *,
    group: str,
    post_id: uuid.UUID | None = None,
    community_id: uuid.UUID | None = None,
    event_id: uuid.UUID | None = None,
    contest_id: uuid.UUID | None = None,
    duel_id: uuid.UUID | None = None,
    at: datetime | None = None,
) -> None:
    """Nobody is told of what they did themselves, or of what they have switched off. Saying the same
    again before it was read moves the notification up instead of adding one.

    `group` is what notifications are gathered by; `at` lets one wait for a scheduled post.
    """
    wanted = set(recipients) - {actor_id}
    if not wanted:
        return
    off = await session.scalars(
        select(NotificationPreference.user_id).where(
            NotificationPreference.user_id.in_(wanted),
            NotificationPreference.category == category_of(kind),
            NotificationPreference.channel == NotificationChannel.IN_APP,
            NotificationPreference.frequency == NotificationFrequency.OFF,
        )
    )
    wanted -= set(off)
    if not wanted:
        return
    when = at or datetime.now(UTC)
    repeated = await session.scalars(
        update(Notification)
        .where(
            Notification.user_id.in_(wanted),
            Notification.actor_id == actor_id,
            Notification.kind == kind,
            Notification.group_key == group,
            Notification.post_id.is_not_distinct_from(post_id),
            Notification.read_at.is_(None),
        )
        .values(created_at=when)
        .returning(Notification.user_id)
    )
    for user_id in wanted - set(repeated):
        session.add(
            Notification(
                user_id=user_id,
                actor_id=actor_id,
                kind=kind,
                group_key=group,
                post_id=post_id,
                community_id=community_id,
                event_id=event_id,
                contest_id=contest_id,
                duel_id=duel_id,
                created_at=when,
            )
        )


async def retract(session: AsyncSession, user_id: uuid.UUID, group: str) -> None:
    """Takes back what is no longer true, such as a cancelled invitation."""
    await session.execute(
        delete(Notification).where(Notification.user_id == user_id, Notification.group_key == group)
    )
