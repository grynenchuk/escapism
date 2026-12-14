"""What each kind of job does. Each phase registers its own."""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.modules.auth import service as auth
from app.modules.auth.models import TokenPurpose
from app.modules.jobs.service import Handler


async def email_link(session: AsyncSession, payload: dict[str, Any]) -> str:
    return await auth.send_link(
        session, get_settings(), uuid.UUID(payload["user"]), TokenPurpose(payload["purpose"])
    )


HANDLERS: dict[str, Handler] = {auth.EMAIL_LINK_JOB: email_link}
