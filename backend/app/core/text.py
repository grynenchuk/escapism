"""Text helpers that need no database."""

import hashlib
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


def keep_indents(value: str) -> str:
    """Drops empty lines at the start and spaces at the end; the indent of the first line stays."""
    return re.sub(r"\A(?:[^\S\n]*\n)+", "", value.replace("\r\n", "\n")).rstrip()


def count_words(value: str) -> int:
    return len(re.findall(r"[\w'’ʼ-]*\w[\w'’ʼ-]*", value))


def meaningful_words(value: str) -> int:
    """Words that count towards an author's totals: repeating the same few words adds nothing."""
    words = re.findall(r"[\w'’ʼ-]*\w[\w'’ʼ-]*", value.lower())
    return min(len(words), len(set(words)) * 10)


def fingerprint(value: str) -> str:
    """The same words in the same order give the same mark, whatever the spacing and punctuation."""
    return hashlib.sha256(" ".join(re.findall(r"\w+", value.lower())).encode()).hexdigest()


def excerpt(value: str, limit: int = 220) -> str:
    flat = re.sub(r"\s+", " ", value).strip()
    if len(flat) <= limit:
        return flat
    return flat[:limit].rsplit(" ", 1)[0].rstrip(" ,.;:—-") + "…"


def first_lines(value: str, limit: int = 220) -> str:
    """An excerpt of a work with its lines kept: a poem on a card is still a poem."""
    lines = [re.sub(r"[^\S\n]+", " ", line).strip() for line in value.strip().splitlines()]
    # One empty line between stanzas, however many there were.
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines))
    if len(text) <= limit:
        return text
    return re.sub(r"\s+\S*$", "", text[:limit]).rstrip(" \n,.;:—-") + "…"


def first_line(value: str, limit: int = 80) -> str:
    """The first line with words in it, for naming a text by its opening. Empty when there is none."""
    lines = without_addresses(value).splitlines()
    return next((excerpt(line, limit) for line in lines if re.search(r"\w", line)), "")


def opening(value: str, limit: int = 1500) -> str:
    """The beginning of a text with its lines as they were written: a poem stays a poem."""
    text = keep_indents(value)
    if len(text) <= limit:
        return text
    cut = text[:limit]
    # A whole line rather than a part of one, unless the lines are as long as paragraphs.
    at = cut.rfind("\n")
    if at < limit // 2:
        at = cut.rfind(" ")
    return (cut[:at] if at > 0 else cut).rstrip(" \n,.;:—-") + "…"


# [words](address), as the application reads it (frontend/src/shared/lib/rich.ts).
LABELLED = re.compile(
    r"\[([^\[\]\n]+)\]\((@[\w-]{1,90}|(?:https?://|/(?![/\\]))(?:[^\s()<>\"\\]|\([^\s()<>\"\\]*\))*)\)",
    re.IGNORECASE,
)


def without_addresses(value: str, *, keep_people: bool = False) -> str:
    """A text as its reader sees it: links keep their words and lose the address behind them.
    `keep_people` leaves the @ of a named person in place, so that they are still told."""

    def words(found: re.Match[str]) -> str:
        label, target = found[1], found[2]
        return f"{label} {target}" if keep_people and target.startswith("@") else label

    return LABELLED.sub(words, value)


# `@slug` in a post or a message: a person named by their address.
MENTION = re.compile(r"(?<![\w@])@([\w-]{1,90})")


def mentioned_slugs(text: str, most: int = 10) -> set[str]:
    """The addresses named with an @ in the text, lower-cased; at most `most` of them."""
    found: list[str] = []
    for name in MENTION.findall(text):
        lowered = name.lower()
        if lowered not in found:
            found.append(lowered)
    return set(found[:most])
