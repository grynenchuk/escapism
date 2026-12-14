"""Passwords, random tokens and signed access tokens. No database access."""

import asyncio
import base64
import hashlib
import hmac
import json
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

_hasher = PasswordHasher()
# Checked when an account does not exist, so the response time does not reveal which addresses do.
_DUMMY_HASH = _hasher.hash(secrets.token_hex(16))


async def hash_password(password: str) -> str:
    # Hashing takes tens of milliseconds on purpose; the event loop must not wait for it.
    return await asyncio.to_thread(_hasher.hash, password)


async def verify_password(password: str, stored: str | None) -> bool:
    def verify() -> bool:
        try:
            _hasher.verify(stored or _DUMMY_HASH, password)
        except (VerificationError, InvalidHashError):
            return False
        return stored is not None

    return await asyncio.to_thread(verify)


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Tokens are random, so a plain digest is enough. Only the digest is stored."""
    return hashlib.sha256(token.encode()).hexdigest()


def pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


@dataclass(frozen=True)
class AccessClaims:
    session_id: uuid.UUID
    user_id: uuid.UUID
    expires_at: datetime


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def same_secret(expected: str, given: str) -> bool:
    """Compared in constant time. As bytes, because `compare_digest` raises on non-ASCII text, and what
    comes from a cookie or an address bar may contain anything."""
    return hmac.compare_digest(expected.encode(), given.encode())


def _sign(key: str, body: str) -> str:
    return _b64(hmac.new(key.encode(), body.encode(), hashlib.sha256).digest())


def sign_access(key: str, session_id: uuid.UUID, user_id: uuid.UUID, lifetime: timedelta) -> str:
    """A short-lived token naming a session. The session itself is still checked on every request."""
    expires = int((datetime.now(UTC) + lifetime).timestamp())
    body = _b64(json.dumps({"s": str(session_id), "u": str(user_id), "e": expires}).encode())
    return f"{body}.{_sign(key, body)}"


def read_access(key: str, token: str) -> AccessClaims | None:
    """None for anything forged, damaged or expired."""
    body, _, signature = token.partition(".")
    if not body or not same_secret(_sign(key, body), signature):
        return None
    try:
        data = json.loads(_unb64(body))
        claims = AccessClaims(
            uuid.UUID(data["s"]), uuid.UUID(data["u"]), datetime.fromtimestamp(int(data["e"]), UTC)
        )
    except (ValueError, KeyError, TypeError):
        return None
    return claims if claims.expires_at > datetime.now(UTC) else None


def sign_value(key: str, value: str) -> str:
    """For short-lived cookies the server reads back, such as the Google sign-in state."""
    body = _b64(value.encode())
    return f"{body}.{_sign(key, body)}"


def read_value(key: str, signed: str) -> str | None:
    body, _, signature = signed.partition(".")
    if not body or not same_secret(_sign(key, body), signature):
        return None
    try:
        return _unb64(body).decode()
    except ValueError:
        return None
