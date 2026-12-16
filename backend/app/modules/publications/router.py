"""Public catalogue endpoints and a reader's private draft shelf."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import OptionalUserDep, SessionDep, UserDep
from app.api.schemas import Page
from app.modules.follows import service as follows
from app.modules.publications import service
from app.modules.publications.models import WorkFormat
from app.modules.publications.schemas import (
    AuthorPage,
    CategoryOut,
    ChapterPage,
    HomeOut,
    WorkCard,
    WorkCreate,
    WorkDraft,
    WorkPage,
    WorkUpdate,
)
from app.modules.users.appearance import public_appearance

router = APIRouter()


@router.get("/home", tags=["publishing"])
async def home(session: SessionDep) -> HomeOut:
    works, categories, counts = await service.home(session)
    return HomeOut(
        latest=[WorkCard.of(work, counts.get(work.category_id or "", 0)) for work in works],
        categories=[CategoryOut.of(category, counts.get(category.id, 0)) for category in categories],
    )


@router.get("/categories", tags=["publishing"])
async def categories(session: SessionDep) -> list[CategoryOut]:
    rows, counts = await service.categories(session)
    return [CategoryOut.of(row, counts.get(row.id, 0)) for row in rows]


@router.get("/works", tags=["publishing"])
async def works(
    session: SessionDep,
    q: Annotated[str, Query(max_length=100)] = "",
    category_id: Annotated[str | None, Query(max_length=90)] = None,
    format: WorkFormat | None = None,
    sort: Annotated[str, Query(pattern="^(newest|oldest)$")] = "newest",
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[WorkCard]:
    found, total = await service.catalogue(
        session, q=q, category_id=category_id, format=format, sort=sort, limit=limit, offset=offset
    )
    _, counts = await service.categories(session)
    return Page(
        items=[WorkCard.of(work, counts.get(work.category_id or "", 0)) for work in found], total=total
    )


@router.get("/works/{slug}/chapters/{position}", tags=["publishing"])
async def chapter(slug: str, position: int, session: SessionDep) -> ChapterPage:
    return ChapterPage.of(await service.get_chapter(session, slug, position))


@router.get("/works/{slug}", tags=["publishing"])
async def work(slug: str, session: SessionDep) -> WorkPage:
    return WorkPage.from_work(await service.get_public(session, slug))


@router.get("/authors/{slug}", tags=["publishing"])
async def author(
    slug: str,
    session: SessionDep,
    viewer: OptionalUserDep,
    q: Annotated[str, Query(max_length=100)] = "",
    category_id: Annotated[str | None, Query(max_length=90)] = None,
    sort: Annotated[str, Query(pattern="^(newest|oldest)$")] = "newest",
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AuthorPage:
    profile = await service.author(session, slug)
    followers, following = await follows.stats(session, profile.user_id, viewer)
    rubrics = await service.author_categories(session, profile.user_id)
    found, total = await service.catalogue(
        session,
        q=q,
        category_id=category_id,
        format=None,
        sort=sort,
        limit=limit,
        offset=offset,
        author_id=profile.user_id,
    )
    from app.modules.social.service import profile_stats

    post_count, following_count = await profile_stats(session, profile.user_id)
    return AuthorPage(
        alias=profile.alias,
        slug=profile.slug,
        appearance=public_appearance(profile.appearance),
        followers=followers,
        following=following,
        bio=profile.bio,
        following_count=following_count,
        post_count=post_count,
        mine=viewer is not None and viewer.id == profile.user_id,
        categories=[CategoryOut.of(category, works) for category, works in rubrics],
        works=Page(items=[WorkCard.of(item) for item in found], total=total),
    )


@router.get("/me/works", tags=["publishing"])
async def drafts(user: UserDep, session: SessionDep) -> list[WorkDraft]:
    return [WorkDraft.of(item) for item in await service.drafts(session, user)]


@router.get("/me/works/{work_id}", tags=["publishing"])
async def draft(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await service.get_draft(session, user, work_id))


@router.post("/me/works", status_code=status.HTTP_201_CREATED, tags=["publishing"])
async def create_draft(body: WorkCreate, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await service.create_draft(session, user, body.format, body.title))


@router.patch("/manage/works/{work_id}", tags=["publishing"])
async def update_draft(work_id: uuid.UUID, body: WorkUpdate, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(
        await service.update_draft(
            session,
            user,
            work_id,
            title=body.title,
            summary=body.summary,
            body=body.body,
            category_id=body.category_id,
        )
    )


@router.post("/manage/works/{work_id}/publish", tags=["publishing"])
async def publish_draft(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await service.publish_draft(session, user, work_id))


@router.post("/manage/works/{work_id}/unpublish", tags=["publishing"])
async def unpublish_draft(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await service.unpublish_draft(session, user, work_id))


@router.delete("/manage/works/{work_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["publishing"])
async def delete_draft(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await service.delete_draft(session, user, work_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
