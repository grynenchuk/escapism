"""The one way to tell someone something. Other modules call this; none writes notifications itself.

What a notification is about is looked up when it is read, under the reader's rights of that moment. A
decision is the exception: its subject, reason and address are kept as they were, since the thing itself may
be gone by then. Callers commit.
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
    actor_id: uuid.UUID | None,
    kind: NotificationKind,
    *,
    group: str,
    post_id: uuid.UUID | None = None,
    community_id: uuid.UUID | None = None,
    event_id: uuid.UUID | None = None,
    contest_id: uuid.UUID | None = None,
    duel_id: uuid.UUID | None = None,
    at: datetime | None = None,
    subject: str = "",
    note: str = "",
    link: str = "",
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
    subject, note = subject[:200], note[:500]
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
        .values(created_at=when, subject=subject, note=note, link=link)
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
                subject=subject,
                note=note,
                link=link,
            )
        )


async def retract(session: AsyncSession, user_id: uuid.UUID, group: str) -> None:
    """Takes back what is no longer true, such as a cancelled invitation."""
    await session.execute(
        delete(Notification).where(Notification.user_id == user_id, Notification.group_key == group)
    )


async def take_back(
    session: AsyncSession, actor_id: uuid.UUID, groups: Iterable[str], note: str = ""
) -> None:
    """What this person did is undone: a like taken back, or the comment with these words removed."""
    statement = delete(Notification).where(
        Notification.actor_id == actor_id, Notification.group_key.in_(list(groups))
    )
    if note:
        statement = statement.where(Notification.note == note[:500])
    await session.execute(statement)


async def reword(session: AsyncSession, group: str, note: str) -> None:
    """The words were edited: whoever was told of them reads them as they are now."""
    await session.execute(update(Notification).where(Notification.group_key == group).values(note=note[:500]))


async def forget(session: AsyncSession, groups: Iterable[str]) -> None:
    """The thing itself is gone, and with it everything said about it to anyone."""
    await session.execute(delete(Notification).where(Notification.group_key.in_(list(groups))))


async def settle_request(session: AsyncSession, group: str, actor_id: uuid.UUID | None = None) -> None:
    """A request was decided or withdrawn: nobody is asked about it any more."""
    statement = delete(Notification).where(
        Notification.kind == NotificationKind.REQUEST_NEW, Notification.group_key == group
    )
    if actor_id is not None:
        statement = statement.where(Notification.actor_id == actor_id)
    await session.execute(statement)


async def reacted(
    session: AsyncSession,
    actor_id: uuid.UUID,
    author_id: uuid.UUID,
    message_id: uuid.UUID,
    kind: str | None,
    *,
    link: str,
    words: str = "",
) -> None:
    """Tells the writer of a message in a chat of a reaction to it; one taken back is no longer told of.
    The words of a private message are never passed: they are kept sealed, and here would not be."""
    group = f"message-reaction:{message_id}"
    if kind is None:
        await take_back(session, actor_id, [group])
        return
    await notify(
        session,
        [author_id],
        actor_id,
        NotificationKind.MESSAGE_REACTION,
        group=group,
        subject=kind,
        note=words,
        link=link,
    )
