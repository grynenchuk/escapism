import uuid
from datetime import timedelta

from app.core import security
from app.core.text import slugify

KEY = "k" * 40


def test_access_token_carries_its_session() -> None:
    session, user = uuid.uuid4(), uuid.uuid4()
    claims = security.read_access(KEY, security.sign_access(KEY, session, user, timedelta(minutes=15)))
    assert claims is not None
    assert (claims.session_id, claims.user_id) == (session, user)


def test_access_token_refused_when_forged_damaged_or_expired() -> None:
    token = security.sign_access(KEY, uuid.uuid4(), uuid.uuid4(), timedelta(minutes=15))
    body, signature = token.split(".")
    assert security.read_access("x" * 40, token) is None  # another key
    assert security.read_access(KEY, f"{body}x.{signature}") is None
    assert security.read_access(KEY, body) is None
    assert security.read_access(KEY, "") is None
    expired = security.sign_access(KEY, uuid.uuid4(), uuid.uuid4(), timedelta(seconds=-1))
    assert security.read_access(KEY, expired) is None


def test_signed_values_round_trip_and_resist_changes() -> None:
    signed = security.sign_value(KEY, "state\nverifier\n/next")
    assert security.read_value(KEY, signed) == "state\nverifier\n/next"
    assert security.read_value(KEY, signed[:-2] + "aa") is None


async def test_passwords_verify_only_themselves() -> None:
    stored = await security.hash_password("довгий пароль 42")
    assert await security.verify_password("довгий пароль 42", stored)
    assert not await security.verify_password("інший пароль 42", stored)
    assert not await security.verify_password("довгий пароль 42", None)
    assert not await security.verify_password("довгий пароль 42", "not a hash")


def test_tokens_are_stored_only_as_digests() -> None:
    token = security.new_token()
    assert len(token) >= 40
    assert security.hash_token(token) != token
    assert len(security.hash_token(token)) == 64


def test_slugs_follow_the_official_transliteration() -> None:
    assert slugify("Леся Українка", "avtor") == "lesia-ukrainka"
    assert slugify("Зграя їжаків", "avtor") == "zghraia-yizhakiv"
    assert slugify("Юрій Щербак", "avtor") == "yurii-shcherbak"
    assert slugify("!!!", "avtor") == "avtor"
    assert len(slugify("слово " * 40, "avtor")) <= 80
