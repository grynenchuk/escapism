"""Linear contests and their results."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.api.schemas import Page
from app.modules.awards.schemas import AwardOut
from app.modules.contests import announcement, qualifications, service
from app.modules.contests.models import ContestScope, QualificationStatus
from app.modules.contests.schemas import (
    AnnouncementCreate,
    AnnouncementDone,
    AnnouncementOut,
    AssignedEntry,
    Ballot,
    ConfirmResults,
    ContestAccess,
    ContestCreate,
    ContestOut,
    ContestPhase,
    ContestUpdate,
    DecisionsOut,
    EntryCreate,
    EntryOut,
    EntryRemoval,
    EntryUpdate,
    JudgeAnswer,
    JudgeInvite,
    JudgeOut,
    QualificationDecision,
    QualificationGrant,
    QualificationOut,
    QualificationRequest,
    QualificationRevocation,
    ResultsOut,
    ScoreInput,
    SheetRow,
)

router = APIRouter(tags=["contests"])

Offset = Annotated[int, Query(ge=0)]


@router.get("/contests")
async def contests(
    session: SessionDep,
    viewer: OptionalUserDep,
    phase: ContestPhase | None = None,
    mine: bool = False,
    judging: bool = False,
    q: Annotated[str, Query(max_length=100)] = "",
    scope: ContestScope | None = None,
    category: Annotated[str | None, Query(max_length=90)] = None,
    community: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    offset: Offset = 0,
) -> Page[ContestOut]:
    items, total = await service.listing(
        session,
        viewer,
        phase=phase,
        mine=mine,
        limit=limit,
        offset=offset,
        q=q,
        scope=scope,
        category=category,
        community=community,
        judging=judging,
    )
    return Page(items=items, total=total)


@router.post("/contests", status_code=status.HTTP_201_CREATED)
async def create_contest(body: ContestCreate, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.create(session, user, body)


@router.get("/contests/{slug}")
async def contest(slug: str, session: SessionDep, viewer: OptionalUserDep) -> ContestOut:
    return await service.get(session, viewer, slug)


@router.patch("/contests/{slug}")
async def update_contest(slug: str, body: ContestUpdate, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.update(session, user, slug, body)


@router.delete("/contests/{slug}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_contest(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.delete(session, user, slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/contests/{slug}/publish")
async def publish_contest(slug: str, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.publish(session, user, slug)


@router.post("/contests/{slug}/cancel")
async def cancel_contest(slug: str, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.cancel(session, user, slug)


@router.get("/contests/{slug}/entries")
async def contest_entries(
    slug: str,
    session: SessionDep,
    viewer: OptionalUserDep,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Offset = 0,
) -> Page[EntryOut]:
    items, total = await service.entries(session, viewer, slug, limit, offset)
    return Page(items=items, total=total)


@router.post("/contests/{slug}/entries", status_code=status.HTTP_201_CREATED)
async def add_entry(slug: str, body: EntryCreate, user: UserDep, session: SessionDep) -> EntryOut:
    return await service.add_entry(session, user, slug, body)


@router.patch("/contests/{slug}/entries/{entry_id}")
async def update_entry(
    slug: str, entry_id: uuid.UUID, body: EntryUpdate, user: UserDep, session: SessionDep
) -> EntryOut:
    return await service.update_entry(session, user, slug, entry_id, body)


@router.delete("/contests/{slug}/entries/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_entry(
    slug: str, entry_id: uuid.UUID, user: UserDep, session: SessionDep, body: EntryRemoval | None = None
) -> Response:
    await service.remove_entry(session, user, slug, entry_id, body.reason if body else "")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/contests/{slug}/ballot")
async def cast_ballot(slug: str, body: Ballot, user: UserDep, session: SessionDep) -> ContestOut:
    return await service.vote(session, user, slug, body)


@router.get("/contests/{slug}/results")
async def contest_results(slug: str, session: SessionDep, viewer: OptionalUserDep) -> ResultsOut:
    return await service.results(session, viewer, slug)


@router.get("/contests/{slug}/announcement")
async def outcome_preview(slug: str, user: UserDep, session: SessionDep) -> AnnouncementOut:
    """What a post about the outcome would show, and where the reader may publish it."""
    return await announcement.preview(session, user, slug)


@router.post("/contests/{slug}/announcement", status_code=status.HTTP_201_CREATED)
async def publish_outcome(
    slug: str, body: AnnouncementCreate, user: UserDep, session: SessionDep
) -> AnnouncementDone:
    return await announcement.publish(session, user, slug, body)


@router.get("/contests/{slug}/decisions")
async def contest_decisions(slug: str, user: UserDep, session: SessionDep) -> DecisionsOut:
    return await service.decisions(session, user, slug)


@router.post("/contests/{slug}/confirm", status_code=status.HTTP_204_NO_CONTENT)
async def confirm_results(slug: str, body: ConfirmResults, user: UserDep, session: SessionDep) -> Response:
    await service.confirm(session, user, slug, body)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/contests/{slug}/awards")
async def contest_awards(slug: str, session: SessionDep, viewer: OptionalUserDep) -> list[AwardOut]:
    return await service.official(session, viewer, slug)


# The jury


@router.get("/contests/{slug}/judges")
async def contest_judges(slug: str, session: SessionDep, viewer: OptionalUserDep) -> list[JudgeOut]:
    return await service.judges(session, viewer, slug)


@router.post("/contests/{slug}/judges", status_code=status.HTTP_204_NO_CONTENT)
async def invite_judge(slug: str, body: JudgeInvite, user: UserDep, session: SessionDep) -> Response:
    await service.invite_judge(session, user, slug, body.user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/contests/{slug}/judges/me", status_code=status.HTTP_204_NO_CONTENT)
async def offer_to_judge(slug: str, user: UserDep, session: SessionDep) -> Response:
    await service.offer_to_judge(session, user, slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/contests/{slug}/judges/me", status_code=status.HTTP_204_NO_CONTENT)
async def answer_invitation(slug: str, body: JudgeAnswer, user: UserDep, session: SessionDep) -> Response:
    await service.answer_invitation(session, user, slug, body.accept)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/contests/{slug}/judges/{judge}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_judge(slug: str, judge: str, user: UserDep, session: SessionDep) -> Response:
    await service.remove_judge(session, user, slug, judge)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/contests/{slug}/judging")
async def judging_queue(slug: str, user: UserDep, session: SessionDep) -> list[AssignedEntry]:
    return await service.judging_queue(session, user, slug)


@router.put("/contests/{slug}/judging/{entry_id}")
async def score_entry(
    slug: str, entry_id: uuid.UUID, body: ScoreInput, user: UserDep, session: SessionDep
) -> AssignedEntry:
    return await service.score_entry(session, user, slug, entry_id, body)


@router.get("/contests/{slug}/scores")
async def score_sheet(slug: str, user: UserDep, session: SessionDep) -> list[SheetRow]:
    return await service.score_sheet(session, user, slug)


# Qualifications


@router.get("/me/contest-access")
async def contest_access(user: UserDep, session: SessionDep) -> ContestAccess:
    return await qualifications.access(session, user)


@router.post("/me/contest-qualifications", status_code=status.HTTP_201_CREATED)
async def request_qualification(
    body: QualificationRequest, user: UserDep, session: SessionDep
) -> QualificationOut:
    return await qualifications.request(session, user, body)


@router.get("/authors/{slug}/contest-qualifications")
async def author_qualifications(slug: str, session: SessionDep) -> list[QualificationOut]:
    return await qualifications.public(session, slug)


@router.get("/admin/contest-qualifications", tags=["administration"])
async def all_qualifications(
    user: UserDep,
    session: SessionDep,
    state: QualificationStatus = QualificationStatus.PENDING,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Offset = 0,
) -> Page[QualificationOut]:
    items, total = await qualifications.listing(session, user, state, limit, offset)
    return Page(items=items, total=total)


@router.post("/admin/contest-qualifications", tags=["administration"], status_code=status.HTTP_201_CREATED)
async def grant_qualification(
    body: QualificationGrant, user: UserDep, session: SessionDep
) -> QualificationOut:
    return await qualifications.grant(session, user, body)


@router.put("/admin/contest-qualifications/{qualification_id}", tags=["administration"])
async def decide_qualification(
    qualification_id: uuid.UUID, body: QualificationDecision, user: UserDep, session: SessionDep
) -> QualificationOut:
    return await qualifications.decide(session, user, qualification_id, body)


@router.delete(
    "/admin/contest-qualifications/{qualification_id}",
    tags=["administration"],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def revoke_qualification(
    qualification_id: uuid.UUID, body: QualificationRevocation, user: UserDep, session: SessionDep
) -> Response:
    await qualifications.revoke(session, user, qualification_id, body.note)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
