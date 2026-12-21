"""Rubrics: what the administration may add, rename, reorder and remove.

A rubric's address never changes: links lead to it, and the honours tell poetry from prose by it.
"""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Invalid, NotFound
from app.core.text import slugify
from app.modules.audit import service as audit
from app.modules.publications.models import Category, Work
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

# The honours statistics count these by name.
FIXED = frozenset({"poetry", "prose"})


async def listing(session: AsyncSession, actor: User) -> list[tuple[Category, int]]:
    """Every rubric with the number of works filed directly under it, drafts and hidden ones included."""
    require(permissions_of(actor), Permission.TAXONOMY_MANAGE)
    counts = select(Work.category_id, func.count().label("works")).group_by(Work.category_id).subquery()
    rows = await session.execute(
        select(Category, func.coalesce(counts.c.works, 0))
        .outerjoin(counts, counts.c.category_id == Category.id)
        .order_by(Category.parent_id.nulls_first(), Category.position, Category.label)
    )
    return [(category, int(works)) for category, works in rows.all()]


async def create(session: AsyncSession, actor: User, label: str, parent_id: str | None) -> Category:
    require(permissions_of(actor), Permission.TAXONOMY_MANAGE)
    if parent_id:
        parent = await session.get(Category, parent_id)
        if parent is None:
            raise Invalid("Батьківської рубрики не існує.", "category_not_found")
        if parent.parent_id:
            raise Invalid("Рубрики мають два рівні.", "too_deep")
    slug = slugify(label, "rubryka", 80)
    taken = select(Category.id).where((Category.slug == slug) | (Category.id == slug))
    if await session.scalar(taken.limit(1)) is not None:
        raise Conflict("Рубрика з такою назвою вже є.", "category_exists")
    last = await session.scalar(
        select(func.max(Category.position)).where(Category.parent_id.is_not_distinct_from(parent_id))
    )
    category = Category(
        id=slug, slug=slug, label=label, parent_id=parent_id or None, position=(last or 0) + 1
    )
    session.add(category)
    audit.record(session, actor, "category.create", "category", slug, label, parent=parent_id)
    await session.commit()
    return category


async def update(
    session: AsyncSession, actor: User, category_id: str, label: str | None, position: int | None
) -> Category:
    category = await _existing(session, actor, category_id)
    before = {"label": category.label, "position": category.position}
    if label is not None:
        category.label = label
    if position is not None:
        category.position = position
    after = {"label": category.label, "position": category.position}
    if after != before:
        audit.record(
            session, actor, "category.update", "category", category.id, category.label,
            before=before, after=after,
        )  # fmt: skip
        await session.commit()
    return category


async def remove(session: AsyncSession, actor: User, category_id: str) -> None:
    """Only an empty rubric goes, so that no work silently loses its place."""
    category = await _existing(session, actor, category_id)
    if category.slug in FIXED:
        raise Conflict("Цю рубрику використовує статистика відзнак.", "category_fixed")
    works = select(Work.id).where(Work.category_id == category.id).limit(1)
    children = select(Category.id).where(Category.parent_id == category.id).limit(1)
    if await session.scalar(works) is not None or await session.scalar(children) is not None:
        raise Conflict("Рубрика не порожня.", "category_in_use")
    audit.record(session, actor, "category.delete", "category", category.id, category.label)
    await session.delete(category)
    await session.commit()


async def _existing(session: AsyncSession, actor: User, category_id: str) -> Category:
    require(permissions_of(actor), Permission.TAXONOMY_MANAGE)
    category = await session.get(Category, category_id)
    if category is None:
        raise NotFound("Рубрику не знайдено.")
    return category
