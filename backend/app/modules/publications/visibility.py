"""Which works the public may see. Other modules import this rule instead of a repository."""

from sqlalchemy import and_
from sqlalchemy.sql.elements import ColumnElement

from app.modules.publications.models import Work, WorkStatus
from app.modules.users.models import Profile, User, UserStatus


def public_work_filter() -> ColumnElement[bool]:
    return and_(
        Work.status == WorkStatus.PUBLISHED,
        Work.hidden_at.is_(None),
        Profile.is_public.is_(True),
        User.status == UserStatus.ACTIVE,
    )
