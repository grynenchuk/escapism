"""Every query about sessions and one-time tokens. Knows no rules and never commits."""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import Session, SessionEndReason, TokenPurpose, UserToken


class AuthRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    # Sessions

    def open_session(
        self, user_id: uuid.UUID, refresh_hash: str, user_agent: str, now: datetime, expires_at: datetime
    ) -> Session:
        device = Session(
            id=uuid.uuid4(),
            user_id=user_id,
            refresh_hash=refresh_hash,
            user_agent=user_agent,
            last_seen_at=now,
            expires_at=expires_at,
        )
        self.session.add(device)
        return device

    def rotate(self, device: Session, new_hash: str, now: datetime) -> None:
        """The old token is kept for a short while, for tabs that refresh at the same moment."""
        device.previous_hash, device.refresh_hash = device.refresh_hash, new_hash
        device.rotated_at = device.last_seen_at = now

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
        reason: SessionEndReason,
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

    # One-time tokens

    def add_token(
        self, user_id: uuid.UUID, token_hash: str, purpose: TokenPurpose, expires_at: datetime
    ) -> None:
        self.session.add(
            UserToken(token_hash=token_hash, user_id=user_id, purpose=purpose, expires_at=expires_at)
        )

    async def take_token(self, token_hash: str, purpose: TokenPurpose) -> uuid.UUID | None:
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

    async def drop_tokens(self, user_id: uuid.UUID, purpose: TokenPurpose) -> None:
        await self.session.execute(
            delete(UserToken).where(UserToken.user_id == user_id, UserToken.purpose == purpose)
        )
