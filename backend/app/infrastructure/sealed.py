"""Text kept encrypted in the database, so that a copy of it does not give away what people wrote to each
other. This is not end to end: the server holds the key and reads the text to show it.

The key comes from ESC_MESSAGE_KEY, and without one from ESC_SECRET_KEY. Whatever was sealed with the key
from ESC_SECRET_KEY stays readable after ESC_MESSAGE_KEY is set, as long as ESC_SECRET_KEY is the same.
A lost key cannot be recovered, and neither can the text sealed with it.
"""

import base64
import hashlib
import logging
from functools import lru_cache
from typing import Any

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from sqlalchemy import Dialect, Text
from sqlalchemy.types import TypeDecorator

from app.core.config import get_settings

# Marks what is sealed; anything without it was written before and is read as it is.
SEALED = "enc1:"
UNREADABLE = "Це повідомлення не вдалося розшифрувати."
log = logging.getLogger(__name__)


def _fernet(secret: str) -> Fernet:
    digest = hashlib.sha256(b"escapism:messages:" + secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


@lru_cache
def _keys(message_key: str, secret_key: str) -> MultiFernet:
    # The first seals; all of them open.
    return MultiFernet([_fernet(key) for key in (message_key, secret_key) if key])


def _current() -> MultiFernet:
    settings = get_settings()
    return _keys(settings.message_key, settings.secret_key)


def seal(value: str) -> str:
    # Nothing to hide in nothing, and the database asks whether there are words at all.
    return SEALED + _current().encrypt(value.encode()).decode() if value else value


def opened(value: str) -> str:
    if not value.startswith(SEALED):
        return value
    try:
        return _current().decrypt(value.removeprefix(SEALED).encode()).decode()
    except InvalidToken:
        log.error("a message could not be opened: ESC_MESSAGE_KEY or ESC_SECRET_KEY has changed")
        return UNREADABLE


class SealedText(TypeDecorator[str]):
    impl = Text
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect: Dialect) -> Any:
        return None if value is None else seal(value)

    def process_result_value(self, value: Any, dialect: Dialect) -> str | None:
        return None if value is None else opened(value)
