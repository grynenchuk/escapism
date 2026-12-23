"""What other modules ask of contests, or tell them. Apart from the service, which calls into them."""

import uuid
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.contests import audience
from app.modules.contests.models import Contest, ContestScope, ContestStatus, EntryStatus
from app.modules.contests.repository import ContestRepository
from app.modules.social.models import NotificationKind

LEFT = "Автор більше не учасник спільноти"


async def contest_named(session: AsyncSession, slug: str) -> Contest | None:
    """For an award that refers to a contest."""
    return await ContestRepository(session).by_slug(slug)


async def count(session: AsyncSession, user_id: uuid.UUID) -> int:
    """Participation is confirmed once submissions have closed with the entry still in."""
    return await ContestRepository(session).participation_count(user_id, datetime.now(UTC))


async def judging_counts(session: AsyncSession, user_id: uuid.UUID) -> tuple[int, int]:
    """Ballots cast as a reader, and entries marked as a judge."""
    return await ContestRepository(session).judging_counts(user_id)


async def member_left(
    session: AsyncSession, community_id: uuid.UUID, user_id: uuid.UUID, *, forced: bool
) -> None:
    """Leaving of one's own accord counts until entries close; being removed or blocked, until judging
    does. The caller commits."""
    repository, now = ContestRepository(session), datetime.now(UTC)
    for contest in await repository.of_community(community_id):
        until = contest.voting_close_at if forced else contest.submissions_close_at
        if contest.scope != ContestScope.COMMUNITY or (until is not None and until <= now):
            continue
        for entry in await repository.entries_of(contest.id, user_id):
            if entry.status == EntryStatus.ACTIVE:
                entry.status, entry.removed_reason = EntryStatus.INELIGIBLE, LEFT


async def member_returned(session: AsyncSession, community_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Back before entries close: their poems are in again."""
    repository, now = ContestRepository(session), datetime.now(UTC)
    for contest in await repository.of_community(community_id):
        if contest.submissions_close_at is None or contest.submissions_close_at <= now:
            continue
        for entry in await repository.entries_of(contest.id, user_id):
            if entry.status == EntryStatus.INELIGIBLE:
                entry.status, entry.removed_reason = EntryStatus.ACTIVE, None


def _running(contest: Contest, now: datetime) -> bool:
    return contest.status == ContestStatus.PUBLISHED and (
        contest.voting_close_at is None or contest.voting_close_at > now
    )


async def community_deleted(session: AsyncSession, actor_id: uuid.UUID, community_id: uuid.UUID) -> None:
    now = datetime.now(UTC)
    for contest in await ContestRepository(session).of_community(community_id):
        if _running(contest, now):
            contest.status = ContestStatus.CANCELLED
            await audience.tell(
                session,
                contest,
                await audience.involved(session, contest.id),
                NotificationKind.CONTEST_CANCELLED,
                actor_id,
            )


async def account_deleted(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Before the account goes: its drafts go with it, running contests are cancelled, and what is over
    stays with its poems and results. Nobody is left to send a notice from."""
    repository, now = ContestRepository(session), datetime.now(UTC)
    for contest in await repository.curated_by(user_id, lock=True):
        if contest.status == ContestStatus.DRAFT:
            await repository.remove(contest)
        elif _running(contest, now):
            contest.status = ContestStatus.CANCELLED
