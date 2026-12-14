"""Text helpers that need no database."""

import re
import unicodedata

# Official Ukrainian transliteration (Cabinet of Ministers resolution No. 55, 2010).
_INITIAL = {"є": "ye", "ї": "yi", "й": "y", "ю": "yu", "я": "ya"}
_LATIN = (
    "a", "b", "v", "h", "g", "d", "e", "zh", "z", "y", "i", "k", "l", "m",
    "n", "o", "p", "r", "s", "t", "u", "f", "kh", "ts", "ch", "sh", "shch",
)  # fmt: skip
_LETTERS = dict(zip("абвгґдежзиіклмнопрстуфхцчшщ", _LATIN, strict=True)) | {
    "є": "ie",
    "ї": "i",
    "й": "i",
    "ю": "iu",
    "я": "ia",
    "ь": "",
    "'": "",
    "’": "",
    "ʼ": "",
}


def slugify(value: str, fallback: str, limit: int = 80) -> str:
    """Latin letters, digits and hyphens. «Зграя» → «zghraia», as the resolution asks."""
    value = unicodedata.normalize("NFC", value).lower().replace("зг", "zgh")
    words: list[str] = []
    for word in re.split(r"[^\w'’ʼ]+", value):
        if not word:
            continue
        first, rest = word[0], word[1:]
        latin = _INITIAL.get(first, _LETTERS.get(first, first)) + "".join(_LETTERS.get(c, c) for c in rest)
        latin = unicodedata.normalize("NFKD", latin).encode("ascii", "ignore").decode()
        if latin := re.sub(r"[^a-z0-9]", "", latin):
            words.append(latin)
    slug = "-".join(words)
    if len(slug) > limit:
        slug = slug[:limit].rsplit("-", 1)[0]
    return slug or fallback


def count_words(value: str) -> int:
    return len(re.findall(r"[\w'’ʼ-]*\w[\w'’ʼ-]*", value))


def excerpt(value: str, limit: int = 220) -> str:
    flat = re.sub(r"\s+", " ", value).strip()
    if len(flat) <= limit:
        return flat
    return flat[:limit].rsplit(" ", 1)[0].rstrip(" ,.;:—-") + "…"
