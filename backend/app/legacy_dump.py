"""Reading a plain-text dump of the old database. Only text is read: no server is needed."""

import base64
import binascii
import gzip
import re
from collections.abc import Callable, Iterable, Iterator
from datetime import UTC, datetime
from html.parser import HTMLParser

from app.core.images import MAX_IMAGE, image_type

Row = dict[str, str | None]

_COPY = re.compile(r"^COPY ([\w.]+) \((.*)\) FROM stdin;$")
_ESCAPES = {"b": "\b", "f": "\f", "n": "\n", "r": "\r", "t": "\t", "v": "\v"}


def _unescape(value: str) -> str | None:
    if value == "\\N":
        return None
    return re.sub(r"\\(.)", lambda match: _ESCAPES.get(match[1], match[1]), value)


def read_tables(lines: Iterable[str], names: Iterable[str]) -> dict[str, list[Row]]:
    """The rows of the named tables in a plain-text dump, as written by COPY."""
    found: dict[str, list[Row]] = {name: [] for name in names}
    rows: list[Row] | None = None
    columns: list[str] = []
    for line in lines:
        line = line.rstrip("\n")
        if rows is None:
            match = _COPY.match(line)
            if match and match[1] in found:
                rows = found[match[1]]
                columns = [column.strip().strip('"') for column in match[2].split(",")]
        elif line == "\\.":
            rows = None
        else:
            rows.append(dict(zip(columns, map(_unescape, line.split("\t")), strict=True)))
    return found


def moment(value: str | None) -> datetime | None:
    if value is None:
        return None
    parsed = datetime.fromisoformat(value)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def picture(value: str | None, limit: int = MAX_IMAGE) -> tuple[str, bytes] | None:
    """The type and bytes of a `data:` address, or None without an acceptable picture up to `limit`."""
    head, _, body = (value or "").partition(",")
    if not head.startswith("data:") or not head.endswith(";base64"):
        return None
    try:
        data = base64.b64decode(body, validate=True)
    except binascii.Error:
        return None
    content_type = image_type(data)
    return (content_type, data) if content_type and len(data) <= limit else None


_SIGNS = {"strong": "**", "b": "**", "em": "__", "i": "__", "u": "++", "s": "~~"}
_FORMATTED = ("[escfmt1]", "[escfmt2]")


class _Marks(HTMLParser):
    """The HTML the old editor kept, as the marks the new site reads."""

    def __init__(self, address: Callable[[str], str]) -> None:
        super().__init__(convert_charrefs=True)
        self.address = address
        # The text of every element still open, the whole document first.
        self.open: list[tuple[str, str, list[str]]] = [("", "", [])]

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "br":
            self.open[-1][2].append("\n")
        elif tag in _SIGNS or tag in ("a", "p", "div", "blockquote"):
            self.open.append((tag, dict(attrs).get("href") or "", []))

    def handle_endtag(self, tag: str) -> None:
        if any(name == tag for name, _, _ in self.open[1:]):
            while self.close_one() != tag:
                pass

    def handle_data(self, data: str) -> None:
        self.open[-1][2].append(data)

    def close_one(self) -> str:
        tag, href, parts = self.open.pop()
        inner = "".join(parts)
        words = inner.strip()
        if tag in ("p", "div"):
            out = f"{words}\n"
        elif tag == "blockquote":
            # A quote is recognised only at the start of a line.
            before = "".join(self.open[-1][2])
            out = "" if not before or before.endswith("\n") else "\n"
            out += "".join(f"> {line}\n" for line in words.splitlines())
        elif not words:
            out = inner
        else:
            # A mark must hug its words: the spaces around them stay outside it.
            start = inner.index(words)
            if tag == "a":
                address = self.address(href) if href else ""
                if not address or address == words:
                    marked = words
                elif any(sign in words for sign in "[]\n"):
                    marked = f"{words} ({address})"
                else:
                    marked = f"[{words}]({address})"
            else:
                sign = _SIGNS[tag]
                marked = words if words.startswith(sign) else f"{sign}{words}{sign}"
            out = inner[:start] + marked + inner[start + len(words) :]
        self.open[-1][2].append(out)
        return tag

    def text(self) -> str:
        self.close()
        while len(self.open) > 1:
            self.close_one()
        return "".join(self.open[0][2])


def rich_text(value: str | None, address: Callable[[str], str] = str) -> str:
    """A text of the old site as the new one keeps it. Only formatted texts carry a prefix."""
    text = value or ""
    if not text.startswith(_FORMATTED):
        return text
    body = text.split("]", 1)[1]
    if text.startswith("[escfmt1]"):
        return re.sub(r"(?<![*\w])\*([^*\n]+?)\*(?![*\w])", r"__\1__", body)
    reader = _Marks(address)
    reader.feed(body)
    return reader.text().strip()


def lines(path: str) -> Iterator[str]:
    with gzip.open(path, "rt", encoding="utf-8", newline="\n") as dump:
        yield from dump
