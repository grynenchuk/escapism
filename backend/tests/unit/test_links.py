import pytest

from app.modules.users.links import web_link


@pytest.mark.parametrize(
    ("typed", "kept"),
    [
        ("", ""),
        ("  ", ""),
        (" https://t.me/lesia ", "https://t.me/lesia"),
        ("instagram.com/lesia", "https://instagram.com/lesia"),
    ],
)
def test_keeps_a_web_address(typed: str, kept: str) -> None:
    assert web_link(typed) == kept


@pytest.mark.parametrize(
    "typed",
    [
        "javascript:alert(1)",
        "javascript://example.com/%0aalert(1)",
        "data:text/html,x",
        "https://bank.test@evil.test/",
        "t.me/a b",
        "просто слова",
        "https://localhost/",
        "https://[oops",
        "https://a.test/" + "x" * 500,
    ],
)
def test_refuses_what_others_should_not_press(typed: str) -> None:
    assert web_link(typed) is None
