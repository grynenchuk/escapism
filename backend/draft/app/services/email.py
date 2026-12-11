import logging
import smtplib
import uuid
from datetime import UTC, datetime
from email.message import EmailMessage
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.domain.enums import UserStatus
from app.models import Notification, User
from app.services.auth import issue_token
from app.services.notifications import wants_email

log = logging.getLogger(__name__)
NOT_CONFIGURED = "not sent: SMTP is not configured"


def send(to: str, subject: str, body: str) -> str:
    settings = get_settings()
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = settings.mail_from, to, subject
    message.set_content(body)
    if not settings.smtp_host:
        if settings.environment == "development":
            folder = Path("var/mail")
            folder.mkdir(parents=True, exist_ok=True)
            file = folder / f"{datetime.now(UTC):%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:6]}.txt"
            file.write_text(f"{to}\n{subject}\n\n{body}", encoding="utf-8")
            return f"written to {file}"
        return NOT_CONFIGURED
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as smtp:
        if settings.smtp_starttls:
            smtp.starttls()
        if settings.smtp_user:
            smtp.login(settings.smtp_user, settings.smtp_password)
        smtp.send_message(message)
    return "sent"


_LINKS = {
    "verify_email": (
        "Підтверди свою адресу",
        "/verify-email",
        "Вітаємо в Escapism! Щоб підтвердити адресу, відкрий посилання (діє три дні):",
    ),
    "reset_password": (
        "Новий пароль для Escapism",
        "/reset-password",
        "Щоб задати новий пароль, відкрий посилання (діє одну годину). Якщо це не твій запит, просто "
        "видали цей лист:",
    ),
}


def send_link(db: Session, user_id: uuid.UUID, purpose: str) -> str:
    user = db.get(User, user_id)
    if user is None or user.status != UserStatus.ACTIVE:
        return "account is gone or suspended"
    token = issue_token(db, user.id, purpose)
    db.commit()  # the token must be valid before the letter leaves
    subject, path, text = _LINKS[purpose]
    # After "#" the token stays in the browser: it reaches neither server logs nor the Referer header.
    return send(user.email, subject, f"{text}\n\n{get_settings().site_url}{path}#{token}\n")


def send_notification(db: Session, notification_id: uuid.UUID) -> str:
    item = db.get(Notification, notification_id)
    user = db.get(User, item.user_id) if item else None
    if item is None or user is None:
        return "notification is gone"
    if not wants_email(user):
        return "recipient does not want email"
    site = get_settings().site_url
    body = "\n\n".join(filter(None, [item.title, item.body, f"{site}{item.link}" if item.link else ""]))
    return send(user.email, item.title, f"{body}\n\n--\nВимкнути листи: {site}/me/settings\n")
