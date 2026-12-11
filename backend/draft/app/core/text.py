"""Text handling: sanitizing, plain text, counting, slugs. No database access."""

import html
import math
import re
import unicodedata

import nh3

ALLOWED_TAGS = {
    "p", "br", "h2", "h3", "strong", "em", "u", "s", "a", "blockquote", "ul", "ol", "li", "hr",
}  # fmt: skip
WORDS_PER_MINUTE = 180

# Official Ukrainian transliteration (Cabinet of Ministers resolution No. 55, 2010).
_INITIAL = {"є": "ye", "ї": "yi", "й": "y", "ю": "yu", "я": "ya"}
_LETTERS = dict(
    zip(
        "абвгґдежзиіклмнопрстуфхцчшщ",
        [
            "a",
            "b",
            "v",
            "h",
            "g",
            "d",
            "e",
            "zh",
            "z",
            "y",
            "i",
            "k",
            "l",
            "m",
            "n",
            "o",
            "p",
            "r",
            "s",
            "t",
            "u",
            "f",
            "kh",
            "ts",
            "ch",
            "sh",
            "shch",
        ],
        strict=True,
    )
) | {"є": "ie", "ї": "i", "й": "i", "ю": "iu", "я": "ia", "ь": "", "'": "", "’": "", "ʼ": ""}


def sanitize_html(value: str) -> str:
    return nh3.clean(
        value,
        tags=ALLOWED_TAGS,
        attributes={"a": {"href"}},
        url_schemes={"http", "https", "mailto"},
        link_rel="noopener noreferrer nofollow",
    ).strip()


def html_to_text(value: str) -> str:
    value = re.sub(r"<br\s*/?>", "\n", value)
    value = re.sub(r"</(p|h2|h3|li|blockquote)>|<hr\s*/?>", "\n\n", value)
    value = html.unescape(re.sub(r"<[^>]+>", "", value))
    return re.sub(r"\n{3,}", "\n\n", value).strip()


def text_to_html(value: str) -> str:
    """Plain text to HTML. Blank lines separate stanzas or paragraphs, single line breaks are kept."""
    blocks = re.split(r"\n\s*\n", value.replace("\r\n", "\n").strip())
    return "".join(
        f"<p>{html.escape(b, quote=False).replace(chr(10), '<br>')}</p>" for b in blocks if b.strip()
    )


def count_words(text: str) -> int:
    return len(re.findall(r"[\w'’ʼ-]*\w[\w'’ʼ-]*", text))


def reading_minutes(words: int) -> int:
    return max(1, math.ceil(words / WORDS_PER_MINUTE))


def excerpt(text: str, limit: int = 220) -> str:
    flat = re.sub(r"\s+", " ", text).strip()
    if len(flat) <= limit:
        return flat
    return flat[:limit].rsplit(" ", 1)[0].rstrip(" ,.;:—-") + "…"


def slugify(value: str, fallback: str = "tvir") -> str:
    value = unicodedata.normalize("NFC", value).lower().replace("зг", "zgh")
    out: list[str] = []
    for word in re.split(r"[^\w'’ʼ]+", value):
        if not word:
            continue
        first, rest = word[0], word[1:]
        latin = _INITIAL.get(first, _LETTERS.get(first, first)) + "".join(_LETTERS.get(c, c) for c in rest)
        latin = unicodedata.normalize("NFKD", latin).encode("ascii", "ignore").decode()
        latin = re.sub(r"[^a-z0-9]", "", latin)
        if latin:
            out.append(latin)
    slug = "-".join(out)
    if len(slug) > 80:
        slug = slug[:80].rsplit("-", 1)[0]
    return slug or fallback
