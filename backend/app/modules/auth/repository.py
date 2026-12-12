import uuid
from collections.abc import Sequence

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import Session, UserToken


class AuthRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    def add(self, item: Session | UserToken) -> None:
        self.session.add(item)

    async def live_session(self, session_id: uuid.UUID) -> Session | None:
        found: Session | None = await self.session.scalar(
            select(Session).where(
                Session.id == session_id, Session.revoked_at.is_(None), Session.expires_at > func.now()
            )
        )
        return found

    async def by_refresh(self, token_hash: str) -> Session | None:
        """Locked: two requests with the same token are answered one after the other."""
        found: Session | None = await self.session.scalar(
            select(Session).where(Session.refresh_hash == token_hash).with_for_update()
        )
        return found

    async def by_previous(self, token_hash: str) -> Session | None:
        found: Session | None = await self.session.scalar(
            select(Session).where(Session.previous_hash == token_hash).with_for_update()
        )
        return found

    async def sessions_of(self, user_id: uuid.UUID) -> Sequence[Session]:
        found = await self.session.scalars(
            select(Session)
            .where(Session.user_id == user_id, Session.revoked_at.is_(None), Session.expires_at > func.now())
            .order_by(Session.last_seen_at.desc())
        )
        return found.all()

    async def revoke(
        self,
        user_id: uuid.UUID,
        reason: str,
        session_id: uuid.UUID | None = None,
        keep: uuid.UUID | None = None,
    ) -> int:
        """One session, or all of a user's sessions except `keep`."""
        query = update(Session).where(Session.user_id == user_id, Session.revoked_at.is_(None))
        if session_id:
            query = query.where(Session.id == session_id)
        if keep:
            query = query.where(Session.id != keep)
        result = await self.session.execute(
            query.values(revoked_at=func.now(), revoked_reason=reason)
            .returning(Session.id)
            .execution_options(synchronize_session=False)
        )
        return len(result.all())

    async def take_token(self, token_hash: str, purpose: str) -> uuid.UUID | None:
        """Deletes the token and returns its user: a link works once, even if opened twice at once."""
        return await self.session.scalar(
            delete(UserToken)
            .where(
                UserToken.token_hash == token_hash,
                UserToken.purpose == purpose,
                UserToken.expires_at > func.now(),
            )
            .returning(UserToken.user_id)
        )

    async def drop_tokens(self, user_id: uuid.UUID, purpose: str) -> None:
        await self.session.execute(
            delete(UserToken).where(UserToken.user_id == user_id, UserToken.purpose == purpose)
        )
