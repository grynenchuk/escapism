"""Sending letters. Without an SMTP host nothing is sent: development logs the letter, tests keep it."""

import asyncio
import logging
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr

from app.core.config import Environment, Settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Letter:
    to: str
    subject: str
    body: str
    html: str = ""


# Letters "sent" while testing, newest last.
OUTBOX: list[Letter] = []


def _connect(settings: Settings) -> smtplib.SMTP:
    """Port 465 speaks TLS from the first byte; the others switch to it. The server must prove its name:
    letters carry links that open accounts."""
    context = ssl.create_default_context()
    if settings.smtp_port == 465:
        return smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=20, context=context)
    smtp = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20)
    if settings.smtp_starttls:
        smtp.starttls(context=context)
    return smtp


async def send(settings: Settings, letter: Letter) -> str:
    """Returns a short note for the job's result."""
    if not settings.smtp_host:
        if settings.environment is Environment.TEST:
            OUTBOX.append(letter)
            return "kept for tests"
        if settings.environment is Environment.DEVELOPMENT:
            data = {"to": letter.to, "subject": letter.subject, "body": letter.body}
            logger.info("letter not sent: no SMTP host", extra={"data": data})
            return "written to the log"
        # In production the letter may carry a secret link, so it never reaches the log. Failing keeps the job
        # visible to administrators and lets it run again once SMTP is configured.
        raise RuntimeError("SMTP is not configured")

    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = settings.mail_from, letter.to, letter.subject
    message["Date"] = formatdate()
    message["Message-ID"] = make_msgid(domain=parseaddr(settings.mail_from)[1].rpartition("@")[2] or None)
    # Asks holiday replies and the like to stay silent.
    message["Auto-Submitted"] = "auto-generated"
    message.set_content(letter.body)
    if letter.html:
        message.add_alternative(letter.html, subtype="html")

    def deliver() -> None:
        with _connect(settings) as smtp:
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(message)

    await asyncio.to_thread(deliver)
    return "sent"
