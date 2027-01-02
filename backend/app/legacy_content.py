"""The writing and the life around it: works, comments, likes, follows, private messages, communities and
Sparks. Part of `legacy_import`, which brings the accounts first.

Everything keeps its identifier where the new table has one, so running it again adds only what is missing.
Rows are written directly: old news notifies nobody and earns nothing again.
"""

import asyncio
import re
import uuid
from collections import Counter
from collections.abc import Callable, Iterable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

import app.modules.contests.models
import app.modules.events.models  # noqa: F401  (posts point at these tables)
from app.core.errors import Invalid
from app.core.text import count_words, excerpt, first_lines, slugify, without_addresses
from app.legacy_dump import Row, moment, picture, rich_text
from app.modules.achievements.models import AuthorStats
from app.modules.communities.models import (
    Community,
    CommunityImage,
    CommunityImageKind,
    CommunityMember,
    MemberRole,
    MemberStatus,
)
from app.modules.follows.models import Follow
from app.modules.media import service as media_service
from app.modules.media.models import MediaPurpose
from app.modules.publications import covers
from app.modules.publications.models import (
    Category,
    Chapter,
    Tag,
    Work,
    WorkFormat,
    WorkLike,
    WorkRepost,
    WorkSave,
    WorkTag,
)
from app.modules.publications.repository import PublicationRepository
from app.modules.social.models import (
    Conversation,
    ConversationMember,
    Message,
    MessageReaction,
    MessageReactionKind,
    Post,
    PostKind,
    PostLike,
    PostMedia,
)
from app.modules.users.models import User
from app.modules.wallet.models import TransactionKind, Wallet, WalletTransaction

TABLES = (
    "public.esc_public_posts",
    "public.esc_literary_articles",
    "public.esc_author_books",
    "public.esc_book_chapters",
    "public.esc_post_feedback",
    "public.esc_feedback_replies",
    "public.esc_article_comments",
    "public.esc_feedback_likes",
    "public.esc_post_likes",
    "public.esc_post_saves",
    "public.esc_article_saves",
    "public.esc_book_saves",
    "public.esc_reposts",
    "public.esc_author_follows",
    "public.esc_friendships",
    "public.esc_direct_messages",
    "public.esc_direct_message_likes",
    "public.esc_literary_communities",
    "public.esc_community_members",
    "public.esc_group_moderators",
    "public.esc_lit_group_posts",
    "public.esc_group_post_likes",
    "public.esc_group_post_comments",
    "public.esc_group_comment_likes",
    "public.esc_spark_ledger",
    "public.esc_achievement_awards",
)

_CATEGORY_OF_DIRECTION = {
    "poetry": "poetry",
    "prose": "prose",
    "essay": "essay",
    "criticism": "criticism",
    "fanfiction": "fanfiction",
    "drama": "drama",
    "translation": "translation",
    "literary_blog": "literary-blog",
}
_CATEGORY_OF_ARTICLE = {"analysis": "criticism", "review": "criticism", "craft": "essay"}
_UNTITLED = "Без назви"


def genre_of(row: Row) -> str | None:
    """The rubric of the second level for an old direction and genre, if there is one."""
    direction = _CATEGORY_OF_DIRECTION.get(row.get("literary_direction") or "")
    direction = direction or ("general" if row.get("literary_direction") == "general" else None)
    genre = (row.get("literary_genre") or "").replace("_", "-")
    return f"{direction}-{genre}" if direction and genre and genre != "other" else None


def feedback_of(row: Row) -> str:
    wanted = row.get("feedback_preference") or ""
    return wanted if wanted in ("critique", "support", "ideas", "inspiration") else ""


def edition_of(row: Row) -> dict[str, str]:
    mode = row.get("publication_mode") or "online"
    found = {"publication_mode": mode if mode in ("online", "external", "both") else "online"}
    for name, limit in (("publisher", 180), ("edition_info", 1000), ("isbn", 32)):
        found[name] = (row.get(name) or "")[:limit]
    for name in ("purchase_url", "reading_url"):
        value = (row.get(name) or "").strip()
        found[name] = value[:500] if re.match(r"https?://\S+$", value) else ""
    return found


def title_of(body: str) -> str:
    """The first line, without the markers of formatting and links."""
    for line in body.splitlines():
        line = without_addresses(line)
        line = re.sub(r"[*_~`#>]+|\+\+|\|\|", "", line).strip()
        if line:
            return excerpt(line, 120)
    return _UNTITLED


def tags_of(value: str | None) -> list[str]:
    """A PostgreSQL text array, as COPY writes it."""
    found = re.findall(r'"((?:[^"\\]|\\.)*)"|([^{},"]+)', value or "")
    names = (re.sub(r"\\(.)", r"\1", quoted) if quoted else plain for quoted, plain in found)
    return list(dict.fromkeys(name.strip().lstrip("#")[:40] for name in names if name.strip()))


def slug_of(title: str, work_id: uuid.UUID) -> str:
    return f"{slugify(title, 'tvir', 90)}-{work_id.hex[:8]}"


def addresses(tables: dict[str, list[Row]]) -> Callable[[str], str]:
    """Links between works of the old site lead to the same works on the new one."""
    slugs = {
        row["id"]: slug_of(title_of(rich_text(row["body"])), _id(row["id"]))
        for row in tables["public.esc_public_posts"]
    }
    for name in ("public.esc_literary_articles", "public.esc_author_books"):
        slugs.update({row["id"]: slug_of(row["title"] or _UNTITLED, _id(row["id"])) for row in tables[name]})

    def address(href: str) -> str:
        found = re.match(r"https?://(?:www\.)?escapism\.top/work/([0-9a-f-]{36})", href)
        return f"/works/{slugs[found[1]]}" if found and found[1] in slugs else href.replace(" ", "%20")

    return address


def _when(value: str | None) -> datetime:
    return moment(value) or datetime.now(UTC)


def _id(value: str | None) -> uuid.UUID:
    return uuid.UUID(str(value))


def spark_changes(ledger: list[Row], awards: list[Row]) -> list[Row]:
    """The journal and the rewards of achievements as one list of changes."""
    rewards: list[Row] = [
        {
            "id": f"award:{row['achievement_id']}:{row['period']}",
            "user_id": row["user_id"],
            "amount": row["reward"],
            "reason": "achievement",
            "created_at": row["awarded_at"],
        }
        for row in awards
    ]
    return [*ledger, *rewards]


def _order(row: Row) -> tuple[datetime, str]:
    return _when(row["created_at"]), str(row["id"])


class _Import:
    def __init__(self, session: AsyncSession, tables: dict[str, list[Row]], media_dir: Path) -> None:
        self.session = session
        self.tables = tables
        self.media_dir = media_dir
        self.count: Counter[str] = Counter()
        self.users: set[uuid.UUID] = set()
        self.works: set[uuid.UUID] = set()
        self.categories: set[str] = set()
        self.posts: set[uuid.UUID] = set()
        self.address = addresses(tables)

    def text(self, value: str | None) -> str:
        return rich_text(value, self.address)

    def rows(self, name: str) -> list[Row]:
        return self.tables[f"public.esc_{name}"]

    async def add_once(self, model: Any, name: str, values: dict[str, Any]) -> None:
        """A row of a link table, unless it is there."""
        added = await self.session.execute(
            insert(model).values(**values).on_conflict_do_nothing().returning(*model.__table__.primary_key)
        )
        self.count[name] += len(added.all())

    async def cover(self, value: str | None) -> str | None:
        found = picture(value, limit=covers.MAX_BYTES)
        if found is None:
            return None
        try:
            converted = await asyncio.to_thread(covers.convert, found[1])
        except Invalid:
            self.count["pictures not readable"] += 1
            return None
        return await asyncio.to_thread(covers._write, self.media_dir, converted)

    async def media(self, value: str | None, owner: uuid.UUID, purpose: MediaPurpose) -> uuid.UUID | None:
        """A picture kept in the database. One too large for that is made smaller."""
        found = picture(value, limit=covers.MAX_BYTES)
        if found is None:
            return None
        content_type, data = found
        if len(data) > 900 * 1024:
            try:
                content_type, data = "image/webp", await asyncio.to_thread(covers.convert, data)
            except Invalid:
                self.count["pictures not readable"] += 1
                return None
        kept = await media_service.store(self.session, owner, purpose, content_type, data)
        return kept.id

    async def work(
        self,
        row: Row,
        format: WorkFormat,
        *,
        author: str,
        title: str,
        body: str,
        summary: str = "",
        category: str | None = None,
        published: str | None = None,
        cover: str | None = None,
        edition: dict[str, str] | None = None,
    ) -> bool:
        work_id, author_id = _id(row["id"]), _id(row[author])
        if work_id in self.works or author_id not in self.users:
            return False
        created = _when(row["created_at"])
        is_published = row.get("status") in (None, "published")
        self.session.add(
            Work(
                id=work_id,
                author_id=author_id,
                format=format,
                status="published" if is_published else "draft",
                slug=slug_of(title, work_id),
                title=title[:180],
                summary=summary[:800],
                body=body,
                excerpt=first_lines(without_addresses(body)),
                category_id=self.rubric(row, category),
                feedback_wanted=feedback_of(row),
                edition=edition or {},
                cover=await self.cover(cover),
                word_count=count_words(body),
                created_at=created,
                updated_at=moment(row.get("updated_at")) or created,
                published_at=(moment(published) or created) if is_published else None,
            )
        )
        self.works.add(work_id)
        return True

    def rubric(self, row: Row, otherwise: str | None) -> str | None:
        genre = genre_of(row)
        if genre in self.categories:
            return genre
        direction = _CATEGORY_OF_DIRECTION.get(row.get("literary_direction") or "")
        return otherwise or direction

    async def writing(self) -> None:
        self.categories = set((await self.session.scalars(select(Category.id))).all())
        self.works = set((await self.session.scalars(select(Work.id))).all())
        tagged: list[tuple[uuid.UUID, str]] = []
        for row in self.rows("public_posts"):
            body = self.text(row["body"])
            if await self.work(
                row,
                WorkFormat.POST,
                author="user_id",
                title=title_of(body),
                body=body,
                category=_CATEGORY_OF_DIRECTION.get(row["literary_direction"] or "", "general"),
                cover=row["image"],
            ):
                self.count["posts"] += 1
                tagged += [(_id(row["id"]), name) for name in tags_of(row["tags"])]
        for row in self.rows("literary_articles"):
            self.count["articles"] += await self.work(
                row,
                WorkFormat.ARTICLE,
                author="author_id",
                title=row["title"] or _UNTITLED,
                body=self.text(row["body"]),
                summary=self.text(row["excerpt"]),
                category=_CATEGORY_OF_ARTICLE.get(row["category"] or ""),
                published=row["published_at"],
                cover=row["cover"],
            )
        books: set[uuid.UUID] = set()
        for row in self.rows("author_books"):
            description = self.text(row["description"])
            if await self.work(
                row,
                WorkFormat.BOOK,
                author="author_id",
                title=row["title"] or _UNTITLED,
                body=description,
                summary=description,
                cover=row["cover"],
                edition=edition_of(row),
            ):
                books.add(_id(row["id"]))
                self.count["books"] += 1
        await self.session.flush()

        positions: Counter[uuid.UUID] = Counter()
        for row in sorted(
            self.rows("book_chapters"), key=lambda r: (int(r["sort_order"] or 0), str(r["created_at"]))
        ):
            work_id = _id(row["book_id"])
            if work_id not in books:
                continue
            positions[work_id] += 1
            body = self.text(row["body"])
            self.session.add(
                Chapter(
                    id=_id(row["id"]),
                    work_id=work_id,
                    position=positions[work_id],
                    title=(row["title"] or "")[:180],
                    body=body,
                    word_count=count_words(body),
                    status="published" if row["status"] == "published" else "draft",
                    created_at=_when(row["created_at"]),
                    updated_at=_when(row["updated_at"]),
                )
            )
            self.count["chapters"] += 1

        tags = {tag.name: tag.id for tag in await self.session.scalars(select(Tag))}
        for work_id, name in tagged:
            if name not in tags:
                tag = Tag(id=uuid.uuid4(), name=name)
                self.session.add(tag)
                await self.session.flush()
                tags[name] = tag.id
            await self.add_once(WorkTag, "tags", {"work_id": work_id, "tag_id": tags[name]})

    async def post(
        self,
        row: Row,
        *,
        author: str = "user_id",
        work: uuid.UUID | None = None,
        parent: uuid.UUID | None = None,
        root: uuid.UUID | None = None,
        community: uuid.UUID | None = None,
        quote: str | None = None,
        kind: PostKind = PostKind.POST,
        body: str | None = None,
    ) -> bool:
        post_id, user_id = _id(row["id"]), _id(row[author])
        if post_id in self.posts or user_id not in self.users or row.get("deleted_at"):
            return False
        text = body if body is not None else self.text(row["body"])
        if len(text) > 5000:
            self.count["texts shortened"] += 1
        created = _when(row["created_at"])
        self.session.add(
            Post(
                id=post_id,
                user_id=user_id,
                work_id=work,
                parent_id=parent,
                root_id=root,
                community_id=community,
                quote=(quote or "")[:500] or None,
                kind=kind,
                body=text[:5000],
                created_at=created,
                published_at=created,
            )
        )
        # One by one: an answer needs what it answers to be there already.
        await self.session.flush()
        self.posts.add(post_id)
        return True

    async def comments(self) -> None:
        self.posts = set((await self.session.scalars(select(Post.id))).all())
        about: dict[uuid.UUID, uuid.UUID] = {}
        for row in self.rows("post_feedback"):
            work_id = _id(row["post_id"])
            if work_id not in self.works:
                continue
            about[_id(row["id"])] = work_id
            self.count["comments"] += await self.post(row, work=work_id, quote=row["quote_text"])
        for row in self.rows("article_comments"):
            if _id(row["article_id"]) in self.works:
                self.count["comments"] += await self.post(row, work=_id(row["article_id"]))
        for row in sorted(self.rows("feedback_replies"), key=lambda r: str(r["created_at"])):
            root = _id(row["feedback_id"])
            if root not in self.posts:
                continue
            answered = _id(row["reply_to_id"]) if row["reply_to_id"] else root
            self.count["replies"] += await self.post(
                row,
                work=about.get(root),
                parent=answered if answered in self.posts else root,
                root=root,
            )
        for row in self.rows("feedback_likes"):
            await self.like_post(row, "feedback_id", "comment likes")

    async def like_post(self, row: Row, key: str, name: str) -> None:
        post_id, user_id = _id(row[key]), _id(row["user_id"])
        if post_id in self.posts and user_id in self.users:
            values: dict[str, Any] = {"post_id": post_id, "user_id": user_id}
            if row.get("created_at"):
                values["created_at"] = _when(row["created_at"])
            await self.add_once(PostLike, name, values)

    async def marks(self) -> None:
        for table, key, model, name in (
            ("post_likes", "post_id", WorkLike, "likes"),
            ("post_saves", "post_id", WorkSave, "saves"),
            ("article_saves", "article_id", WorkSave, "saves"),
            ("book_saves", "book_id", WorkSave, "saves"),
            ("reposts", "post_id", WorkRepost, "reposts"),
        ):
            for row in self.rows(table):
                if not row[key]:
                    continue
                work_id, user_id = _id(row[key]), _id(row["user_id"])
                if work_id in self.works and user_id in self.users:
                    values = {"work_id": work_id, "user_id": user_id, "created_at": _when(row["created_at"])}
                    await self.add_once(model, name, values)
        # The old views are not brought over, the likes are.
        await PublicationRepository(self.session).raise_views_to_likes()

    async def follows(self) -> None:
        """The new site has no friends, only follows: an accepted friendship becomes one in each direction."""
        pairs: dict[tuple[uuid.UUID, uuid.UUID], str | None] = {
            (_id(r["follower_id"]), _id(r["author_id"])): None for r in self.rows("author_follows")
        }
        for row in self.rows("friendships"):
            if row["status"] != "accepted":
                continue
            one, other = _id(row["requester"]), _id(row["addressee"])
            pairs.setdefault((one, other), row["created_at"])
            pairs.setdefault((other, one), row["created_at"])
        for (follower, author), since in pairs.items():
            if follower != author and follower in self.users and author in self.users:
                values = {"follower_id": follower, "author_id": author, "created_at": _when(since)}
                await self.add_once(Follow, "follows", values)

    async def messages(self) -> None:
        known = set((await self.session.scalars(select(Message.id))).all())
        likes = self.rows("direct_message_likes")
        talks: dict[tuple[uuid.UUID, uuid.UUID], list[Row]] = {}
        for row in sorted(self.rows("direct_messages"), key=lambda r: str(r["created_at"])):
            one, other = _id(row["sender"]), _id(row["recipient"])
            if one != other and one in self.users and other in self.users:
                talks.setdefault((min(one, other), max(one, other)), []).append(row)

        replies: list[tuple[uuid.UUID, uuid.UUID]] = []
        for pair, rows in talks.items():
            conversation_id = uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:talk:{pair[0]}:{pair[1]}")
            if await self.session.get(Conversation, conversation_id) is None:
                self.session.add(
                    Conversation(
                        id=conversation_id,
                        created_at=_when(rows[0]["created_at"]),
                        last_message_at=_when(rows[-1]["created_at"]),
                    )
                )
                await self.session.flush()
                for user_id in pair:
                    read = [
                        _when(r["created_at"]) for r in rows if _id(r["sender"]) == user_id or r["read_at"]
                    ]
                    self.session.add(
                        ConversationMember(
                            conversation_id=conversation_id,
                            user_id=user_id,
                            last_read_at=max(read, default=None),
                        )
                    )
                self.count["conversations"] += 1
            for row in rows:
                message_id = _id(row["id"])
                if message_id in known:
                    continue
                attached = f"📎 {row['attachment_name'] or 'вкладення'}" if row["attachment_path"] else ""
                body = "\n".join(part for part in (self.text(row["body"]).strip(), attached) if part)
                if not body:
                    continue
                self.session.add(
                    Message(
                        id=message_id,
                        conversation_id=conversation_id,
                        sender_id=_id(row["sender"]),
                        body=body[:2000],
                        created_at=_when(row["created_at"]),
                    )
                )
                await self.session.flush()
                known.add(message_id)
                if row["reply_to_id"]:
                    replies.append((message_id, _id(row["reply_to_id"])))
                self.count["private messages"] += 1
        for message_id, answered in replies:
            if answered in known:
                await self.session.execute(
                    update(Message).where(Message.id == message_id).values(reply_to_id=answered)
                )
        for row in likes:
            message_id, user_id = _id(row["message_id"]), _id(row["user_id"])
            if message_id in known and user_id in self.users:
                values = {"message_id": message_id, "user_id": user_id, "kind": MessageReactionKind.LIKE}
                await self.add_once(MessageReaction, "message likes", values)

    async def communities(self) -> None:
        known = set((await self.session.scalars(select(Community.id))).all())
        slugs = set((await self.session.scalars(select(Community.slug))).all())
        for row in self.rows("literary_communities"):
            community_id, owner = _id(row["id"]), _id(row["owner_id"])
            if community_id in known or owner not in self.users:
                continue
            base = slugify(row["name"] or "", "spilnota", 90)
            slug, number = base, 2
            while slug in slugs:
                slug, number = f"{base}-{number}", number + 1
            slugs.add(slug)
            known.add(community_id)
            description = "\n\n".join(
                part
                for part in (row["description"], row["city"] and f"Місто: {row['city']}", row["social_url"])
                if part
            )
            created = _when(row["created_at"])
            self.session.add(
                Community(
                    id=community_id,
                    slug=slug,
                    name=(row["name"] or _UNTITLED)[:120],
                    summary=excerpt(row["description"] or "", 230),
                    description=description,
                    owner_id=owner,
                    created_at=created,
                    updated_at=created,
                )
            )
            await self.session.flush()
            for kind, value, purpose in (
                (CommunityImageKind.AVATAR, row["photo"], MediaPurpose.COMMUNITY_AVATAR),
                (CommunityImageKind.COVER, row["cover"], MediaPurpose.COMMUNITY_COVER),
            ):
                media_id = await self.media(value, owner, purpose)
                if media_id:
                    self.session.add(
                        CommunityImage(
                            id=uuid.uuid4(), community_id=community_id, kind=kind, media_id=media_id
                        )
                    )
            self.session.add(
                CommunityMember(
                    community_id=community_id,
                    user_id=owner,
                    role=MemberRole.OWNER,
                    status=MemberStatus.ACTIVE,
                    joined_at=created,
                )
            )
            await self.session.flush()
            self.count["communities"] += 1

        moderators = {(r["community_id"], r["user_id"]) for r in self.rows("group_moderators")}
        for row in self.rows("community_members"):
            community_id, user_id = _id(row["community_id"]), _id(row["user_id"])
            if community_id not in known or user_id not in self.users:
                continue
            moderator = (row["community_id"], row["user_id"]) in moderators
            values = {
                "community_id": community_id,
                "user_id": user_id,
                "role": MemberRole.MODERATOR if moderator else MemberRole.MEMBER,
                "status": MemberStatus.ACTIVE,
                "joined_at": _when(row["created_at"]),
            }
            await self.add_once(CommunityMember, "members", values)

        for row in self.rows("lit_group_posts"):
            community_id = _id(row["community_id"])
            if community_id not in known:
                continue
            attached = f"📎 {row['attachment_name'] or 'вкладення'}" if row["attachment_path"] else ""
            body = "\n".join(part for part in (self.text(row["body"]).strip(), attached) if part)
            voice = PostKind.ANNOUNCEMENT if row["posted_as_community"] == "t" else PostKind.POST
            if await self.post(row, author="author_id", community=community_id, kind=voice, body=body):
                self.count["community posts"] += 1
                media_id = await self.media(row["image"], _id(row["author_id"]), MediaPurpose.POST)
                if media_id:
                    self.session.add(PostMedia(post_id=_id(row["id"]), media_id=media_id, position=0))

        places = {
            _id(r["id"]): _id(r["community_id"])
            for r in self.rows("lit_group_posts")
            if _id(r["id"]) in self.posts
        }
        for row in sorted(self.rows("group_post_comments"), key=lambda r: str(r["created_at"])):
            root = _id(row["post_id"])
            if root not in places:
                continue
            answered = _id(row["reply_to_id"]) if row["reply_to_id"] else root
            self.count["community replies"] += await self.post(
                row,
                parent=answered if answered in self.posts else root,
                root=root,
                community=places[root],
            )
        for row in self.rows("group_post_likes"):
            await self.like_post(row, "post_id", "community likes")
        for row in self.rows("group_comment_likes"):
            await self.like_post(row, "comment_id", "community likes")

    async def sparks(self) -> None:
        """Every change of a balance, in order, so that each balance ends where it was. The old site
        counted a balance as its journal plus the rewards of achievements, so both are brought."""
        done = set(
            (
                await self.session.scalars(
                    select(WalletTransaction.user_id).where(WalletTransaction.key.like("legacy:%")).distinct()
                )
            ).all()
        )
        balances: dict[uuid.UUID, int] = {
            wallet.user_id: wallet.balance for wallet in await self.session.scalars(select(Wallet))
        }
        changed: set[uuid.UUID] = set()
        for row in sorted(
            spark_changes(self.rows("spark_ledger"), self.rows("achievement_awards")), key=_order
        ):
            user_id, amount = _id(row["user_id"]), int(row["amount"] or 0)
            if user_id not in self.users or user_id in done or amount == 0:
                continue
            balances[user_id] = balances.get(user_id, 0) + amount
            changed.add(user_id)
            reason = row["reason"] or "legacy"
            kind = TransactionKind.REWARD if amount > 0 else TransactionKind.PURCHASE
            if "admin" in reason:
                kind = TransactionKind.ADMIN_GRANT if amount > 0 else TransactionKind.ADMIN_DEDUCT
            self.session.add(
                WalletTransaction(
                    user_id=user_id,
                    amount=amount,
                    balance_after=max(balances[user_id], 0),
                    kind=kind,
                    reason=reason[:40],
                    key=f"legacy:{row['id']}",
                    created_at=_when(row["created_at"]),
                )
            )
            # The history is read newest first by number, so the rows are numbered in the order of time.
            await self.session.flush()
            self.count["spark changes"] += 1
        for user_id in changed:
            balance = max(balances[user_id], 0)
            await self.session.execute(
                insert(Wallet)
                .values(user_id=user_id, balance=balance)
                .on_conflict_do_update(index_elements=["user_id"], set_={"balance": balance})
            )
        self.count["wallets"] += len(changed)


async def load(session: AsyncSession, tables: dict[str, list[Row]], media_dir: Path) -> Counter[str]:
    """Writes into the session, after the accounts are there. The caller commits or rolls back."""
    content = _Import(session, tables, media_dir)
    content.users = set((await session.scalars(select(User.id))).all())
    await content.writing()
    await content.comments()
    await content.marks()
    await content.follows()
    await content.messages()
    await content.communities()
    await content.sparks()
    await session.flush()
    if content.count["posts"] or content.count["books"] or content.count["articles"]:
        # Totals counted before the works arrived are counted again when next looked at.
        await session.execute(update(AuthorStats).values(counted_on=None))
    return content.count


def missing(tables: dict[str, list[Row]]) -> Iterable[str]:
    return (name for name in TABLES if not tables[name])
