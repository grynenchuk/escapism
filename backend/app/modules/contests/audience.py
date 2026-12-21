"""Telling people about contests, through the one notification system. Large sends go by the job queue."""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.contests.models import Contest, ContestScope, JudgeStatus
from app.modules.contests.repository import ContestRepository
from app.modules.jobs.service import enqueue
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify

ANNOUNCE_JOB = "contests.announce"
CLOSING_JOB = "contests.closing"
JUDGING_JOB = "contests.judging"
# The close of judging: the outcome is frozen, and told once the announcement day comes.
AWARDS_JOB = "contests.awards"
BATCH = 1000
CLOSING_NOTICE = timedelta(days=1)


async def tell(
    session: AsyncSession,
    contest: Contest,
    recipients: Sequence[uuid.UUID] | set[uuid.UUID],
    kind: NotificationKind,
    actor_id: uuid.UUID | None = None,
) -> None:
    """Callers commit. A contest whose organiser is gone has nobody to speak for it."""
    actor = actor_id or contest.curator_id
    if actor is None:
        return
    ordered = sorted(recipients)
    for start in range(0, len(ordered), BATCH):
        await notify(
            session,
            ordered[start : start + BATCH],
            actor,
            kind,
            group=f"{kind}:{contest.id}",
            contest_id=contest.id,
        )


async def involved(session: AsyncSession, contest_id: uuid.UUID) -> set[uuid.UUID]:
    """Participants and judges: those a change concerns."""
    repository = ContestRepository(session)
    judges = await repository.judges(contest_id)
    return await repository.participants(contest_id) | {
        row.user_id for row in judges if row.status in (JudgeStatus.INVITED, JudgeStatus.ACCEPTED)
    }


async def audience(session: AsyncSession, contest: Contest) -> set[uuid.UUID]:
    """Whom a contest is news to: its community, the platform, or the organiser's followers."""
    repository = ContestRepository(session)
    if contest.scope == ContestScope.COMMUNITY:
        return await repository.member_ids(contest.community_id) if contest.community_id else set()
    if contest.scope == ContestScope.OFFICIAL:
        return await repository.active_user_ids()
    return await repository.follower_ids(contest.curator_id) if contest.curator_id else set()


async def _at(session: AsyncSession, kind: str, contest: Contest, when: datetime, *, stamp: datetime) -> None:
    """A moved deadline gets a job of its own; an early one finds nothing to do."""
    delay = max(when - datetime.now(UTC), timedelta(0))
    key = f"{kind}:{contest.id}:{int(stamp.timestamp())}"
    await enqueue(session, kind, {"contest": str(contest.id)}, key, delay)


async def schedule(session: AsyncSession, contest: Contest) -> None:
    """Everything that is to happen by itself. Asking again for the same moment changes nothing."""
    closes, voting = contest.submissions_close_at, contest.voting_close_at
    if closes is None or voting is None:
        return
    await enqueue(session, ANNOUNCE_JOB, {"contest": str(contest.id)}, f"{ANNOUNCE_JOB}:{contest.id}")
    if closes > datetime.now(UTC):
        await _at(session, CLOSING_JOB, contest, closes - CLOSING_NOTICE, stamp=closes)
    await _at(session, JUDGING_JOB, contest, closes + timedelta(minutes=1), stamp=closes)
    await _at(session, AWARDS_JOB, contest, voting + timedelta(minutes=1), stamp=voting)
    if (later := contest.results_announce_at) and later > voting:
        await _at(session, AWARDS_JOB, contest, later + timedelta(minutes=1), stamp=later)
