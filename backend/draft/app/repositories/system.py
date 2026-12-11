import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, delete, func, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.domain.enums import JobStatus, UserStatus, WorkStatus
from app.models import (
    Announcement,
    AuditEntry,
    Comment,
    Job,
    Media,
    Notification,
    Profile,
    SiteSettings,
    User,
    Work,
    WorkDailyViews,
)  # fmt: skip

KYIV = "Europe/Kyiv"


class SystemRepository:
    def __init__(self, db: Session):
        self.db = db

    def _page(self, query, order, limit: int, offset: int):
        total = self.db.scalar(select(func.count()).select_from(query.subquery())) or 0
        return list(self.db.scalars(query.order_by(order).limit(limit).offset(offset)).unique()), total

    # Jobs

    def add_job(
        self, kind: str, payload: dict, dedupe_key: str, run_after: datetime | None
    ) -> uuid.UUID | None:
        """Returns None when the same job has already been requested."""
        values: dict = {"kind": kind, "payload": payload, "dedupe_key": dedupe_key}
        if run_after:
            values["run_after"] = run_after
        return self.db.scalar(insert(Job).values(**values).on_conflict_do_nothing().returning(Job.id))

    @staticmethod
    def _claimable(now: datetime, stale_after: timedelta):
        """Due, and either waiting or left running by a worker that crashed."""
        abandoned = and_(Job.status == JobStatus.RUNNING, Job.started_at < now - stale_after)
        return and_(Job.run_after <= now, or_(Job.status == JobStatus.PENDING, abandoned))

    def claim_job(self, job_id: uuid.UUID, now: datetime, stale_after: timedelta) -> Job | None:
        """Only one worker gets the job."""
        claimed = self.db.scalar(
            update(Job)
            .where(Job.id == job_id, self._claimable(now, stale_after))
            .values(status=JobStatus.RUNNING, started_at=now, attempts=Job.attempts + 1)
            .returning(Job.id)
        )
        return self.db.get(Job, claimed, populate_existing=True) if claimed else None

    def due_jobs(self, now: datetime, stale_after: timedelta, limit: int = 500) -> list[uuid.UUID]:
        query = select(Job.id).where(self._claimable(now, stale_after))
        return list(self.db.scalars(query.order_by(Job.run_after).limit(limit)))

    def jobs(self, status: str | None, kind: str | None, limit: int, offset: int) -> tuple[list[Job], int]:
        query = select(Job)
        if status:
            query = query.where(Job.status == status)
        if kind:
            query = query.where(Job.kind == kind)
        return self._page(query, Job.created_at.desc(), limit, offset)

    def job_counts(self) -> dict[str, int]:
        counts = {s: n for s, n in self.db.execute(select(Job.status, func.count()).group_by(Job.status))}
        return {s.value: counts.get(s.value, 0) for s in JobStatus}

    def delete_finished_jobs(self, before: datetime) -> int:
        done = and_(Job.status == JobStatus.SUCCEEDED, Job.finished_at < before)
        return self.db.execute(delete(Job).where(done)).rowcount

    # Notifications

    def notify(self, user_ids: list[uuid.UUID], values: dict) -> list[tuple[uuid.UUID, uuid.UUID]]:
        """One notification per user; a repeated dedupe key is ignored. Returns (notification, user) pairs
        for the new ones."""
        if not user_ids:
            return []
        query = insert(Notification).values([{**values, "user_id": u} for u in user_ids])
        rows = self.db.execute(
            query.on_conflict_do_nothing().returning(Notification.id, Notification.user_id)
        )
        return [(i, u) for i, u in rows]

    def notifications(self, user_id: uuid.UUID, limit: int, offset: int) -> tuple[list[Notification], int]:
        query = select(Notification).where(Notification.user_id == user_id)
        return self._page(query, Notification.created_at.desc(), limit, offset)

    def unread(self, user_id: uuid.UUID) -> int:
        query = select(func.count()).select_from(Notification)
        return (
            self.db.scalar(query.where(Notification.user_id == user_id, Notification.read_at.is_(None))) or 0
        )

    def mark_read(self, user_id: uuid.UUID, ids: list[uuid.UUID] | None) -> None:
        query = update(Notification).where(Notification.user_id == user_id, Notification.read_at.is_(None))
        if ids is not None:
            query = query.where(Notification.id.in_(ids))
        self.db.execute(query.values(read_at=func.now()))

    def announcements(self, limit: int, offset: int) -> tuple[list[Announcement], int]:
        return self._page(select(Announcement), Announcement.created_at.desc(), limit, offset)

    def active_user_ids(self) -> list[uuid.UUID]:
        return list(self.db.scalars(select(User.id).where(User.status == UserStatus.ACTIVE)))

    # Media, settings, audit

    def media(self, status: str | None, limit: int, offset: int) -> tuple[list[tuple[Media, str, int]], int]:
        """Files with their owner's alias and the number of places each is used in."""
        covers = select(func.count()).select_from(Work).where(Work.cover_id == Media.id).scalar_subquery()
        photos = (
            select(func.count()).select_from(Profile).where(Profile.photo_id == Media.id).scalar_subquery()
        )
        owner = select(Profile.alias).where(Profile.user_id == Media.owner_id).scalar_subquery()
        query = select(Media, owner, covers + photos)
        counter = select(func.count()).select_from(Media)
        if status:
            query, counter = query.where(Media.status == status), counter.where(Media.status == status)
        rows = self.db.execute(query.order_by(Media.created_at.desc()).limit(limit).offset(offset))
        return [(m, alias or "", n) for m, alias, n in rows], self.db.scalar(counter) or 0

    def unused_media(self, before: datetime) -> list[Media]:
        covers = select(Work.cover_id).where(Work.cover_id.is_not(None))
        photos = select(Profile.photo_id).where(Profile.photo_id.is_not(None))
        query = select(Media).where(
            Media.created_at < before, Media.id.not_in(covers), Media.id.not_in(photos)
        )
        return list(self.db.scalars(query))

    def settings(self) -> SiteSettings:
        row = self.db.get(SiteSettings, 1)
        if row is None:
            self.db.execute(insert(SiteSettings).values(id=1, values={}).on_conflict_do_nothing())
            row = self.db.get_one(SiteSettings, 1)
        return row

    def audit(self, q: str, action: str | None, limit: int, offset: int) -> tuple[list[AuditEntry], int]:
        query = select(AuditEntry)
        if q:
            pattern = f"%{q}%"
            query = query.where(
                or_(AuditEntry.actor_label.ilike(pattern), AuditEntry.target_label.ilike(pattern))
            )
        if action:
            query = query.where(AuditEntry.action == action)
        return self._page(query, AuditEntry.id.desc(), limit, offset)

    def audit_actions(self) -> list[str]:
        return list(self.db.scalars(select(AuditEntry.action).distinct().order_by(AuditEntry.action)))

    def activity_of(self, user_id: uuid.UUID, limit: int = 30) -> list[AuditEntry]:
        mine = or_(AuditEntry.actor_id == user_id, AuditEntry.target_id == str(user_id))
        return list(
            self.db.scalars(select(AuditEntry).where(mine).order_by(AuditEntry.id.desc()).limit(limit))
        )

    # Statistics

    def add_daily_views(self, work_id: uuid.UUID, day: str, views: int) -> None:
        query = insert(WorkDailyViews).values(
            work_id=work_id, day=datetime.fromisoformat(day).date(), views=views
        )
        self.db.execute(
            query.on_conflict_do_update(
                index_elements=["work_id", "day"],
                set_={"views": WorkDailyViews.views + query.excluded["views"]},
            )
        )

    def overview(self) -> dict:
        month = datetime.now(UTC) - timedelta(days=30)
        total, active, new, suspended = self.db.execute(
            select(
                func.count(),
                func.count().filter(User.last_seen_at > month),
                func.count().filter(User.created_at > month),
                func.count().filter(User.status == UserStatus.SUSPENDED),
            )
        ).one()
        by_status = {
            s: n for s, n in self.db.execute(select(Work.status, func.count()).group_by(Work.status))
        }
        oldest = select(func.min(Work.submitted_at)).where(Work.status == WorkStatus.SUBMITTED)
        comments = select(func.count()).select_from(Comment).where(Comment.created_at > month)
        return {
            "users_total": total,
            "users_active_30d": active,
            "users_new_30d": new,
            "users_suspended": suspended,
            "works_by_status": {s.value: by_status.get(s.value, 0) for s in WorkStatus},
            "oldest_submission_at": self.db.scalar(oldest),
            "comments_30d": self.db.scalar(comments) or 0,
        }

    def daily_trend(self, days: int = 30) -> list[dict]:
        """Views, publications and registrations per Kyiv day, including days with none."""
        rows = self.db.execute(
            text("""
                with days as (
                  select (now() at time zone :tz)::date - n as day from generate_series(0, :days - 1) n
                )
                select d.day,
                  coalesce((select sum(v.views) from app.work_daily_views v where v.day = d.day), 0)::int views,
                  (select count(*) from app.works w where w.status = 'published'
                     and (w.published_at at time zone :tz)::date = d.day) as published,
                  (select count(*) from app.users u
                     where (u.created_at at time zone :tz)::date = d.day) as registered
                from days d order by d.day
            """),
            {"tz": KYIV, "days": days},
        )
        return [dict(r) for r in rows.mappings()]

    def top_works(self, days: int = 30, limit: int = 5) -> list[dict]:
        views = func.sum(WorkDailyViews.views)
        query = (
            select(Work.id, Work.title, Work.slug, views.label("views"))
            .join(WorkDailyViews, WorkDailyViews.work_id == Work.id)
            .where(WorkDailyViews.day >= func.current_date() - days)
            .group_by(Work.id)
        )
        return [dict(r) for r in self.db.execute(query.order_by(views.desc()).limit(limit)).mappings()]
