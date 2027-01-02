"""Every catalogue query in one place."""

import re
import uuid
from collections.abc import Collection, Sequence
from typing import Any

from sqlalchemy import Row, Select, case, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, defer, selectinload, undefer
from sqlalchemy.sql.elements import ColumnElement

from app.modules.follows.models import Follow
from app.modules.publications.models import (
    BookCharacter,
    Category,
    Chapter,
    CharacterLink,
    Note,
    OutlineNode,
    Tag,
    Work,
    WorkLike,
    WorkRepost,
    WorkSave,
    WorkTag,
)
from app.modules.publications.visibility import public_work_filter
from app.modules.users.models import Profile, User, UserStatus


class PublicationRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    def public_query(self, *, include_body: bool = False) -> Select[tuple[Work]]:
        body_option = undefer(Work.body) if include_body else defer(Work.body)
        return (
            select(Work)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(public_work_filter())
            .options(
                body_option,
                selectinload(Work.tags),
                selectinload(Work.chapters).load_only(
                    Chapter.id,
                    Chapter.work_id,
                    Chapter.position,
                    Chapter.title,
                    Chapter.word_count,
                    Chapter.status,
                ),
            )
        )

    async def public_by_ids(self, ids: Sequence[uuid.UUID], author_id: uuid.UUID | None = None) -> list[Work]:
        if not ids:
            return []
        query = self.public_query().where(Work.id.in_(ids))
        if author_id:
            query = query.where(Work.author_id == author_id)
        return list((await self.session.scalars(query)).unique())

    async def public_by_slugs(self, slugs: Sequence[str]) -> list[Work]:
        if not slugs:
            return []
        return list((await self.session.scalars(self.public_query().where(Work.slug.in_(slugs)))).unique())

    async def catalogue(
        self,
        *,
        q: str,
        category_id: str | None,
        format: str | None,
        sort: str,
        limit: int,
        offset: int,
        author_id: uuid.UUID | None = None,
        followed_by: uuid.UUID | None = None,
        unliked_by: uuid.UUID | None = None,
        tag: str = "",
    ) -> tuple[list[Work], int]:
        query = self.public_query()
        relevance: tuple[ColumnElement[Any], ...] = ()
        if q:
            title = Work.title.icontains(q, autoescape=True)
            alias = Work.author.has(Profile.alias.icontains(q, autoescape=True))
            matches = [title, alias]
            words = re.findall(r"\w+", q.lower())[:8]
            if words:
                # An ending may differ ("трамваї" finds "трамвай"), but a long word keeps four letters.
                stems = [word if len(word) <= 4 else word[: max(4, len(word) - 2)] for word in words]
                # Several words are found where they stand together in the text, as they were typed,
                # or in any order in the title. Scattered over a long text they say nothing.
                phrase = " <-> ".join(f"{stem}:*" for stem in stems)
                named = " & ".join(f"{stem}:*A" for stem in stems)
                matches += [
                    Work.search.op("@@")(func.to_tsquery("simple", phrase)),
                    Work.search.op("@@")(func.to_tsquery("simple", named)),
                ]
            query = query.where(or_(*matches))
            # What was named comes before what only has the words somewhere in its text.
            relevance = (case((title, 0), (alias, 1), else_=2),)
        if category_id:
            children = select(Category.id).where(Category.parent_id == category_id)
            query = query.where(or_(Work.category_id == category_id, Work.category_id.in_(children)))
        if format:
            query = query.where(Work.format == format)
        if tag:
            query = query.where(Work.tags.any(Tag.name == tag))
        if author_id:
            query = query.where(Work.author_id == author_id)
        if followed_by:
            followed = select(Follow.author_id).where(Follow.follower_id == followed_by)
            query = query.where(Work.author_id.in_(followed))
        if unliked_by:
            liked = select(WorkLike.work_id).where(WorkLike.user_id == unliked_by)
            query = query.where(Work.author_id != unliked_by, Work.id.not_in(liked))

        total = (
            await self.session.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0
        )
        ordering: tuple[ColumnElement[Any] | InstrumentedAttribute[Any], ...]
        if sort == "oldest":
            ordering = (Work.published_at.asc(), Work.id)
        elif sort == "popular":
            likes = (
                select(func.count())
                .select_from(WorkLike)
                .where(WorkLike.work_id == Work.id, WorkLike.user_id != Work.author_id)
                .correlate(Work)
                .scalar_subquery()
            )
            ordering = (likes.desc(), Work.published_at.desc(), Work.id)
        else:
            ordering = (Work.published_at.desc(), Work.id)
        if author_id:
            # On the author's own page the pinned works come first, the latest pinned on top.
            ordering = (Work.pinned_at.desc().nulls_last(), *ordering)
        rows = await self.session.scalars(query.order_by(*relevance, *ordering).limit(limit).offset(offset))
        return list(rows.unique()), total

    async def reposts(self, user_id: uuid.UUID, limit: int, offset: int) -> tuple[list[Work], int]:
        """Public works the person shares, the latest shared first."""
        query = (
            self.public_query()
            .join(WorkRepost, WorkRepost.work_id == Work.id)
            .where(WorkRepost.user_id == user_id)
        )
        rows = await self.session.scalars(
            query.order_by(WorkRepost.created_at.desc(), Work.id).limit(limit).offset(offset)
        )
        return list(rows.unique()), await self.count_reposts(user_id)

    async def saved(self, user_id: uuid.UUID, limit: int, offset: int) -> tuple[list[Work], int]:
        """Public works the reader keeps on the shelf, the latest saved first."""
        query = (
            self.public_query().join(WorkSave, WorkSave.work_id == Work.id).where(WorkSave.user_id == user_id)
        )
        total = await self.session.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
        rows = await self.session.scalars(
            query.order_by(WorkSave.created_at.desc(), Work.id).limit(limit).offset(offset)
        )
        return list(rows.unique()), total or 0

    async def count_reposts(self, user_id: uuid.UUID) -> int:
        counted = (
            select(func.count())
            .select_from(WorkRepost)
            .join(Work, Work.id == WorkRepost.work_id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(WorkRepost.user_id == user_id, public_work_filter())
        )
        return await self.session.scalar(counted) or 0

    async def for_moderation(self, work_id: uuid.UUID) -> Work | None:
        query = select(Work).where(Work.id == work_id).with_for_update(of=Work)
        found: Work | None = (await self.session.scalars(query)).unique().one_or_none()
        return found

    async def count_view(self, work_id: uuid.UUID) -> None:
        await self.session.execute(
            update(Work)
            .where(Work.id == work_id)
            .values(view_count=Work.view_count + 1, updated_at=Work.updated_at)
            .execution_options(synchronize_session=False)
        )

    async def raise_views_to_likes(self, work_id: uuid.UUID | None = None) -> None:
        """Whoever likes a work has seen it, so no work, or not this one, has fewer views than likes."""
        likes = (
            select(func.count())
            .select_from(WorkLike)
            .where(WorkLike.work_id == Work.id)
            .correlate(Work)
            .scalar_subquery()
        )
        query = update(Work).where(Work.view_count < likes)
        if work_id:
            query = query.where(Work.id == work_id)
        await self.session.execute(
            query.values(view_count=likes, updated_at=Work.updated_at).execution_options(
                synchronize_session=False
            )
        )

    async def public_owners(self, ids: Collection[uuid.UUID]) -> Sequence[Row[tuple[uuid.UUID, uuid.UUID]]]:
        """Those of these works that the public may see, each with its author, always in the same order."""
        rows = await self.session.execute(
            select(Work.id, Work.author_id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(Work.id.in_(ids), public_work_filter())
            .order_by(Work.id)
        )
        return rows.all()

    async def by_slug(self, slug: str) -> Work | None:
        query = self.public_query(include_body=True).where(Work.slug == slug)
        result = await self.session.scalars(query)
        return result.unique().one_or_none()

    async def marked_by(
        self,
        slug: str,
        user_id: uuid.UUID,
        marks: Sequence[type[WorkLike] | type[WorkSave] | type[WorkRepost]],
    ) -> tuple[bool, ...] | None:
        """Which of these marks the person put on a public work; None when there is no such work."""
        put = [
            select(mark.work_id)
            .where(mark.work_id == Work.id, mark.user_id == user_id)
            .correlate(Work)
            .exists()
            for mark in marks
        ]
        row = (
            await self.session.execute(
                select(*put)
                .select_from(Work)
                .join(Profile, Profile.user_id == Work.author_id)
                .join(User, User.id == Work.author_id)
                .where(public_work_filter(), Work.slug == slug)
            )
        ).first()
        return tuple(row) if row is not None else None

    async def chapter(self, work_id: uuid.UUID, position: int) -> Chapter | None:
        statement = (
            select(Chapter)
            .join(Work)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(
                Chapter.work_id == work_id,
                Chapter.position == position,
                Chapter.status == "published",
                public_work_filter(),
            )
            .options(selectinload(Chapter.work))
        )
        result = await self.session.scalars(statement)
        return result.one_or_none()

    async def author_categories(self, author_id: uuid.UUID) -> list[tuple[Category, int]]:
        """The rubrics an author's public works fall into, each with how many works are in it."""
        # By rubric: a genre's works are counted with the rubric it belongs to.
        genre = Category.__table__.alias("genre")
        rubric = func.coalesce(genre.c.parent_id, genre.c.id).label("category_id")
        counts = (
            select(rubric, func.count().label("works"))
            .select_from(Work)
            .join(genre, genre.c.id == Work.category_id)
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(Work.author_id == author_id, public_work_filter())
            .group_by(rubric)
            .subquery()
        )
        rows = await self.session.execute(
            select(Category, counts.c.works)
            .join(counts, counts.c.category_id == Category.id)
            .order_by(Category.position, Category.label)
        )
        return [(category, works) for category, works in rows.all()]

    async def categories(self) -> tuple[list[Category], dict[str, int]]:
        rows = await self.session.scalars(
            select(Category).order_by(Category.parent_id.nullsfirst(), Category.position, Category.label)
        )
        counts = (
            select(Work.category_id, func.count())
            .join(Profile, Profile.user_id == Work.author_id)
            .join(User, User.id == Work.author_id)
            .where(public_work_filter())
            .group_by(Work.category_id)
        )
        category_counts = {
            category_id: count for category_id, count in await self.session.execute(counts) if category_id
        }
        categories = list(rows)
        for category in categories:
            if category.parent_id and category.id in category_counts:
                own = category_counts.get(category.parent_id, 0)
                category_counts[category.parent_id] = own + category_counts[category.id]
        return categories, category_counts

    async def with_texts(
        self, *, work_id: uuid.UUID | None = None, author_id: uuid.UUID | None = None
    ) -> list[Work]:
        """Works with their chapters, by one id or by author."""
        where = Work.id == work_id if work_id else Work.author_id == author_id
        result = await self.session.scalars(
            select(Work)
            .where(where)
            .options(selectinload(Work.chapters))
            .execution_options(populate_existing=True)
        )
        return list(result.unique())

    async def top_rubrics(self) -> dict[str, str]:
        """The top rubric of every rubric."""
        rows = (await self.session.execute(select(Category.id, Category.parent_id, Category.slug))).all()
        parent = {row[0]: row[1] for row in rows}
        slug = {row[0]: row[2] for row in rows}
        found: dict[str, str] = {}
        for start in parent:
            node, seen = start, {start}
            while (above := parent.get(node)) and above not in seen:
                node = above
                seen.add(node)
            found[start] = slug[node]
        return found

    async def is_public_author(self, user_id: uuid.UUID) -> bool:
        query = (
            select(Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(Profile.user_id == user_id, Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)
        )
        return await self.session.scalar(query) is not None

    async def author_by_slug(self, slug: str) -> Profile | None:
        result = await self.session.scalars(
            select(Profile)
            .join(User, User.id == Profile.user_id)
            .where(Profile.slug == slug, Profile.is_public.is_(True), User.status == UserStatus.ACTIVE)
        )
        return result.one_or_none()

    async def has_closed_profile(self, slug: str) -> bool:
        """Whether the address belongs to somebody who has not opened their profile."""
        found = await self.session.scalars(
            select(Profile.user_id)
            .join(User, User.id == Profile.user_id)
            .where(Profile.slug == slug, Profile.is_public.is_(False), User.status == UserStatus.ACTIVE)
        )
        return found.first() is not None

    async def public_authors(self, limit: int = 8) -> Sequence[Profile]:
        has_work = select(Work.author_id).where(public_work_filter()).distinct()
        result = await self.session.scalars(
            select(Profile)
            .join(User, User.id == Profile.user_id)
            .where(
                Profile.user_id.in_(has_work), Profile.is_public.is_(True), User.status == UserStatus.ACTIVE
            )
            .order_by(Profile.alias)
            .limit(limit)
        )
        return list(result.all())

    async def managed_for(self, user_id: uuid.UUID) -> list[Work]:
        result = await self.session.scalars(
            select(Work).where(Work.author_id == user_id).order_by(Work.updated_at.desc())
        )
        return list(result.all())

    async def draft_for(self, work_id: uuid.UUID, author_id: uuid.UUID) -> Work | None:
        result = await self.session.scalars(
            select(Work).where(Work.id == work_id, Work.author_id == author_id).with_for_update(of=Work)
        )
        return result.one_or_none()

    async def managed_for_update(self, work_id: uuid.UUID, author_id: uuid.UUID) -> Work | None:
        result = await self.session.scalars(
            select(Work).where(Work.id == work_id, Work.author_id == author_id).with_for_update(of=Work)
        )
        return result.one_or_none()

    async def owned_draft(self, work_id: uuid.UUID, author_id: uuid.UUID) -> Work | None:
        result = await self.session.scalars(
            select(Work)
            .where(Work.id == work_id, Work.author_id == author_id)
            .options(selectinload(Work.chapters))
        )
        return result.one_or_none()

    async def slug_taken(self, slug: str) -> bool:
        return await self.session.scalar(select(Work.id).where(Work.slug == slug)) is not None

    async def category(self, category_id: str) -> Category | None:
        return await self.session.get(Category, category_id)

    async def category_for(self, work: Work) -> Category | None:
        return await self.session.get(Category, work.category_id) if work.category_id else None

    async def tags_for(self, work_id: uuid.UUID) -> list[str]:
        result = await self.session.scalars(
            select(Tag.name).join(WorkTag).where(WorkTag.work_id == work_id).order_by(Tag.name)
        )
        return list(result.all())

    async def chapters_of(self, work_id: uuid.UUID) -> list[Chapter]:
        result = await self.session.scalars(
            select(Chapter).where(Chapter.work_id == work_id).order_by(Chapter.position)
        )
        return list(result.all())

    async def tags_named(self, names: list[str]) -> list[Tag]:
        """The tags with these names, creating the missing ones. Safe when two authors add one at once."""
        if not names:
            return []
        await self.session.execute(
            insert(Tag)
            .values([{"id": uuid.uuid4(), "name": name} for name in names])
            .on_conflict_do_nothing(index_elements=[Tag.name])
        )
        result = await self.session.scalars(select(Tag).where(Tag.name.in_(names)).order_by(Tag.name))
        return list(result.all())

    async def characters_of(self, work_id: uuid.UUID) -> list[BookCharacter]:
        result = await self.session.scalars(
            select(BookCharacter)
            .where(BookCharacter.work_id == work_id)
            .order_by(BookCharacter.created_at, BookCharacter.id)
        )
        return list(result.all())

    async def links_of(self, work_id: uuid.UUID) -> list[CharacterLink]:
        result = await self.session.scalars(
            select(CharacterLink).where(CharacterLink.work_id == work_id).order_by(CharacterLink.relation)
        )
        return list(result.all())

    def add_character(self, character: BookCharacter) -> None:
        self.session.add(character)

    async def delete_character(self, character: BookCharacter) -> None:
        await self.session.delete(character)

    def add_link(self, link: CharacterLink) -> None:
        self.session.add(link)

    async def delete_link(self, link: CharacterLink) -> None:
        await self.session.delete(link)

    async def outline_of(self, work_id: uuid.UUID) -> list[OutlineNode]:
        result = await self.session.scalars(
            select(OutlineNode)
            .where(OutlineNode.work_id == work_id)
            .order_by(OutlineNode.position, OutlineNode.created_at, OutlineNode.id)
        )
        return list(result.all())

    def add_outline_node(self, node: OutlineNode) -> None:
        self.session.add(node)

    async def delete_outline_node(self, node: OutlineNode) -> None:
        await self.session.delete(node)

    async def notes_of(self, author_id: uuid.UUID) -> list[Note]:
        result = await self.session.scalars(
            select(Note)
            .where(Note.author_id == author_id)
            .order_by(Note.pinned.desc(), Note.updated_at.desc(), Note.id)
        )
        return list(result.all())

    async def note_count(self, author_id: uuid.UUID) -> int:
        statement = select(func.count()).select_from(Note).where(Note.author_id == author_id)
        return await self.session.scalar(statement) or 0

    async def note_of(self, note_id: uuid.UUID, author_id: uuid.UUID) -> Note | None:
        result = await self.session.scalars(
            select(Note).where(Note.id == note_id, Note.author_id == author_id)
        )
        return result.one_or_none()

    def add_note(self, note: Note) -> None:
        self.session.add(note)

    async def delete_note(self, note: Note) -> None:
        await self.session.delete(note)

    def add_chapter(self, chapter: Chapter) -> None:
        self.session.add(chapter)

    async def delete_chapter(self, chapter: Chapter) -> None:
        await self.session.delete(chapter)

    async def pinned_count(self, author_id: uuid.UUID) -> int:
        count = await self.session.scalar(
            select(func.count())
            .select_from(Work)
            .where(Work.author_id == author_id, Work.pinned_at.is_not(None))
        )
        return count or 0
