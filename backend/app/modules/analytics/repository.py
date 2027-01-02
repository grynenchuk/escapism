"""Every aggregate the administration reads. Sums are made by the database; nothing is counted in Python
over whole tables. Reads other modules' tables, never writes them.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import (
    Date,
    Integer,
    Numeric,
    Select,
    and_,
    cast,
    distinct,
    func,
    literal_column,
    or_,
    select,
    tuple_,
    union_all,
)
from sqlalchemy.engine import Row
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.elements import ColumnElement

from app.modules.achievements.models import UserAchievement
from app.modules.analytics.models import ActivityDay, PageVisit, WorkView
from app.modules.analytics.period import Period
from app.modules.awards.models import Award, AwardStatus
from app.modules.certificates.models import Certificate
from app.modules.communities.models import (
    CommunityMember,
    CommunityMessage,
    CommunityMessageReaction,
    MemberStatus,
)
from app.modules.contests.models import Contest, ContestBallot, ContestEntry, ContestStatus, EntryStatus
from app.modules.duels.models import Duel, DuelVote
from app.modules.events.models import EventFavourite, EventParticipant
from app.modules.follows.models import Follow
from app.modules.publications.models import Category, Work, WorkLike, WorkSave, WorkStatus
from app.modules.shop.models import InventoryItem, ItemSource
from app.modules.social.models import Message, MessageReaction, Post, PostLike, PostStatus
from app.modules.stories.models import Story, StoryComment, StoryLike, StoryView
from app.modules.titles.models import UserTitle
from app.modules.users.models import Profile, Role, User, UserRole
from app.modules.wallet.models import TransactionKind, Wallet, WalletTransaction

KYIV_SQL: ColumnElement[str] = literal_column("'Europe/Kyiv'")
SHOWN_POSTS = (PostStatus.PUBLISHED, PostStatus.SCHEDULED)
# What "published" means in statistics: out, and not taken down.
LIVE_WORK = and_(Work.status == WorkStatus.PUBLISHED, Work.hidden_at.is_(None))
# A view that is a reading: the work was opened, not only seen on its card. Readers are counted by these.
OPENED = WorkView.opened.is_(True)
# An author who likes their own work leaves a view, which is not audience.
_own = aliased(Work)
BY_OTHERS = ~(
    select(_own.id)
    .where(_own.id == WorkView.work_id, _own.author_id == WorkView.user_id)
    .correlate(WorkView)
    .exists()
)
# One person on one day, however many sections they opened.
VISIT = func.count(distinct(tuple_(PageVisit.day, PageVisit.visitor)))
# A text counts as read through from this depth, if it was on screen long enough to be read at all.
FINISHED_DEPTH, FINISHED_SECONDS = 90, 10


def shown_post() -> ColumnElement[bool]:
    return and_(Post.status.in_(SHOWN_POSTS), Post.published_at <= func.now())


@dataclass(frozen=True)
class Measure:
    """One thing that happens over time: when, what is counted, and which rows count."""

    at: Any
    counted: Any
    where: tuple[ColumnElement[bool], ...] = ()
    # `at` is already a day, not a moment.
    by_day: bool = False


def measures() -> dict[str, Measure]:
    first = first_publications()
    return {
        "registrations": Measure(User.created_at, func.count()),
        "active_users": Measure(ActivityDay.day, func.count(distinct(ActivityDay.user_id)), by_day=True),
        "new_authors": Measure(first.c.first_at, func.count()),
        "publications": Measure(Work.published_at, func.count(), (LIVE_WORK,)),
        "views": Measure(WorkView.day, func.count(), (BY_OTHERS,), by_day=True),
        "readers": Measure(WorkView.day, func.count(distinct(WorkView.visitor)), (OPENED,), by_day=True),
        "discussions": Measure(Post.published_at, func.count(), (shown_post(), Post.parent_id.is_(None))),
        "comments": Measure(Post.published_at, func.count(), (shown_post(), Post.parent_id.is_not(None))),
        "reactions": Measure(PostLike.created_at, func.count()),
        "follows": Measure(Follow.created_at, func.count()),
        "work_likes": Measure(WorkLike.created_at, func.count()),
        "work_saves": Measure(WorkSave.created_at, func.count()),
        "visits": Measure(PageVisit.day, VISIT, by_day=True),
    }


def first_publications() -> Any:
    """When each author first put out a work that is still out."""
    return (
        select(Work.author_id.label("author_id"), func.min(Work.published_at).label("first_at"))
        .where(LIVE_WORK)
        .group_by(Work.author_id)
        .subquery()
    )


def within(column: Any, period: Period, by_day: bool = False) -> ColumnElement[bool]:
    if by_day:
        return and_(column >= period.start, column <= period.end)
    return and_(column >= period.starts_at, column < period.ends_before)


def _ratio(actions: Any, readers: Any, min_readers: int) -> Any:
    """Actions per hundred readers; unknown while there are too few readers to say anything."""
    enough = func.nullif(cast(readers >= min_readers, Integer), 0)
    return func.round(cast(actions, Numeric) * 100 / func.nullif(readers, 0), 1) * enough


class AnalyticsRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def _scalar(self, query: Select[Any]) -> int:
        return int(await self.session.scalar(query) or 0)

    async def _rows(self, query: Select[Any]) -> Sequence[Row[Any]]:
        return (await self.session.execute(query)).all()

    async def total(self, measure: Measure, period: Period) -> int:
        return await self._scalar(
            select(measure.counted).where(within(measure.at, period, measure.by_day), *measure.where)
        )

    async def series(self, measure: Measure, period: Period) -> dict[date, int]:
        moment = measure.at if measure.by_day else func.timezone(KYIV_SQL, measure.at)
        step = cast(func.date_trunc(literal_column(f"'{period.bucket}'"), moment), Date).label("step")
        rows = await self._rows(
            select(step, measure.counted)
            .where(within(measure.at, period, measure.by_day), *measure.where)
            .group_by(literal_column("step"))
        )
        return {day: int(value) for day, value in rows}

    async def tracked_since(self) -> tuple[date | None, date | None, date | None]:
        """The first days with activity, with views and with page visits recorded."""
        activity = await self.session.scalar(select(func.min(ActivityDay.day)))
        views = await self.session.scalar(select(func.min(WorkView.day)))
        visits = await self.session.scalar(select(func.min(PageVisit.day)))
        return activity, views, visits

    # Totals as of now

    async def totals(self) -> dict[str, int]:
        queries = {
            "users": select(func.count()).select_from(User),
            "authors": select(func.count(distinct(Work.author_id))).where(LIVE_WORK),
            "works_published": select(func.count()).select_from(Work).where(LIVE_WORK),
            "works_draft": select(func.count())
            .select_from(Work)
            .where(Work.status == WorkStatus.DRAFT, Work.hidden_at.is_(None)),
            "works_hidden": select(func.count()).select_from(Work).where(Work.hidden_at.is_not(None)),
            "posts_hidden": select(func.count()).select_from(Post).where(Post.status == PostStatus.HIDDEN),
            "publishing_restricted": select(func.count())
            .select_from(Profile)
            .where(Profile.publishing_restricted.is_(True)),
            "active_contests": select(func.count())
            .select_from(Contest)
            .where(Contest.status == ContestStatus.PUBLISHED, Contest.voting_close_at > func.now()),
        }
        return {name: await self._scalar(query) for name, query in queries.items()}

    # Distributions

    async def formats(self) -> list[tuple[str, int]]:
        rows = await self._rows(
            select(Work.format, func.count()).where(LIVE_WORK).group_by(Work.format).order_by(Work.format)
        )
        return [(str(name), int(count)) for name, count in rows]

    async def genres(self, views_in: Period | None = None) -> list[tuple[str, int]]:
        """Published works, or their views in a period, by top rubric."""
        child = Category.__table__.alias("child")
        top = Category.__table__.alias("top")
        rubric = func.coalesce(top.c.label, literal_column("'Без рубрики'")).label("rubric")
        query = (
            select(rubric, func.count().label("amount"))
            .select_from(Work)
            .outerjoin(child, child.c.id == Work.category_id)
            .outerjoin(top, top.c.id == func.coalesce(child.c.parent_id, child.c.id))
            .where(LIVE_WORK)
            .group_by(literal_column("rubric"))
            .order_by(literal_column("amount").desc(), literal_column("rubric"))
        )
        if views_in:
            query = query.join(WorkView, WorkView.work_id == Work.id).where(
                within(WorkView.day, views_in, by_day=True), BY_OTHERS
            )
        return [(str(name), int(count)) for name, count in await self._rows(query)]

    async def weekdays(self, period: Period) -> list[int]:
        """Person-days of activity on Mondays, Tuesdays, … of the period."""
        day = func.extract("isodow", ActivityDay.day).label("weekday")
        rows = await self._rows(
            select(day, func.count())
            .where(within(ActivityDay.day, period, by_day=True))
            .group_by(literal_column("weekday"))
        )
        found = {int(number): int(count) for number, count in rows}
        return [found.get(number, 0) for number in range(1, 8)]

    # Audience

    async def active_between(self, start: date, end: date) -> int:
        return await self._scalar(
            select(func.count(distinct(ActivityDay.user_id))).where(
                ActivityDay.day >= start, ActivityDay.day <= end
            )
        )

    async def returning_users(self, period: Period) -> int:
        """Active in the period, registered before it."""
        return await self._scalar(
            select(func.count(distinct(ActivityDay.user_id)))
            .join(User, User.id == ActivityDay.user_id)
            .where(within(ActivityDay.day, period, by_day=True), User.created_at < period.starts_at)
        )

    async def retention(self, period: Period, days: int, since: date, today: date) -> tuple[int, int]:
        """Of those who registered in the period and have had `days` full days since: how many, and how many
        of them came back on one of those days (the day of registration does not count)."""
        born = cast(func.timezone(KYIV_SQL, User.created_at), Date)
        cohort = and_(within(User.created_at, period), born >= since, born < today - timedelta(days=days))
        came_back = (
            select(ActivityDay.user_id)
            .where(
                ActivityDay.user_id == User.id,
                ActivityDay.day > born,
                ActivityDay.day <= born + days,
            )
            .exists()
        )
        row = (
            await self.session.execute(
                select(func.count(), func.count().filter(came_back)).select_from(User).where(cohort)
            )
        ).one()
        return int(row[0]), int(row[1])

    # Readers

    async def reader_summary(self, period: Period) -> dict[str, int]:
        member = (
            select(
                WorkView.user_id.label("user_id"),
                func.count(distinct(WorkView.day)).label("days"),
                func.count(distinct(WorkView.work_id)).label("works"),
            )
            .where(within(WorkView.day, period, by_day=True), WorkView.user_id.is_not(None), OPENED)
            .group_by(WorkView.user_id)
            .subquery()
        )
        row = (
            await self.session.execute(
                select(
                    func.count(),
                    func.count().filter(member.c.days > 1),
                    func.count().filter(member.c.works == 1),
                    func.count().filter(member.c.works.between(2, 4)),
                    func.count().filter(member.c.works >= 5),
                ).select_from(member)
            )
        ).one()
        names = ("members", "returning", "one_work", "few_works", "many_works")
        found = {name: int(value) for name, value in zip(names, row, strict=True)}
        first = (
            select(func.min(WorkView.day).label("first"))
            .where(WorkView.user_id.is_not(None), OPENED)
            .group_by(WorkView.user_id)
            .subquery()
        )
        found["new_members"] = await self._scalar(
            select(func.count()).select_from(first).where(within(first.c.first, period, by_day=True))
        )
        # Of all views, cards seen included: together they are the number of views.
        for name, whose in (
            ("member_views", WorkView.user_id.is_not(None)),
            ("guest_views", WorkView.user_id.is_(None)),
        ):
            found[name] = await self._scalar(
                select(func.count())
                .select_from(WorkView)
                .where(within(WorkView.day, period, by_day=True), whose, BY_OTHERS)
            )
        return found

    # Engagement

    async def participation(self, period: Period) -> dict[str, int]:
        """People, each counted once per kind of action."""
        viewed = and_(within(WorkView.day, period, by_day=True), WorkView.user_id.is_not(None), OPENED)
        commenters = select(Post.user_id).where(shown_post(), within(Post.published_at, period))
        reactors = select(PostLike.user_id).where(within(PostLike.created_at, period))
        interacted = union_all(commenters, reactors).subquery()
        authors = select(Work.author_id).where(LIVE_WORK)
        people = func.count(distinct(WorkView.user_id))
        queries = {
            "readers": select(people).where(viewed),
            "readers_interacted": select(people).where(
                viewed, WorkView.user_id.in_(select(interacted.c.user_id))
            ),
            "readers_authors": select(people).where(viewed, WorkView.user_id.in_(authors)),
            "commenters": select(func.count(distinct(Post.user_id))).where(
                shown_post(), within(Post.published_at, period)
            ),
            "reactors": select(func.count(distinct(PostLike.user_id))).where(
                within(PostLike.created_at, period)
            ),
            "publishers": select(func.count(distinct(Work.author_id))).where(
                LIVE_WORK, within(Work.published_at, period)
            ),
        }
        return {name: await self._scalar(query) for name, query in queries.items()}

    async def features(self, period: Period) -> dict[str, tuple[int, int]]:
        """For each part of the platform: how many actions in the period, by how many people."""
        parts: dict[str, tuple[Any, Any, tuple[ColumnElement[bool], ...]]] = {
            "works": (Work.published_at, Work.author_id, (LIVE_WORK,)),
            "posts": (Post.published_at, Post.user_id, (shown_post(), Post.parent_id.is_(None))),
            "replies": (Post.published_at, Post.user_id, (shown_post(), Post.parent_id.is_not(None))),
            "reactions": (PostLike.created_at, PostLike.user_id, ()),
            "follows": (Follow.created_at, Follow.follower_id, ()),
            "stories": (Story.created_at, Story.user_id, ()),
            "story_comments": (StoryComment.created_at, StoryComment.user_id, ()),
            "community_chat": (CommunityMessage.created_at, CommunityMessage.sender_id, ()),
            # Numbers only: what private messages say is nobody's statistic.
            "private_messages": (Message.created_at, Message.sender_id, ()),
            "contest_entries": (ContestEntry.created_at, ContestEntry.author_id, ()),
            "contest_votes": (ContestBallot.created_at, ContestBallot.user_id, ()),
            "event_signups": (EventParticipant.joined_at, EventParticipant.user_id, ()),
            "event_favourites": (EventFavourite.created_at, EventFavourite.user_id, ()),
            "work_likes": (WorkLike.created_at, WorkLike.user_id, ()),
            "work_saves": (WorkSave.created_at, WorkSave.user_id, ()),
            "duels": (Duel.created_at, Duel.challenger_id, ()),
            "duel_votes": (DuelVote.created_at, DuelVote.voter_id, ()),
            "community_joins": (
                CommunityMember.joined_at,
                CommunityMember.user_id,
                (CommunityMember.status == MemberStatus.ACTIVE,),
            ),
            "shop_purchases": (
                InventoryItem.acquired_at,
                InventoryItem.user_id,
                (InventoryItem.source == ItemSource.PURCHASE,),
            ),
            "achievements": (
                UserAchievement.earned_at,
                UserAchievement.user_id,
                (UserAchievement.revoked_at.is_(None),),
            ),
            "titles": (UserTitle.granted_at, UserTitle.user_id, (UserTitle.revoked_at.is_(None),)),
            "certificates": (Certificate.issued_at, Certificate.user_id, ()),
            # These rows carry no time of their own: they are dated by the story or message.
            "story_views": (Story.created_at, StoryView.user_id, (StoryView.story_id == Story.id,)),
            "story_likes": (Story.created_at, StoryLike.user_id, (StoryLike.story_id == Story.id,)),
            "chat_reactions": (
                CommunityMessage.created_at,
                CommunityMessageReaction.user_id,
                (CommunityMessageReaction.message_id == CommunityMessage.id,),
            ),
            "message_reactions": (
                Message.created_at,
                MessageReaction.user_id,
                (MessageReaction.message_id == Message.id,),
            ),
        }
        found = {}
        for name, (at, who, where) in parts.items():
            row = (
                await self.session.execute(
                    select(func.count(), func.count(distinct(who))).where(within(at, period), *where)
                )
            ).one()
            found[name] = (int(row[0]), int(row[1]))
        return found

    async def economy(self, period: Period) -> dict[str, int]:
        moved = func.coalesce(func.sum(func.abs(WalletTransaction.amount)), 0)
        kinds = {
            "rewarded": TransactionKind.REWARD,
            "spent": TransactionKind.PURCHASE,
            "granted": TransactionKind.ADMIN_GRANT,
            "deducted": TransactionKind.ADMIN_DEDUCT,
        }
        found = {
            name: await self._scalar(
                select(moved).where(
                    WalletTransaction.kind == kind, within(WalletTransaction.created_at, period)
                )
            )
            for name, kind in kinds.items()
        }
        found["balance"] = await self._scalar(select(func.coalesce(func.sum(Wallet.balance), 0)))
        return found

    # Traffic

    async def visit_counts(self, period: Period) -> dict[str, int]:
        during = within(PageVisit.day, period, by_day=True)
        queries = {
            "page_views": select(func.count()).select_from(PageVisit).where(during),
            "guest_visits": select(VISIT).where(during, PageVisit.user_id.is_(None)),
            "member_visits": select(VISIT).where(during, PageVisit.user_id.is_not(None)),
        }
        return {name: await self._scalar(query) for name, query in queries.items()}

    async def visits_by(self, column: Any, period: Period, limit: int = 30) -> list[tuple[str, int]]:
        rows = await self._rows(
            select(column, VISIT.label("amount"))
            .where(within(PageVisit.day, period, by_day=True))
            .group_by(column)
            .order_by(literal_column("amount").desc(), column)
            .limit(limit)
        )
        return [(str(name), int(count)) for name, count in rows]

    async def visit_hours(self, period: Period) -> list[int]:
        found = dict(await self.visits_by(PageVisit.hour, period))
        return [found.get(str(hour), 0) for hour in range(24)]

    async def funnel(self, period: Period) -> dict[str, int]:
        guests = and_(within(PageVisit.day, period, by_day=True), PageVisit.user_id.is_(None))
        born = within(User.created_at, period)
        read = select(WorkView.user_id).where(WorkView.user_id == User.id, OPENED).exists()
        acted = or_(
            *(
                select(who).where(who == User.id).exists()
                for who in (
                    Post.user_id,
                    PostLike.user_id,
                    WorkLike.user_id,
                    WorkSave.user_id,
                    Follow.follower_id,
                )
            )
        )
        row = (
            await self.session.execute(
                select(func.count(), func.count().filter(read), func.count().filter(read, acted))
                .select_from(User)
                .where(born)
            )
        ).one()
        return {
            "guest_visits": await self._scalar(select(VISIT).where(guests)),
            "sign_up_visits": await self._scalar(
                select(VISIT).where(guests, PageVisit.section == "register")
            ),
            "registered": int(row[0]),
            "registered_read": int(row[1]),
            "registered_acted": int(row[2]),
        }

    async def read_through(self, period: Period) -> dict[str, int | None]:
        measured = WorkView.seconds > 0
        finished = and_(WorkView.depth >= FINISHED_DEPTH, WorkView.seconds >= FINISHED_SECONDS)
        row = (
            await self.session.execute(
                select(
                    func.count().filter(measured),
                    func.count().filter(finished),
                    func.avg(WorkView.seconds).filter(measured),
                )
                .select_from(WorkView)
                .where(within(WorkView.day, period, by_day=True))
            )
        ).one()
        return {
            "measured": int(row[0]),
            "finished": int(row[1]),
            "average_seconds": None if row[2] is None else round(float(row[2])),
        }

    # Works

    def work_numbers(self, period: Period) -> Select[Any]:
        """Every published work with what happened to it in the period. What the author did to their own
        work is not audience."""
        views = (
            select(
                WorkView.work_id.label("work_id"),
                func.count().label("views"),
                func.count(distinct(WorkView.visitor)).filter(OPENED).label("readers"),
            )
            .where(within(WorkView.day, period, by_day=True), BY_OTHERS)
            .group_by(WorkView.work_id)
            .subquery()
        )
        comments = (
            select(Post.work_id.label("work_id"), func.count().label("comments"))
            .join(Work, Work.id == Post.work_id)
            .where(shown_post(), within(Post.published_at, period), Post.user_id != Work.author_id)
            .group_by(Post.work_id)
            .subquery()
        )
        reactions = (
            select(Post.work_id.label("work_id"), func.count().label("reactions"))
            .select_from(PostLike)
            .join(Post, Post.id == PostLike.post_id)
            .join(Work, Work.id == Post.work_id)
            .where(shown_post(), within(PostLike.created_at, period), PostLike.user_id != Work.author_id)
            .group_by(Post.work_id)
            .subquery()
        )
        shares = (
            select(Story.work_id.label("work_id"), func.count().label("shares"))
            .join(Work, Work.id == Story.work_id)
            .where(within(Story.created_at, period), Story.user_id != Work.author_id)
            .group_by(Story.work_id)
            .subquery()
        )
        marks = {}
        for name, model in (("likes", WorkLike), ("saves", WorkSave)):
            marks[name] = (
                select(model.work_id.label("work_id"), func.count().label(name))
                .join(Work, Work.id == model.work_id)
                .where(within(model.created_at, period), model.user_id != Work.author_id)
                .group_by(model.work_id)
                .subquery()
            )
        likes, saves = marks["likes"], marks["saves"]
        return (
            select(
                Work.id.label("work_id"),
                func.coalesce(views.c.views, 0).label("views"),
                func.coalesce(views.c.readers, 0).label("readers"),
                func.coalesce(comments.c.comments, 0).label("comments"),
                func.coalesce(reactions.c.reactions, 0).label("reactions"),
                func.coalesce(shares.c.shares, 0).label("shares"),
                func.coalesce(likes.c.likes, 0).label("likes"),
                func.coalesce(saves.c.saves, 0).label("saves"),
            )
            .outerjoin(views, views.c.work_id == Work.id)
            .outerjoin(comments, comments.c.work_id == Work.id)
            .outerjoin(reactions, reactions.c.work_id == Work.id)
            .outerjoin(shares, shares.c.work_id == Work.id)
            .outerjoin(likes, likes.c.work_id == Work.id)
            .outerjoin(saves, saves.c.work_id == Work.id)
            .where(LIVE_WORK)
        )

    async def works(
        self,
        period: Period,
        sort: str,
        category_id: str | None,
        format: str | None,
        min_readers: int,
        limit: int,
        offset: int,
    ) -> tuple[Sequence[Row[Any]], int]:
        numbers = self.work_numbers(period).subquery()
        engagement = _ratio(
            numbers.c.comments + numbers.c.reactions + numbers.c.shares, numbers.c.readers, min_readers
        ).label("engagement")
        query = (
            select(
                Work.id,
                Work.slug,
                Work.title,
                Work.format,
                Work.published_at,
                Profile.alias.label("author"),
                Profile.user_id.label("author_id"),
                Category.label.label("category"),
                numbers.c.views,
                numbers.c.readers,
                numbers.c.comments,
                numbers.c.reactions,
                numbers.c.shares,
                numbers.c.likes,
                numbers.c.saves,
                engagement,
            )
            .join(numbers, numbers.c.work_id == Work.id)
            .join(Profile, Profile.user_id == Work.author_id)
            .outerjoin(Category, Category.id == Work.category_id)
        )
        if category_id:
            children = select(Category.id).where(Category.parent_id == category_id)
            query = query.where(or_(Work.category_id == category_id, Work.category_id.in_(children)))
        if format:
            query = query.where(Work.format == format)
        total = await self._scalar(select(func.count()).select_from(query.subquery()))
        by = {
            "views": numbers.c.views.desc(),
            "readers": numbers.c.readers.desc(),
            "comments": numbers.c.comments.desc(),
            "reactions": numbers.c.reactions.desc(),
            "engagement": engagement.desc().nulls_last(),
            "newest": Work.published_at.desc(),
        }[sort]
        rows = await self._rows(
            query.order_by(by, Work.published_at.desc(), Work.id).limit(limit).offset(offset)
        )
        return rows, total

    async def views_of_work(self, work_id: uuid.UUID, period: Period) -> dict[date, int]:
        measure = Measure(WorkView.day, func.count(), (WorkView.work_id == work_id, BY_OTHERS), by_day=True)
        return await self.series(measure, period)

    # Authors

    async def author_summary(self, period: Period, quiet_since: datetime) -> dict[str, int]:
        per_author = (
            select(
                Work.author_id.label("author_id"),
                func.count().label("works"),
                func.min(Work.published_at).label("first_at"),
                func.max(Work.published_at).label("last_at"),
                func.count().filter(within(Work.published_at, period)).label("in_period"),
            )
            .where(LIVE_WORK)
            .group_by(Work.author_id)
            .subquery()
        )
        row = (
            await self.session.execute(
                select(
                    func.count(),
                    func.count().filter(within(per_author.c.first_at, period)),
                    func.count().filter(per_author.c.in_period > 0),
                    func.count().filter(per_author.c.last_at < quiet_since),
                    func.coalesce(func.sum(per_author.c.works), 0),
                ).select_from(per_author)
            )
        ).one()
        names = ("authors", "new_authors", "active_authors", "quiet_authors", "works")
        found = {name: int(value) for name, value in zip(names, row, strict=True)}
        found["without_works"] = await self._scalar(
            select(func.count())
            .select_from(UserRole)
            .where(
                UserRole.role == Role.AUTHOR,
                UserRole.user_id.not_in(select(Work.author_id).where(LIVE_WORK)),
            )
        )
        found["views"] = await self._scalar(
            select(func.count())
            .select_from(WorkView)
            .join(Work, Work.id == WorkView.work_id)
            .where(within(WorkView.day, period, by_day=True), LIVE_WORK, BY_OTHERS)
        )
        return found

    async def authors(
        self, period: Period, sort: str, q: str, min_readers: int, limit: int, offset: int
    ) -> tuple[Sequence[Row[Any]], int]:
        numbers = self.work_numbers(period).subquery()
        works = (
            select(
                Work.author_id.label("author_id"),
                func.count().label("works"),
                func.count().filter(within(Work.published_at, period)).label("new_works"),
                func.max(Work.published_at).label("last_published_at"),
                func.coalesce(func.sum(numbers.c.views), 0).label("views"),
                func.coalesce(func.sum(numbers.c.comments), 0).label("comments"),
                func.coalesce(func.sum(numbers.c.reactions), 0).label("reactions"),
                func.coalesce(func.sum(numbers.c.shares), 0).label("shares"),
            )
            .join(numbers, numbers.c.work_id == Work.id)
            .group_by(Work.author_id)
            .subquery()
        )
        # A reader of two works of one author is one reader of that author.
        readers = (
            select(Work.author_id.label("author_id"), func.count(distinct(WorkView.visitor)).label("readers"))
            .join(WorkView, WorkView.work_id == Work.id)
            .where(within(WorkView.day, period, by_day=True), LIVE_WORK, OPENED)
            .group_by(Work.author_id)
            .subquery()
        )
        followers = (
            select(Follow.author_id.label("author_id"), func.count().label("followers"))
            .group_by(Follow.author_id)
            .subquery()
        )
        read = func.coalesce(readers.c.readers, 0)
        followed = func.coalesce(followers.c.followers, 0)
        engagement = _ratio(works.c.comments + works.c.reactions + works.c.shares, read, min_readers).label(
            "engagement"
        )
        query = (
            select(
                Profile.user_id,
                Profile.alias,
                Profile.slug,
                works.c.works,
                works.c.new_works,
                works.c.last_published_at,
                works.c.views,
                read.label("readers"),
                works.c.comments,
                works.c.reactions,
                followed.label("followers"),
                engagement,
            )
            .join(works, works.c.author_id == Profile.user_id)
            .outerjoin(readers, readers.c.author_id == Profile.user_id)
            .outerjoin(followers, followers.c.author_id == Profile.user_id)
        )
        if q:
            query = query.where(Profile.alias.icontains(q, autoescape=True))
        total = await self._scalar(select(func.count()).select_from(query.subquery()))
        by = {
            "publications": works.c.works.desc(),
            "new_works": works.c.new_works.desc(),
            "readers": read.desc(),
            "views": works.c.views.desc(),
            "followers": followed.desc(),
            "engagement": engagement.desc().nulls_last(),
        }[sort]
        ordered = query.order_by(by, Profile.alias, Profile.user_id)
        rows = await self._rows(ordered.limit(limit).offset(offset))
        return rows, total

    # Contests

    async def contests(self) -> dict[str, Any]:
        now = func.now()
        published = Contest.status == ContestStatus.PUBLISHED
        statuses = (
            await self.session.execute(
                select(
                    func.count(),
                    func.count().filter(Contest.status == ContestStatus.DRAFT),
                    func.count().filter(Contest.status == ContestStatus.CANCELLED),
                    func.count().filter(published, Contest.voting_close_at > now),
                    func.count().filter(published, Contest.voting_close_at <= now),
                    func.count().filter(Contest.results_confirmed_at.is_not(None)),
                ).select_from(Contest)
            )
        ).one()
        active_entry = ContestEntry.status == EntryStatus.ACTIVE
        per_contest = (
            select(
                ContestEntry.contest_id.label("contest_id"),
                func.count().label("entries"),
                func.count(distinct(ContestEntry.author_id)).label("participants"),
            )
            .where(active_entry)
            .group_by(ContestEntry.contest_id)
            .subquery()
        )
        ballots = (
            select(ContestBallot.contest_id.label("contest_id"), func.count().label("ballots"))
            .group_by(ContestBallot.contest_id)
            .subquery()
        )
        top = await self._rows(
            select(
                Contest.slug,
                Contest.title,
                per_contest.c.participants,
                per_contest.c.entries,
                func.coalesce(ballots.c.ballots, 0).label("ballots"),
            )
            .join(per_contest, per_contest.c.contest_id == Contest.id)
            .outerjoin(ballots, ballots.c.contest_id == Contest.id)
            .where(Contest.status != ContestStatus.DRAFT)
            .order_by(per_contest.c.participants.desc(), Contest.title)
            .limit(10)
        )
        average = await self.session.scalar(
            select(func.avg(per_contest.c.participants))
            .select_from(Contest)
            .join(per_contest, per_contest.c.contest_id == Contest.id)
            .where(published)
        )
        awards = await self._rows(
            select(Award.kind, func.count())
            .where(Award.status == AwardStatus.CONFIRMED)
            .group_by(Award.kind)
            .order_by(func.count().desc(), Award.kind)
        )
        names = ("total", "drafts", "cancelled", "active", "finished", "confirmed")
        return {
            **{name: int(value) for name, value in zip(names, statuses, strict=True)},
            "entries": await self._scalar(select(func.count()).select_from(ContestEntry).where(active_entry)),
            "participants": await self._scalar(
                select(func.count(distinct(ContestEntry.author_id))).where(active_entry)
            ),
            "ballots": await self._scalar(select(func.count()).select_from(ContestBallot)),
            "average_participants": round(float(average), 1) if average is not None else None,
            "top": top,
            "awards": [(str(kind), int(count)) for kind, count in awards],
        }

    # Short lists of the first page

    async def latest_users(self, limit: int) -> Sequence[Row[Any]]:
        return await self._rows(
            select(User.id, Profile.alias, User.created_at)
            .join(Profile, Profile.user_id == User.id)
            .order_by(User.created_at.desc())
            .limit(limit)
        )

    async def latest_works(self, limit: int) -> Sequence[Row[Any]]:
        return await self._rows(
            select(Work.id, Work.title, Profile.alias.label("author"), Work.published_at)
            .join(Profile, Profile.user_id == Work.author_id)
            .where(LIVE_WORK)
            .order_by(Work.published_at.desc())
            .limit(limit)
        )
