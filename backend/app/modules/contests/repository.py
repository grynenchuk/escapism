"""Every query and every new or deleted contest, entry, ballot or decision."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import Text, case, cast, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.communities.models import CommunityMember, MemberStatus
from app.modules.communities.visibility import member_community_ids, public_community_ids
from app.modules.contests.models import (
    WITH_JURY,
    Contest,
    ContestAssignment,
    ContestBallot,
    ContestDecision,
    ContestEntry,
    ContestJudge,
    ContestQualification,
    ContestScope,
    ContestScore,
    ContestStatus,
    EntryStatus,
    JudgeStatus,
    QualificationKind,
    QualificationStatus,
)
from app.modules.follows.models import Follow
from app.modules.publications.models import Category
from app.modules.users.models import User, UserStatus


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class ContestRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    # Contests

    async def by_slug(self, slug: str, *, lock: bool = False) -> Contest | None:
        query = select(Contest).where(Contest.slug == slug).execution_options(populate_existing=True)
        if lock:
            query = query.with_for_update()
        rows = await self.session.scalars(query)
        return rows.first()

    async def by_id(self, contest_id: uuid.UUID, *, lock: bool = False) -> Contest | None:
        query = select(Contest).where(Contest.id == contest_id).execution_options(populate_existing=True)
        if lock:
            query = query.with_for_update()
        rows = await self.session.scalars(query)
        return rows.first()

    async def search(
        self,
        mine: uuid.UUID | None,
        phase: str | None,
        now: datetime,
        limit: int,
        offset: int,
        *,
        viewer: uuid.UUID | None = None,
        q: str = "",
        scope: str | None = None,
        category: str | None = None,
        community: uuid.UUID | None = None,
        judging: bool = False,
    ) -> tuple[list[Contest], int]:
        """Without `mine` or `judging`, the published contests the viewer may know of. With `mine`, the
        ones this person runs or has entered. With `judging`, the ones they are asked to judge."""
        query = select(Contest)
        if judging:
            asked = select(ContestJudge.contest_id).where(
                ContestJudge.user_id == viewer,
                ContestJudge.status.in_([JudgeStatus.INVITED, JudgeStatus.ACCEPTED]),
            )
            query = query.where(Contest.id.in_(asked))
        elif mine is None:
            active = select(User.id).where(User.status == UserStatus.ACTIVE)
            open_to_viewer = or_(
                Contest.scope != ContestScope.COMMUNITY,
                Contest.community_id.in_(public_community_ids()),
            )
            if viewer is not None:
                open_to_viewer = or_(open_to_viewer, Contest.community_id.in_(member_community_ids(viewer)))
            query = query.where(
                Contest.status == ContestStatus.PUBLISHED,
                or_(Contest.curator_id.is_(None), Contest.curator_id.in_(active)),
                open_to_viewer,
            )
        else:
            entered = select(ContestEntry.contest_id).where(ContestEntry.author_id == mine)
            query = query.where(
                or_(
                    Contest.curator_id == mine,
                    Contest.id.in_(entered) & (Contest.status != ContestStatus.DRAFT),
                )
            )
        if q.strip():
            pattern = f"%{_escape_like(q.strip())}%"
            query = query.where(Contest.title.ilike(pattern, escape="\\"))
        if scope:
            query = query.where(Contest.scope == scope)
        if category:
            query = query.where(Contest.category_id == category)
        if community:
            query = query.where(Contest.community_id == community)
        if phase == "upcoming":
            query = query.where(or_(Contest.submissions_open_at.is_(None), Contest.submissions_open_at > now))
        elif phase == "submissions":
            query = query.where(Contest.submissions_open_at <= now, Contest.submissions_close_at > now)
        elif phase == "voting":
            query = query.where(Contest.submissions_close_at <= now, Contest.voting_close_at > now)
        elif phase == "finished":
            query = query.where(Contest.voting_close_at <= now)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        over = func.coalesce(Contest.voting_close_at <= now, False)
        # Running ones by the nearest end; finished ones after them, the latest first.
        nearest = case((over, None), else_=Contest.voting_close_at)
        ordered = query.order_by(
            over, nearest.asc().nulls_last(), Contest.voting_close_at.desc().nulls_last(), Contest.id
        )
        rows = await self.session.scalars(ordered.limit(limit).offset(offset))
        return list(rows), total or 0

    async def entry_counts(self, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(ContestEntry.contest_id, func.count())
            .where(ContestEntry.contest_id.in_(ids), ContestEntry.status == EntryStatus.ACTIVE)
            .group_by(ContestEntry.contest_id)
        )
        return {contest_id: count for contest_id, count in rows}

    async def own_entry_counts(self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(ContestEntry.contest_id, func.count())
            .where(ContestEntry.contest_id.in_(ids), ContestEntry.author_id == user_id)
            .group_by(ContestEntry.contest_id)
        )
        return {contest_id: count for contest_id, count in rows}

    # Entries

    async def has_entries(self, contest_id: uuid.UUID) -> bool:
        query = select(ContestEntry.id).where(ContestEntry.contest_id == contest_id).limit(1)
        return await self.session.scalar(query) is not None

    async def participants(self, contest_id: uuid.UUID) -> set[uuid.UUID]:
        rows = await self.session.scalars(
            select(ContestEntry.author_id).where(ContestEntry.contest_id == contest_id).distinct()
        )
        return set(rows)

    async def entries_of(self, contest_id: uuid.UUID, author_id: uuid.UUID) -> list[ContestEntry]:
        rows = await self.session.scalars(
            select(ContestEntry).where(
                ContestEntry.contest_id == contest_id, ContestEntry.author_id == author_id
            )
        )
        return list(rows)

    async def entry(self, contest_id: uuid.UUID, entry_id: uuid.UUID) -> ContestEntry | None:
        rows = await self.session.scalars(
            select(ContestEntry)
            .where(ContestEntry.id == entry_id, ContestEntry.contest_id == contest_id)
            .execution_options(populate_existing=True)
        )
        return rows.first()

    async def active_entries(self, contest_id: uuid.UUID) -> list[ContestEntry]:
        rows = await self.session.scalars(
            select(ContestEntry)
            .where(ContestEntry.contest_id == contest_id, ContestEntry.status == EntryStatus.ACTIVE)
            .order_by(ContestEntry.created_at, ContestEntry.id)
        )
        return list(rows)

    async def entries_page(
        self,
        contest_id: uuid.UUID,
        *,
        everything: bool,
        own_only: bool,
        viewer: uuid.UUID | None,
        shuffle: str | None,
        limit: int,
        offset: int,
    ) -> tuple[list[ContestEntry], int]:
        """Unless `everything`, removed entries are shown only to their author. With `own_only`, nobody
        else's are given. With `shuffle`, the order is random but the same for the same seed."""
        query = select(ContestEntry).where(ContestEntry.contest_id == contest_id)
        if own_only:
            query = query.where(ContestEntry.author_id == viewer)
        elif not everything:
            shown = ContestEntry.status == EntryStatus.ACTIVE
            query = query.where(shown if viewer is None else or_(shown, ContestEntry.author_id == viewer))
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        if shuffle is None:
            ordered = query.order_by(ContestEntry.created_at, ContestEntry.id)
        else:
            ordered = query.order_by(func.md5(cast(ContestEntry.id, Text) + shuffle))
        rows = await self.session.scalars(ordered.limit(limit).offset(offset))
        return list(rows), total or 0

    # Ballots and results

    async def ballot(self, contest_id: uuid.UUID, user_id: uuid.UUID) -> ContestBallot | None:
        return (await self.ballots_of(user_id, [contest_id])).get(contest_id)

    async def ballots_of(
        self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]
    ) -> dict[uuid.UUID, ContestBallot]:
        if not ids:
            return {}
        rows = await self.session.scalars(
            select(ContestBallot).where(ContestBallot.user_id == user_id, ContestBallot.contest_id.in_(ids))
        )
        return {row.contest_id: row for row in rows}

    async def ballots(self, contest_id: uuid.UUID) -> list[ContestBallot]:
        rows = await self.session.scalars(select(ContestBallot).where(ContestBallot.contest_id == contest_id))
        return list(rows)

    async def add_ballot_once(
        self, contest_id: uuid.UUID, user_id: uuid.UUID, choices: Sequence[uuid.UUID | None]
    ) -> bool:
        """False if this person has already voted."""
        first, second, third = choices
        statement = (
            insert(ContestBallot)
            .values(
                contest_id=contest_id,
                user_id=user_id,
                first_entry_id=first,
                second_entry_id=second,
                third_entry_id=third,
            )
            .on_conflict_do_nothing(index_elements=["contest_id", "user_id"])
            .returning(ContestBallot.user_id)
        )
        return (await self.session.execute(statement)).first() is not None

    async def participation_count(self, user_id: uuid.UUID, now: datetime) -> int:
        """Contests whose submissions closed with an active entry of this person still in."""
        found = await self.session.scalar(
            select(func.count(func.distinct(Contest.id)))
            .select_from(ContestEntry)
            .join(Contest, Contest.id == ContestEntry.contest_id)
            .where(
                ContestEntry.author_id == user_id,
                ContestEntry.status == EntryStatus.ACTIVE,
                Contest.status == ContestStatus.PUBLISHED,
                Contest.submissions_close_at <= now,
            )
        )
        return found or 0

    async def judging_counts(self, user_id: uuid.UUID) -> tuple[int, int]:
        """Ballots cast, and entries scored; marking one again, or stepping back from it, adds nothing."""
        ballots = await self.session.scalar(
            select(func.count()).select_from(ContestBallot).where(ContestBallot.user_id == user_id)
        )
        scored = await self.session.scalar(
            select(func.count(func.distinct(ContestScore.entry_id))).where(
                ContestScore.judge_id == user_id, ContestScore.recused.is_(False)
            )
        )
        return ballots or 0, scored or 0

    async def decisions(self, contest_id: uuid.UUID) -> list[ContestDecision]:
        rows = await self.session.scalars(
            select(ContestDecision)
            .where(ContestDecision.contest_id == contest_id)
            .order_by(ContestDecision.revision.desc())
        )
        return list(rows)

    async def add_decision(self, row: ContestDecision) -> None:
        self.session.add(row)
        await self.session.flush()

    async def add(
        self,
        row: Contest | ContestEntry | ContestJudge | ContestAssignment | ContestScore | ContestQualification,
    ) -> None:
        self.session.add(row)
        await self.session.flush()

    async def remove(self, row: Contest | ContestEntry) -> None:
        await self.session.delete(row)
        await self.session.flush()

    async def running_followers_contests(self, curator_id: uuid.UUID, now: datetime) -> int:
        found = await self.session.scalar(
            select(func.count())
            .select_from(Contest)
            .where(
                Contest.curator_id == curator_id,
                Contest.scope == ContestScope.FOLLOWERS,
                Contest.status == ContestStatus.PUBLISHED,
                Contest.voting_close_at > now,
            )
        )
        return found or 0

    async def curated_by(self, curator_id: uuid.UUID, *, lock: bool = False) -> list[Contest]:
        query = select(Contest).where(Contest.curator_id == curator_id).order_by(Contest.id)
        return list(await self.session.scalars(query.with_for_update() if lock else query))

    async def of_community(self, community_id: uuid.UUID) -> list[Contest]:
        """Locked, in one order every time."""
        query = select(Contest).where(Contest.community_id == community_id).order_by(Contest.id)
        return list(await self.session.scalars(query.with_for_update()))

    async def participant_counts(self, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(ContestEntry.contest_id, func.count(ContestEntry.author_id.distinct()))
            .where(ContestEntry.contest_id.in_(ids))
            .group_by(ContestEntry.contest_id)
        )
        return {contest_id: count for contest_id, count in rows}

    async def is_category(self, category_id: str) -> bool:
        return await self.session.get(Category, category_id) is not None

    # Audiences

    async def member_ids(self, community_id: uuid.UUID) -> set[uuid.UUID]:
        rows = await self.session.scalars(
            select(CommunityMember.user_id).where(
                CommunityMember.community_id == community_id, CommunityMember.status == MemberStatus.ACTIVE
            )
        )
        return set(rows)

    async def follower_ids(self, author_id: uuid.UUID) -> set[uuid.UUID]:
        rows = await self.session.scalars(
            select(Follow.follower_id)
            .join(User, User.id == Follow.follower_id)
            .where(Follow.author_id == author_id, User.status == UserStatus.ACTIVE)
        )
        return set(rows)

    async def active_user_ids(self) -> set[uuid.UUID]:
        rows = await self.session.scalars(select(User.id).where(User.status == UserStatus.ACTIVE))
        return set(rows)

    # Judges and their scores

    async def judges(self, contest_id: uuid.UUID) -> list[ContestJudge]:
        rows = await self.session.scalars(
            select(ContestJudge)
            .where(ContestJudge.contest_id == contest_id)
            .order_by(ContestJudge.created_at, ContestJudge.user_id)
        )
        return list(rows)

    async def judge(self, contest_id: uuid.UUID, user_id: uuid.UUID) -> ContestJudge | None:
        return await self.session.get(ContestJudge, (contest_id, user_id))

    async def judge_statuses(self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, str]:
        if not ids:
            return {}
        rows = await self.session.execute(
            select(ContestJudge.contest_id, ContestJudge.status).where(
                ContestJudge.user_id == user_id, ContestJudge.contest_id.in_(ids)
            )
        )
        return {contest_id: status for contest_id, status in rows}

    async def assignments(self, contest_id: uuid.UUID) -> set[tuple[uuid.UUID, uuid.UUID]]:
        """(entry, judge) pairs."""
        rows = await self.session.execute(
            select(ContestAssignment.entry_id, ContestAssignment.judge_id).where(
                ContestAssignment.contest_id == contest_id
            )
        )
        return {(entry_id, judge_id) for entry_id, judge_id in rows}

    async def unassign(self, contest_id: uuid.UUID, judge_id: uuid.UUID) -> None:
        await self.session.execute(
            delete(ContestAssignment).where(
                ContestAssignment.contest_id == contest_id, ContestAssignment.judge_id == judge_id
            )
        )

    async def scores(self, contest_id: uuid.UUID) -> list[ContestScore]:
        """Every saving, oldest first."""
        rows = await self.session.scalars(
            select(ContestScore).where(ContestScore.contest_id == contest_id).order_by(ContestScore.revision)
        )
        return list(rows)

    async def jury_contests(self, ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
        rows = await self.session.scalars(
            select(Contest.id).where(Contest.id.in_(ids), Contest.judging.in_(WITH_JURY))
        )
        return set(rows)

    # Qualifications

    async def qualification(self, qualification_id: uuid.UUID) -> ContestQualification | None:
        query = select(ContestQualification).where(ContestQualification.id == qualification_id)
        rows = await self.session.scalars(query.with_for_update())
        return rows.first()

    async def qualifications_of(self, user_id: uuid.UUID) -> list[ContestQualification]:
        rows = await self.session.scalars(
            select(ContestQualification)
            .where(ContestQualification.user_id == user_id)
            .order_by(ContestQualification.created_at.desc())
        )
        return list(rows)

    async def qualifications(
        self, status: QualificationStatus, limit: int, offset: int
    ) -> tuple[list[ContestQualification], int]:
        query = select(ContestQualification).where(ContestQualification.status == status)
        total = await self.session.scalar(select(func.count()).select_from(query.subquery()))
        rows = await self.session.scalars(
            query.order_by(ContestQualification.created_at, ContestQualification.id)
            .limit(limit)
            .offset(offset)
        )
        return list(rows), total or 0

    async def pending_qualifications(self, except_user: uuid.UUID) -> int:
        query = select(func.count()).where(
            ContestQualification.status == QualificationStatus.PENDING,
            ContestQualification.user_id != except_user,
        )
        return await self.session.scalar(query) or 0

    async def organizer_level(self, user_id: uuid.UUID) -> str | None:
        return await self.session.scalar(
            select(ContestQualification.level).where(
                ContestQualification.user_id == user_id,
                ContestQualification.kind == QualificationKind.ORGANIZER,
                ContestQualification.status == QualificationStatus.ACTIVE,
            )
        )

    async def may_judge(self, user_id: uuid.UUID, category_id: str | None) -> bool:
        """An active judge's qualification: for this category, or for any when the contest has none."""
        query = select(ContestQualification.id).where(
            ContestQualification.user_id == user_id,
            ContestQualification.kind == QualificationKind.JUDGE,
            ContestQualification.status == QualificationStatus.ACTIVE,
        )
        if category_id is not None:
            query = query.where(
                or_(
                    ContestQualification.category_id == category_id,
                    ContestQualification.category_id.is_(None),
                )
            )
        return await self.session.scalar(query.limit(1)) is not None
