"""Telling a community how a contest ended: by those who run the contest, where they may write."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, NotFound
from app.modules.communities import service as communities
from app.modules.contests import service, summary
from app.modules.contests.access import announced
from app.modules.contests.models import Contest, ContestScope, JudgeStatus
from app.modules.contests.repository import ContestRepository
from app.modules.contests.schemas import (
    AnnouncementCreate,
    AnnouncementDone,
    AnnouncementOut,
    AnnouncementPlace,
)
from app.modules.social import posts
from app.modules.social.models import NotificationKind, Post, PostStatus
from app.modules.social.notify import notify
from app.modules.users.models import User


async def _tellable(session: AsyncSession, user: User, slug: str) -> Contest:
    # Locked, so that two clicks at once make one post.
    contest = await service.managed(session, user, slug)
    if not announced(contest):
        raise Conflict("Підсумки публікують після їх оголошення.", "not_announced")
    if not summary.tellable(contest):
        message = "Результати цього конкурсу лише для учасників, тож у спільноту їх не виносять."
        raise Conflict(message, "private_results")
    return contest


async def _places(session: AsyncSession, user: User, contest: Contest) -> list[AnnouncementPlace]:
    """The communities the user may write in. A community's contest stays with its community."""
    joined = await communities.joined_ids(session, user.id)
    if contest.scope == ContestScope.COMMUNITY:
        joined &= {contest.community_id} if contest.community_id else set()
    rows = await session.execute(
        select(Post.community_id, Post.id).where(
            Post.contest_id == contest.id, Post.status != PostStatus.REMOVED
        )
    )
    told = {community_id: post_id for community_id, post_id in rows.all()}
    named = await communities.names(session, joined)
    return sorted(
        (
            AnnouncementPlace(slug=slug, name=name, post_id=told.get(community_id))
            for community_id, (slug, name) in named.items()
        ),
        key=lambda place: place.name.casefold(),
    )


async def preview(session: AsyncSession, user: User, slug: str) -> AnnouncementOut:
    contest = await _tellable(session, user, slug)
    return AnnouncementOut(
        summary=await summary.of(session, contest), communities=await _places(session, user, contest)
    )


async def publish(session: AsyncSession, user: User, slug: str, body: AnnouncementCreate) -> AnnouncementDone:
    contest = await _tellable(session, user, slug)
    places = {place.slug: place for place in await _places(session, user, contest)}
    place = places.get(body.community)
    if place is None:
        raise Forbidden("У цій спільноті ти не можеш опублікувати ці підсумки.", "not_member")
    if place.post_id is not None:
        raise Conflict("Підсумки вже опубліковано в цій спільноті.", "duplicate")
    community_id = await communities.readable(session, user, body.community)
    if community_id is None:
        raise NotFound("Спільноту не знайдено.")
    post = await posts.tell_outcome(
        session,
        user,
        community_id=community_id,
        contest_id=contest.id,
        title=f"Підсумки конкурсу «{contest.title}»"[:180],
        words=body.words.strip(),
    )

    repository = ContestRepository(session)
    standings, _ = await service.standings_of(session, contest)
    told = {entry.author_id for entry, _, _, _, place_ in standings if place_ and place_ <= summary.PODIUM}
    told |= {r.user_id for r in await repository.judges(contest.id) if r.status == JudgeStatus.ACCEPTED}
    readers = []
    for user_id in told:
        other = await session.get(User, user_id)
        if other is not None and await communities.may_read(session, other, community_id):
            readers.append(user_id)
    await notify(
        session,
        readers,
        user.id,
        NotificationKind.CONTEST_RESULTS,
        group=f"outcome_post:{contest.id.hex}",
        subject=contest.title,
        link=f"/posts/{post.id}",
    )
    await session.commit()
    return AnnouncementDone(post_id=post.id)
