"""Public catalogue endpoints and a reader's private draft shelf."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status
from fastapi.responses import FileResponse

from app.api import rate_limit
from app.api.dependencies import OptionalUserDep, RedisDep, SessionDep, SettingsDep, UserDep
from app.api.schemas import Page
from app.core.errors import Invalid, NotFound
from app.modules.analytics.collect import VisitorDep, visitor_of
from app.modules.follows import service as follows
from app.modules.media.schemas import VoiceIn
from app.modules.publications import chapters, covers, marks, service, voices
from app.modules.publications.models import WorkFormat, WorkLike, WorkRepost, WorkSave
from app.modules.publications.schemas import (
    AuthorPage,
    AuthorWorkCard,
    CategoryOut,
    ChapterCreate,
    ChapterDraft,
    ChapterPage,
    ChapterUpdate,
    HomeOut,
    LikeOut,
    TinderOut,
    WorkCard,
    WorkCreate,
    WorkDraft,
    WorkMarks,
    WorkOpening,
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
    viewer: OptionalUserDep,
    q: Annotated[str, Query(max_length=100)] = "",
    category_id: Annotated[str | None, Query(max_length=90)] = None,
    format: WorkFormat | None = None,
    sort: Annotated[str, Query(pattern="^(newest|oldest|popular)$")] = "newest",
    following: bool = False,
    unliked: bool = False,
    tag: Annotated[str, Query(max_length=50)] = "",
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[AuthorWorkCard]:
    """With `following`, only works of the authors the reader follows; a visitor follows nobody. With
    `unliked`, only what the reader may still like: neither liked already nor their own."""
    if following and viewer is None:
        return Page(items=[], total=0)
    found, total = await service.catalogue(
        session,
        q=q,
        category_id=category_id,
        format=format,
        sort=sort,
        limit=limit,
        offset=offset,
        followed_by=viewer.id if following and viewer else None,
        unliked_by=viewer.id if unliked and viewer else None,
        tag=tag,
    )
    _, counts = await service.categories(session)
    return Page(items=await marks.cards(session, found, viewer, counts), total=total)


@router.get("/works/{slug}/chapters/{position}", tags=["publishing"])
async def chapter(
    slug: str,
    position: int,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    viewer: OptionalUserDep,
) -> ChapterPage:
    visitor = visitor_of(request, settings, viewer)
    return ChapterPage.of(await service.get_chapter(session, slug, position, visitor))


@router.get("/works/{slug}", tags=["publishing"])
async def work(
    slug: str,
    session: SessionDep,
    settings: SettingsDep,
    viewer: OptionalUserDep,
    visitor: VisitorDep,
    ahead: bool = False,
) -> WorkPage:
    """With `ahead` the page only prepares for a link that may be followed, so no view is counted."""
    found = await service.get_public(session, slug, None if ahead else visitor)
    like_count, liked = await marks.likes(session, found.id, viewer)
    return WorkPage.from_work(found, like_count, liked, covers.size_of(settings.media_dir, found.cover))


@router.get("/works/{slug}/opening", tags=["publishing"])
async def work_opening(slug: str, session: SessionDep) -> WorkOpening:
    return WorkOpening(text=await service.opening_of(session, slug))


@router.get("/works/{slug}/marks", tags=["publishing"])
async def work_marks(slug: str, user: UserDep, session: SessionDep) -> WorkMarks:
    return await marks.marks(session, user, slug)


@router.get("/works/{slug}/likes", tags=["publishing"])
async def work_likers(slug: str, user: UserDep, session: SessionDep) -> list[LikeOut]:
    return await marks.likers(session, user, slug)


@router.put("/works/{slug}/like", status_code=status.HTTP_204_NO_CONTENT, tags=["publishing"])
async def add_work_like(slug: str, user: UserDep, session: SessionDep, visitor: VisitorDep) -> Response:
    await marks.set_mark(session, user, slug, WorkLike, True, visitor)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/works/{slug}/like", status_code=status.HTTP_204_NO_CONTENT, tags=["publishing"])
async def remove_work_like(slug: str, user: UserDep, session: SessionDep, visitor: VisitorDep) -> Response:
    await marks.set_mark(session, user, slug, WorkLike, False, visitor)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me/tinder", tags=["publishing"])
async def tinder(user: UserDep, session: SessionDep) -> TinderOut:
    return await marks.tinder(session, user)


@router.put("/works/{slug}/tinder-like", tags=["publishing"])
async def add_tinder_like(slug: str, user: UserDep, session: SessionDep, visitor: VisitorDep) -> TinderOut:
    return await marks.tinder_like(session, user, slug, visitor)


@router.put("/works/{slug}/save", status_code=status.HTTP_204_NO_CONTENT, tags=["publishing"])
async def add_work_save(slug: str, user: UserDep, session: SessionDep, visitor: VisitorDep) -> Response:
    await marks.set_mark(session, user, slug, WorkSave, True, visitor)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/works/{slug}/save", status_code=status.HTTP_204_NO_CONTENT, tags=["publishing"])
async def remove_work_save(slug: str, user: UserDep, session: SessionDep, visitor: VisitorDep) -> Response:
    await marks.set_mark(session, user, slug, WorkSave, False, visitor)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/works/{slug}/repost", status_code=status.HTTP_204_NO_CONTENT, tags=["publishing"])
async def add_work_repost(slug: str, user: UserDep, session: SessionDep, visitor: VisitorDep) -> Response:
    await marks.set_mark(session, user, slug, WorkRepost, True, visitor)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/works/{slug}/repost", status_code=status.HTTP_204_NO_CONTENT, tags=["publishing"])
async def remove_work_repost(slug: str, user: UserDep, session: SessionDep, visitor: VisitorDep) -> Response:
    await marks.set_mark(session, user, slug, WorkRepost, False, visitor)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/authors/{slug}/reposts", tags=["publishing"])
async def author_reposts(
    slug: str,
    session: SessionDep,
    viewer: OptionalUserDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[AuthorWorkCard]:
    """Works by others that the person shares on their page."""
    found, total = await service.reposts(session, slug, limit, offset)
    return Page(items=await marks.cards(session, found, viewer), total=total)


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
    from app.modules.users import service as users

    post_count, following_count = await profile_stats(session, profile.user_id)
    return AuthorPage(
        alias=profile.alias,
        slug=profile.slug,
        appearance=public_appearance(profile.appearance, profile.premium_until),
        followers=followers,
        following=following,
        bio=profile.bio,
        social_url=profile.social_url,
        following_count=following_count,
        post_count=post_count,
        mine=viewer is not None and viewer.id == profile.user_id,
        online=await users.is_online(session, profile.user_id),
        categories=[CategoryOut.of(category, works) for category, works in rubrics],
        works=Page(items=await marks.cards(session, found, viewer), total=total),
        repost_count=await service.count_reposts(session, profile.user_id),
    )


@router.get("/me/shelf", tags=["publishing"])
async def shelf(
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[AuthorWorkCard]:
    """Works the reader saved. Private: nobody else can ask for them."""
    found, total = await service.saved(session, user.id, limit, offset)
    return Page(items=await marks.cards(session, found, user), total=total)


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
            tags=body.tags,
            feedback_wanted=body.feedback_wanted,
            edition=body.edition.model_dump() if body.edition else None,
            frame=body.frame,
            align=body.align,
            line_align=body.line_align,
        )
    )


@router.post("/manage/works/{work_id}/publish", tags=["publishing"])
async def publish_draft(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await service.publish_draft(session, user, work_id))


@router.post("/manage/works/{work_id}/unpublish", tags=["publishing"])
async def unpublish_draft(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await service.unpublish_draft(session, user, work_id))


@router.delete("/manage/works/{work_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["publishing"])
async def delete_draft(
    work_id: uuid.UUID, user: UserDep, session: SessionDep, settings: SettingsDep
) -> Response:
    covers.discard(settings.media_dir, [await service.delete_draft(session, user, work_id)])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me/works/{work_id}/chapters", tags=["publishing"])
async def my_chapters(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> list[ChapterDraft]:
    return [ChapterDraft.of(item) for item in await chapters.listing(session, user, work_id)]


@router.post("/manage/works/{work_id}/chapters", status_code=status.HTTP_201_CREATED, tags=["publishing"])
async def create_chapter(
    work_id: uuid.UUID, body: ChapterCreate, user: UserDep, session: SessionDep
) -> ChapterDraft:
    return ChapterDraft.of(await chapters.create(session, user, work_id, body.title))


@router.patch("/manage/works/{work_id}/chapters/{chapter_id}", tags=["publishing"])
async def update_chapter(
    work_id: uuid.UUID, chapter_id: uuid.UUID, body: ChapterUpdate, user: UserDep, session: SessionDep
) -> ChapterDraft:
    return ChapterDraft.of(
        await chapters.update(session, user, work_id, chapter_id, title=body.title, body=body.body)
    )


@router.post("/manage/works/{work_id}/chapters/{chapter_id}/publish", tags=["publishing"])
async def publish_chapter(
    work_id: uuid.UUID, chapter_id: uuid.UUID, user: UserDep, session: SessionDep
) -> ChapterDraft:
    return ChapterDraft.of(await chapters.set_published(session, user, work_id, chapter_id, True))


@router.post("/manage/works/{work_id}/chapters/{chapter_id}/unpublish", tags=["publishing"])
async def unpublish_chapter(
    work_id: uuid.UUID, chapter_id: uuid.UUID, user: UserDep, session: SessionDep
) -> ChapterDraft:
    return ChapterDraft.of(await chapters.set_published(session, user, work_id, chapter_id, False))


@router.delete(
    "/manage/works/{work_id}/chapters/{chapter_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["publishing"],
)
async def delete_chapter(
    work_id: uuid.UUID, chapter_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    await chapters.delete(session, user, work_id, chapter_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _read_upload(request: Request) -> bytes:
    """The body as it is, stopping as soon as it is larger than allowed."""
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > covers.MAX_BYTES:
            raise Invalid("Файл більший за 8 МБ.", "file_too_large")
    return bytes(data)


@router.put(
    "/manage/works/{work_id}/cover",
    tags=["publishing"],
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                kind: {"schema": {"type": "string", "format": "binary"}}
                for kind in ("image/jpeg", "image/png", "image/webp")
            },
        }
    },
)
async def put_cover(
    work_id: uuid.UUID,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
    redis: RedisDep,
) -> WorkDraft:
    await rate_limit.check(redis, "upload", rate_limit.client_address(request), str(user.id))
    data = await _read_upload(request)
    return WorkDraft.of(await covers.put(session, user, work_id, data, settings.media_dir))


@router.delete("/manage/works/{work_id}/cover", tags=["publishing"])
async def delete_cover(
    work_id: uuid.UUID, user: UserDep, session: SessionDep, settings: SettingsDep
) -> WorkDraft:
    return WorkDraft.of(await covers.remove(session, user, work_id, settings.media_dir))


@router.put("/manage/works/{work_id}/voice", tags=["publishing"])
async def put_voice(work_id: uuid.UUID, body: VoiceIn, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await voices.set_voice(session, user, work_id, body))


@router.delete("/manage/works/{work_id}/voice", tags=["publishing"])
async def delete_voice(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await voices.set_voice(session, user, work_id, None))


# Served next to the API, not under it: these are files of the site.
files = APIRouter(include_in_schema=False)


@files.get("/media/covers/{name}")
async def cover_file(name: str, settings: SettingsDep) -> FileResponse:
    path = covers.path_of(settings.media_dir, name)
    if not path.is_file():
        raise NotFound("Зображення не знайдено.")
    # A new picture gets a new name, so this one never changes.
    return FileResponse(
        path, media_type="image/webp", headers={"Cache-Control": "public, max-age=31536000, immutable"}
    )


@router.put("/manage/works/{work_id}/pin", tags=["publishing"])
async def pin_work(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await service.set_pinned(session, user, work_id, True))


@router.delete("/manage/works/{work_id}/pin", tags=["publishing"])
async def unpin_work(work_id: uuid.UUID, user: UserDep, session: SessionDep) -> WorkDraft:
    return WorkDraft.of(await service.set_pinned(session, user, work_id, False))
