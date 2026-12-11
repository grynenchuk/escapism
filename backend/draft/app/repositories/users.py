import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.domain.enums import UserStatus
from app.models import Profile, User, UserRole, UserSession, UserToken


class UserRepository:
    def __init__(self, db: Session):
        self.db = db

    def get(self, user_id: uuid.UUID) -> User | None:
        return self.db.get(User, user_id)

    def by_email(self, email: str) -> User | None:
        return self.db.scalar(select(User).where(func.lower(User.email) == email.strip().lower()))

    def by_google_sub(self, sub: str) -> User | None:
        return self.db.scalar(select(User).where(User.google_sub == sub))

    def slug_taken(self, slug: str, except_user: uuid.UUID | None = None) -> bool:
        query = select(Profile.user_id).where(Profile.slug == slug)
        if except_user:
            query = query.where(Profile.user_id != except_user)
        return self.db.scalar(query) is not None

    def count_with_role(self, role: str) -> int:
        return self.db.scalar(select(func.count()).select_from(UserRole).where(UserRole.role == role)) or 0

    def ids_with_roles(self, roles: Sequence[str]) -> list[uuid.UUID]:
        query = select(UserRole.user_id).join(User, User.id == UserRole.user_id)
        active = query.where(UserRole.role.in_(roles), User.status == UserStatus.ACTIVE)
        return list(self.db.scalars(active.distinct()))

    def search(
        self, q: str, role: str | None, status: str | None, sort: str, limit: int, offset: int
    ) -> tuple[list[User], int]:
        query = select(User).join(Profile)
        if q:
            pattern = f"%{q}%"
            query = query.where(
                or_(User.email.ilike(pattern), Profile.alias.ilike(pattern), Profile.name.ilike(pattern))
            )
        if role:
            query = query.where(User.role_rows.any(UserRole.role == role))
        if status:
            query = query.where(User.status == status)
        total = (
            self.db.scalar(select(func.count()).select_from(query.with_only_columns(User.id).subquery())) or 0
        )
        order = {
            "newest": User.created_at.desc(),
            "oldest": User.created_at.asc(),
            "active": User.last_seen_at.desc().nulls_last(),
            "alias": Profile.alias.asc(),
        }[sort]
        return list(
            self.db.scalars(query.order_by(order, User.id).limit(limit).offset(offset)).unique()
        ), total

    # Sessions

    def session_by_hash(self, token_hash: str) -> UserSession | None:
        return self.db.scalar(
            select(UserSession).where(
                UserSession.token_hash == token_hash, UserSession.expires_at > datetime.now(UTC)
            )
        )

    def sessions(self, user_id: uuid.UUID) -> list[UserSession]:
        return list(
            self.db.scalars(
                select(UserSession)
                .where(UserSession.user_id == user_id, UserSession.expires_at > datetime.now(UTC))
                .order_by(UserSession.last_seen_at.desc())
            ).unique()
        )

    def delete_sessions(self, user_id: uuid.UUID, keep: uuid.UUID | None = None) -> None:
        query = delete(UserSession).where(UserSession.user_id == user_id)
        if keep:
            query = query.where(UserSession.id != keep)
        self.db.execute(query)

    def delete_expired(self) -> int:
        now = datetime.now(UTC)
        sessions = self.db.execute(delete(UserSession).where(UserSession.expires_at < now)).rowcount
        tokens = self.db.execute(delete(UserToken).where(UserToken.expires_at < now)).rowcount
        return sessions + tokens

    def touch(self, session: UserSession) -> None:
        now = datetime.now(UTC)
        self.db.execute(update(UserSession).where(UserSession.id == session.id).values(last_seen_at=now))
        self.db.execute(
            update(User)
            .where(User.id == session.user_id)
            .values(last_seen_at=now, updated_at=User.updated_at)
        )

    def take_token(self, token_hash: str, purpose: str) -> uuid.UUID | None:
        """Deletes the token and returns its user: a link works once even if opened twice at the same time."""
        return self.db.scalar(
            delete(UserToken)
            .where(
                UserToken.token_hash == token_hash,
                UserToken.purpose == purpose,
                UserToken.expires_at > datetime.now(UTC),
            )
            .returning(UserToken.user_id)
        )
