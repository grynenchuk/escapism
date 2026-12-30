"""Posts and works sent into chats. A message carries only an address; whoever reads the message and may read
what is there is shown a card of it, and to anyone else the address stays an address."""

import re
import uuid
from collections.abc import Iterable

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.communities import service as communities
from app.modules.events import service as events
from app.modules.media.schemas import media_url
from app.modules.publications import service as publications
from app.modules.publications.schemas import AuthorOut, WorkCard
from app.modules.social.models import Post
from app.modules.social.schemas import PostCard
from app.modules.social.visibility import visible_posts
from app.modules.users.models import User

ADDRESS = re.compile(
    r"https?://[^\s/]+(/posts/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    r"|/works/[a-z0-9-]{1,110})(?![\w/-])",
    re.I,
)
MOST_TEXT = 400


def post_in(body: str) -> str | None:
    """Where the first post or work a message speaks of is on the site."""
    found = ADDRESS.search(body)
    return found[1].lower() if found else None


async def cards(session: AsyncSession, viewer: User, bodies: Iterable[str]) -> dict[str, PostCard]:
    """What these messages carry that the viewer may read, by its address on the site."""
    paths = {path for body in bodies if (path := post_in(body))}
    slugs = [path.removeprefix("/works/") for path in paths if path.startswith("/works/")]
    works = await publications.public_cards_by_slug(session, slugs)
    found = {f"/works/{work.slug}": _work_card(work) for work in works}
    ids = {uuid.UUID(path.removeprefix("/posts/")) for path in paths if path.startswith("/posts/")}
    if not ids:
        return found
    posts = list((await session.scalars(visible_posts(viewer).where(Post.id.in_(ids)))).unique())
    groups = await communities.names(session, {p.community_id for p in posts if p.community_id})
    happenings = await events.names(session, {p.event_id for p in posts if p.event_id})
    return found | {f"/posts/{post.id}": _card(post, groups, happenings) for post in posts}


def _work_card(work: WorkCard) -> PostCard:
    return PostCard(
        path=f"/works/{work.slug}",
        title=work.title,
        text=(work.summary or work.excerpt)[:MOST_TEXT],
        author=work.author,
        comment=False,
        work_title=None,
        place=None,
        picture=work.cover_url,
        seconds=None,
    )


def _card(
    post: Post, groups: dict[uuid.UUID, tuple[str, str]], happenings: dict[uuid.UUID, tuple[str, str]]
) -> PostCard:
    place = groups.get(post.community_id) if post.community_id else None
    if place is None and post.event_id:
        place = happenings.get(post.event_id)
    work = post.work if post.work is not None and post.work.hidden_at is None else None
    shown = work if work is not None and work.published_at is not None else None
    pictures = [item.media_id for item in post.media if item.seconds is None]
    return PostCard(
        path=f"/posts/{post.id}",
        title=post.title or post.topic,
        text=post.body[:MOST_TEXT],
        author=AuthorOut.of(post.author),
        comment=post.parent_id is not None or post.work_id is not None,
        work_title=shown.title if shown else None,
        place=place[1] if place else None,
        picture=f"{media_url(pictures[0])}/thumb" if pictures else None,
        seconds=next((item.seconds for item in post.media if item.seconds is not None), None),
    )
