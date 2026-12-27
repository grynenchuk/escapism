"""How a letter leaves: the shape of the message and the kind of connection."""

from email.message import EmailMessage
from typing import Any, ClassVar

import pytest

from app.core.config import Settings
from app.infrastructure import email


class FakeSmtp:
    made: ClassVar[list["FakeSmtp"]] = []

    def __init__(self, host: str, port: int, **options: Any):
        self.port, self.tls, self.sent = port, "context" in options, list[EmailMessage]()
        FakeSmtp.made.append(self)

    def __enter__(self) -> "FakeSmtp":
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def starttls(self, context: object) -> None:
        self.tls = context is not None

    def login(self, *_: str) -> None:
        assert self.tls, "a password must not travel in the open"

    def send_message(self, message: EmailMessage) -> None:
        self.sent.append(message)


@pytest.mark.parametrize("port", [465, 587])
async def test_a_letter_is_sent_over_tls_with_both_forms(
    settings: Settings, monkeypatch: pytest.MonkeyPatch, port: int
) -> None:
    FakeSmtp.made.clear()
    monkeypatch.setattr("smtplib.SMTP", FakeSmtp)
    monkeypatch.setattr("smtplib.SMTP_SSL", FakeSmtp)
    ready = settings.model_copy(update={"smtp_host": "mail.test", "smtp_port": port, "smtp_user": "u"})
    assert await email.send(ready, email.Letter("a@example.com", "Тема", "Текст", "<p>Текст</p>")) == "sent"
    [smtp] = FakeSmtp.made
    [message] = smtp.sent
    assert smtp.tls and message["Auto-Submitted"] == "auto-generated" and message["Date"]
    assert message["Message-ID"].endswith("@escapism.top>")
    assert [part.get_content_type() for part in message.iter_parts()] == ["text/plain", "text/html"]
