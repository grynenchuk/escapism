"""API shapes of the administration of letters. Addresses are never shown."""

import uuid
from datetime import datetime

from app.api.schemas import In
from app.modules.jobs.models import JobStatus


class LetterCount(In):
    label: str
    sent: int


class LetterRow(In):
    id: uuid.UUID
    label: str
    status: JobStatus
    attempts: int
    created_at: datetime
    finished_at: datetime | None


class MailOut(In):
    configured: bool
    sender: str
    # Of the last seven days, by kind of letter.
    sent: list[LetterCount]
    waiting: int
    failed: int
    recent: list[LetterRow]


class TestLetterOut(In):
    result: str
