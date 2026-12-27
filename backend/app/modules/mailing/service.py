"""Service letters: the only place that writes to people's mailboxes.

A letter is a job of the queue, so it is sent after the change that caused it is saved, tried again when the
mail server is down, and visible to administrators. The queue is also the record of what was sent. Letters
that carry a secret link are asked for by `auth`, which alone makes such links.
"""

import logging
import smtplib
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Environment, Settings
from app.core.errors import Conflict
from app.infrastructure.email import Letter, send
from app.modules.jobs.models import Job, JobStatus
from app.modules.jobs.service import enqueue
from app.modules.mailing.letters import LETTERS, LetterKind, html_of, text_of
from app.modules.mailing.schemas import LetterCount, LetterRow, MailOut, TestLetterOut
from app.modules.users import service as users
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require

logger = logging.getLogger(__name__)

SEND_JOB = "mail.send"
# The job of `auth` that makes a one-time link and then sends it.
LINK_JOB = "email.link"
RECENT = 15


async def write(settings: Settings, user: User, kind: LetterKind, secret: str = "") -> str:
    """Sends one letter now. Only jobs and the test button call it: a request must not wait for mail."""
    template = LETTERS[kind]
    # After "#" the secret stays in the browser: it reaches neither server logs nor the Referer header.
    link = f"{settings.site_url.rstrip('/')}{template.path}" + (f"#{secret}" if secret else "")
    alias = user.profile.alias
    letter = Letter(
        user.email, template.subject, text_of(template, alias, link), html_of(template, alias, link)
    )
    return await send(settings, letter)


async def request(session: AsyncSession, user_id: uuid.UUID, kind: LetterKind, *, once: bool = False) -> None:
    """Asks for a letter in the caller's transaction. `once`: at most one of this kind in a lifetime."""
    key = f"{SEND_JOB}:{kind}:{user_id}" + ("" if once else f":{uuid.uuid4().hex}")
    await enqueue(session, SEND_JOB, {"user": str(user_id), "letter": kind}, key)


async def send_job(session: AsyncSession, settings: Settings, payload: dict[str, Any]) -> str:
    user = await users.get(session, uuid.UUID(payload["user"]))
    if user is None:
        return "account is gone"
    return await write(settings, user, LetterKind(payload["letter"]))


# Administration


def _configured(settings: Settings) -> bool:
    return bool(settings.smtp_host)


async def overview(session: AsyncSession, settings: Settings, actor: User) -> MailOut:
    require(permissions_of(actor), Permission.JOBS_MANAGE)
    ours = Job.kind.in_((SEND_JOB, LINK_JOB))
    kind = func.coalesce(Job.payload["letter"].astext, Job.payload["purpose"].astext)
    # A letter that was not needed any more is a finished job, but not a letter.
    sent = await session.execute(
        select(kind, func.count())
        .where(
            ours,
            Job.status == JobStatus.SUCCEEDED,
            Job.result == "sent",
            Job.finished_at >= datetime.now(UTC) - timedelta(days=7),
        )
        .group_by(kind)
    )
    counts = {name: number for name, number in sent.tuples()}
    states = await session.execute(select(Job.status, func.count()).where(ours).group_by(Job.status))
    by_state = {name: number for name, number in states.tuples()}
    recent = await session.execute(
        select(Job, kind).where(ours).order_by(Job.created_at.desc(), Job.id).limit(RECENT)
    )
    return MailOut(
        configured=_configured(settings),
        sender=settings.mail_from,
        sent=[
            LetterCount(label=template.label, sent=counts.get(name, 0))
            for name, template in LETTERS.items()
            if name is not LetterKind.TEST
        ],
        waiting=by_state.get(JobStatus.PENDING, 0) + by_state.get(JobStatus.RUNNING, 0),
        failed=by_state.get(JobStatus.DEAD, 0),
        recent=[
            LetterRow(
                id=job.id,
                label=LETTERS[LetterKind(name)].label,
                status=JobStatus(job.status),
                attempts=job.attempts,
                created_at=job.created_at,
                finished_at=job.finished_at,
            )
            for job, name in recent.tuples()
        ],
    )


async def send_test(settings: Settings, actor: User) -> TestLetterOut:
    """To the administrator's own address, at once, so that a wrong setting is seen and not guessed."""
    require(permissions_of(actor), Permission.JOBS_MANAGE)
    if not _configured(settings) and settings.environment is Environment.PRODUCTION:
        raise Conflict("Поштовий сервер не налаштовано: заповни ESC_SMTP_HOST у .env.", "mail_off")
    try:
        await write(settings, actor, LetterKind.TEST)
    except smtplib.SMTPAuthenticationError as error:
        raise Conflict("Поштовий сервер не прийняв логін або пароль.", "mail_failed") from error
    except (smtplib.SMTPException, OSError) as error:
        logger.warning("test letter failed: %s", type(error).__name__)
        raise Conflict(
            f"Лист не надіслано: {type(error).__name__}. Перевір адресу й порт поштового сервера.",
            "mail_failed",
        ) from error
    if not _configured(settings):
        return TestLetterOut(result="Пошту не налаштовано, тож лист записано в журнал сервера.")
    return TestLetterOut(result=f"Надіслано на {actor.email}.")
