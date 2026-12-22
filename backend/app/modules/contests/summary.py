"""The outcome of a contest, gathered by the server for a post that tells of it.

Nothing is stored: a correction of the results shows at once, and nothing shows before the announcement
or when the results are only for those who took part.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.contests import service
from app.modules.contests.access import announced
from app.modules.contests.models import Contest, JudgeStatus, Judging, ResultsVisibility
from app.modules.contests.repository import ContestRepository
from app.modules.contests.schemas import ContestSummary, Decision, EntryOut, SummaryWinner
from app.modules.publications.schemas import AuthorOut

PODIUM = 3


def tellable(contest: Contest) -> bool:
    return announced(contest) and contest.results_visibility == ResultsVisibility.PUBLIC


async def _winners(
    session: AsyncSession, contest: Contest, standings: list[service.Standing]
) -> list[SummaryWinner]:
    """What the organiser confirmed; until then, the first three places of the count."""
    scored = {entry.id: (entry, points, place) for entry, points, _, _, place in standings}
    history = await ContestRepository(session).decisions(contest.id)
    if history:
        chosen = [Decision(**item) for item in history[0].decisions if item.get("kind") != "participant"]
    else:
        chosen = [
            Decision(entry_id=entry.id, kind="place", place=place)
            for entry, _, _, _, place in standings
            if place and place <= PODIUM
        ]
    winners = []
    for decision in sorted(chosen, key=lambda item: item.place or PODIUM * 100):
        if decision.entry_id not in scored:
            continue
        entry, points, _ = scored[decision.entry_id]
        shown = EntryOut.of(entry, mine=False, manages=False)
        winners.append(
            SummaryWinner(
                place=decision.place if decision.kind == "place" else None,
                award=decision.title or service.default_title(decision),
                work=shown.title,
                author=shown.author,
                points=points,
            )
        )
    return winners


async def of(session: AsyncSession, contest: Contest) -> ContestSummary:
    """The caller has checked that the outcome may be told."""
    repository = ContestRepository(session)
    standings, ballots = await service.standings_of(session, contest)
    judges = [
        AuthorOut.of(row.profile)
        for row in await repository.judges(contest.id)
        if row.status == JudgeStatus.ACCEPTED and contest.judging != Judging.READERS
    ]
    return ContestSummary(
        slug=contest.slug,
        title=contest.title,
        judging=Judging(contest.judging),
        participants=len({entry.author_id for entry, *_ in standings}),
        works=len(standings),
        ballots_count=ballots,
        judges=judges,
        winners=await _winners(session, contest, standings),
    )


async def by_ids(session: AsyncSession, ids: set[uuid.UUID]) -> dict[uuid.UUID, ContestSummary]:
    found = {}
    for contest_id in ids:
        contest = await ContestRepository(session).by_id(contest_id)
        if contest is not None and tellable(contest):
            found[contest_id] = await of(session, contest)
    return found
