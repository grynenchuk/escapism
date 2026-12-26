import uuid
from dataclasses import asdict
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, status
from fastapi.responses import FileResponse

from app.api.dependencies import DatabaseDep, DispatchDep, RedisDep, SessionDep, SettingsDep, UserDep
from app.api.schemas import Page
from app.modules.admin import schemas, service
from app.modules.audit import service as audit
from app.modules.jobs import service as jobs
from app.modules.publications import moderation as works_moderation
from app.modules.publications import taxonomy
from app.modules.publications.models import Category, WorkFormat
from app.modules.social import moderation as posts_moderation
from app.modules.system import backups, errorlog
from app.modules.users.permissions import Permission, permissions_of, require

router = APIRouter(prefix="/admin", tags=["administration"])

NO_CONTENT = status.HTTP_204_NO_CONTENT
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]
Search = Annotated[str, Query(max_length=100)]


# Works


@router.get("/works")
async def works(
    actor: UserDep,
    session: SessionDep,
    q: Search = "",
    state: schemas.WorkState | None = None,
    category_id: Annotated[str | None, Query(max_length=90)] = None,
    format: WorkFormat | None = None,
    author_id: uuid.UUID | None = None,
    created_from: date | None = None,
    created_to: date | None = None,
    sort: schemas.AdminWorkSort = "newest",
    limit: Limit = 25,
    offset: Offset = 0,
) -> Page[schemas.AdminWork]:
    items, total = await service.works(
        session,
        actor,
        q=q.strip(),
        status=state,
        category_id=category_id,
        format=format,
        author_id=author_id,
        created_from=created_from,
        created_to=created_to,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    return Page(items=items, total=total)


@router.get("/works/{work_id}")
async def work(work_id: uuid.UUID, actor: UserDep, session: SessionDep) -> schemas.WorkCardAdmin:
    return await service.work(session, actor, work_id)


@router.put("/works/{work_id}/hidden", status_code=NO_CONTENT)
async def hide_work(work_id: uuid.UUID, body: schemas.Reason, actor: UserDep, session: SessionDep) -> None:
    """The work leaves every public page at once, whatever its author does next."""
    await works_moderation.hide(session, actor, work_id, body.reason)


@router.delete("/works/{work_id}/hidden", status_code=NO_CONTENT)
async def restore_work(work_id: uuid.UUID, actor: UserDep, session: SessionDep) -> None:
    await works_moderation.restore(session, actor, work_id)


@router.put("/works/{work_id}/category", status_code=NO_CONTENT)
async def set_work_category(
    work_id: uuid.UUID, body: schemas.CategoryChange, actor: UserDep, session: SessionDep
) -> None:
    await works_moderation.set_category(session, actor, work_id, body.category_id)


# Posts and replies


@router.get("/posts")
async def posts(
    actor: UserDep,
    session: SessionDep,
    q: Search = "",
    kind: schemas.PostType | None = None,
    hidden: bool | None = None,
    user_id: uuid.UUID | None = None,
    work_id: uuid.UUID | None = None,
    limit: Limit = 25,
    offset: Offset = 0,
) -> Page[schemas.AdminPost]:
    found, total = await posts_moderation.listing(
        session,
        actor,
        q=q.strip(),
        kind=kind,
        hidden=hidden,
        user_id=user_id,
        work_id=work_id,
        limit=limit,
        offset=offset,
    )
    return Page(items=[schemas.AdminPost.of(post) for post in found], total=total)


@router.put("/posts/{post_id}/hidden", status_code=NO_CONTENT)
async def hide_post(post_id: uuid.UUID, body: schemas.Reason, actor: UserDep, session: SessionDep) -> None:
    await posts_moderation.hide(session, actor, post_id, body.reason)


@router.delete("/posts/{post_id}/hidden", status_code=NO_CONTENT)
async def restore_post(post_id: uuid.UUID, actor: UserDep, session: SessionDep) -> None:
    await posts_moderation.restore(session, actor, post_id)


# Rubrics


def _category(category: Category, works: int) -> schemas.AdminCategory:
    return schemas.AdminCategory(
        id=category.id,
        label=category.label,
        parent_id=category.parent_id,
        position=category.position,
        works=works,
        fixed=category.slug in taxonomy.FIXED,
    )


@router.get("/categories")
async def categories(actor: UserDep, session: SessionDep) -> list[schemas.AdminCategory]:
    return [_category(row, works) for row, works in await taxonomy.listing(session, actor)]


@router.post("/categories", status_code=status.HTTP_201_CREATED)
async def create_category(
    body: schemas.NewCategory, actor: UserDep, session: SessionDep
) -> schemas.AdminCategory:
    return _category(await taxonomy.create(session, actor, body.label, body.parent_id), 0)


@router.patch("/categories/{category_id}", status_code=NO_CONTENT)
async def update_category(
    category_id: str, body: schemas.CategoryUpdate, actor: UserDep, session: SessionDep
) -> None:
    await taxonomy.update(session, actor, category_id, body.label, body.position)


@router.delete("/categories/{category_id}", status_code=NO_CONTENT)
async def delete_category(category_id: str, actor: UserDep, session: SessionDep) -> None:
    await taxonomy.remove(session, actor, category_id)


# Accounts


@router.get("/users/{user_id}/activity")
async def user_activity(user_id: uuid.UUID, actor: UserDep, session: SessionDep) -> schemas.UserActivity:
    return await service.user_activity(session, actor, user_id)


# Copies of the database


def _may_back_up(actor: UserDep) -> None:
    require(permissions_of(actor), Permission.BACKUPS_MANAGE)


@router.get("/backups")
async def list_backups(actor: UserDep, settings: SettingsDep) -> list[schemas.BackupRow]:
    _may_back_up(actor)
    return [schemas.BackupRow(**asdict(row)) for row in backups.listed(settings.backup_dir)]


@router.post("/backups", status_code=status.HTTP_201_CREATED)
async def create_backup(actor: UserDep, session: SessionDep, settings: SettingsDep) -> schemas.BackupRow:
    _may_back_up(actor)
    made = await backups.create(settings.database_url, settings.backup_dir)
    audit.record(session, actor, "backup.create", "backup", actor.id, made.name)
    await session.commit()
    return schemas.BackupRow(**asdict(made))


@router.get("/backups/{name}", response_class=FileResponse)
async def download_backup(
    name: str, actor: UserDep, session: SessionDep, settings: SettingsDep
) -> FileResponse:
    _may_back_up(actor)
    path = backups.path_of(settings.backup_dir, name)
    audit.record(session, actor, "backup.download", "backup", actor.id, name)
    await session.commit()
    return FileResponse(path, media_type="application/octet-stream", filename=name)


@router.delete("/backups/{name}", status_code=NO_CONTENT)
async def delete_backup(name: str, actor: UserDep, session: SessionDep, settings: SettingsDep) -> None:
    _may_back_up(actor)
    backups.remove(settings.backup_dir, name)
    audit.record(session, actor, "backup.delete", "backup", actor.id, name)
    await session.commit()


# The system


@router.get("/system")
async def system(
    actor: UserDep, session: SessionDep, database: DatabaseDep, redis: RedisDep, settings: SettingsDep
) -> schemas.System:
    return await service.system_state(session, actor, database, redis, settings.media_dir)


@router.delete("/system/errors", status_code=NO_CONTENT)
async def clear_server_errors(actor: UserDep, redis: RedisDep) -> None:
    require(permissions_of(actor), Permission.JOBS_MANAGE)
    await errorlog.clear(redis)


@router.post("/jobs/{job_id}/retry", status_code=NO_CONTENT)
async def retry_job(job_id: uuid.UUID, actor: UserDep, session: SessionDep, dispatch: DispatchDep) -> None:
    require(permissions_of(actor), Permission.JOBS_MANAGE)
    await jobs.revive(session, dispatch, actor, job_id)
