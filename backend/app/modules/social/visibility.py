"""Who may read a post. Every read of posts goes through here; a private community's or a closed event's
words must not come out anywhere else."""

from datetime import UTC, datetime

from sqlalchemy import Select, and_, false, or_, select
from sqlalchemy.orm import aliased, defaultload
from sqlalchemy.sql.elements import ColumnElement

from app.modules.communities.models import Community, CommunityPrivacy
from app.modules.communities.visibility import member_community_ids
from app.modules.events.visibility import open_event_ids
from app.modules.publications.models import Work
from app.modules.social.models import Post, PostStatus
from app.modules.users.models import Profile, User, UserStatus


def is_published() -> ColumnElement[bool]:
    """Out in the world. A scheduled post comes out by itself when its time arrives."""
    return and_(
        Post.status.in_([PostStatus.PUBLISHED, PostStatus.SCHEDULED]),
        Post.published_at <= datetime.now(UTC),
    )


def is_context_free() -> ColumnElement[bool]:
    """Belongs to no community and no event: what the common feeds show."""
    return and_(Post.community_id.is_(None), Post.event_id.is_(None))


def _context_open(viewer: User | None) -> ColumnElement[bool]:
    mine = false() if viewer is None else Post.community_id.in_(member_community_ids(viewer.id))
    public = select(Community.id).where(Community.privacy == CommunityPrivacy.PUBLIC)
    return or_(
        is_context_free(),
        Post.community_id.in_(public),
        mine,
        Post.event_id.in_(open_event_ids(viewer.id if viewer else None)),
    )


def public_places() -> ColumnElement[bool]:
    """The common feed, public communities and open events: what anyone may read."""
    return _context_open(None)


def _posts(viewer: User | None, *, drafts: bool) -> Select[tuple[Post]]:
    author = aliased(Profile)
    owner = aliased(User)
    public = and_(is_published(), author.is_public.is_(True), _context_open(viewer))
    shown: ColumnElement[bool] = public
    if viewer is not None:
        own = Post.user_id == viewer.id
        shown = or_(public, own if drafts else and_(own, is_published()))
    return (
        select(Post)
        .join(author, author.user_id == Post.user_id)
        .join(owner, owner.id == Post.user_id)
        .where(owner.status == UserStatus.ACTIVE, shown)
        # A post shows a card of its work. The whole text, which may be a book, would come with every row.
        .options(defaultload(Post.work).defer(Work.body))
    )


def visible_posts(viewer: User | None) -> Select[tuple[Post]]:
    """Published posts this person may read: of active accounts with public profiles, in places open to
    them. People always see their own."""
    return _posts(viewer, drafts=False)


def readable_posts(viewer: User | None) -> Select[tuple[Post]]:
    """The same, and the viewer's own drafts. For opening one post, never for a list."""
    return _posts(viewer, drafts=True)
