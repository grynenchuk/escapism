"""Turning a page into HTML. Every value that came from a person is escaped here, and nowhere else."""

import json
import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from html import escape
from typing import Any

SITE_NAME = "Escapism"
ROOT = re.compile(r'<div id="root">\s*</div>')
# The shell's own head tags that the page replaces.
OWN_HEAD = re.compile(r"<title>.*?</title>|<meta\s+name=\"(?:description|robots)\"[^>]*>", re.S | re.I)
# Characters XML 1.0 cannot carry and browsers have no use for.
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")


@dataclass
class Page:
    path: str
    title: str
    description: str = ""
    # Safe HTML for #root, built with the helpers below.
    body: str = ""
    image: str | None = None
    kind: str = "website"
    data: list[dict[str, Any]] = field(default_factory=list)
    index: bool = True


def text(value: str) -> str:
    return escape(CONTROL.sub("", value), quote=True)


def tag(name: str, value: str) -> str:
    return f"<{name}>{text(value)}</{name}>" if value else ""


def link(href: str, label: str) -> str:
    return f'<a href="{text(href)}">{text(label)}</a>'


def linked(value: str) -> str:
    """Our own text, with links written as [label](address)."""
    return re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', text(value))


def paragraphs(value: str) -> str:
    """Blank lines separate paragraphs; single line breaks are kept, as in verse."""
    blocks = re.split(r"\n\s*\n", value.replace("\r\n", "\n").strip())
    return "".join(f"<p>{text(block).replace(chr(10), '<br>')}</p>" for block in blocks if block.strip())


def listing(items: Sequence[str]) -> str:
    """A list of ready HTML pieces."""
    return f"<ul>{''.join(f'<li>{item}</li>' for item in items)}</ul>" if items else ""


def summary(value: str, limit: int = 200) -> str:
    """One line for search results."""
    line = " ".join(value.split())
    return line if len(line) <= limit else line[: limit - 1].rsplit(" ", 1)[0] + "…"


def json_ld(data: dict[str, Any]) -> str:
    """JSON inside a script element: nothing in it may end the element or start a comment."""
    encoded = json.dumps({"@context": "https://schema.org", **data}, ensure_ascii=False, default=str)
    encoded = encoded.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    return f'<script data-seo type="application/ld+json">{encoded}</script>'


def head(page: Page, site: str) -> str:
    """Every tag carries `data-seo`, so the application can take them out when it starts."""
    # The home page names the site first, everything else ends with it.
    title = page.title if page.path == "/" else f"{page.title} — {SITE_NAME}"
    url = f"{site}{page.path}"
    parts = [f"<title data-seo>{text(title)}</title>"]
    named = {
        "description": page.description,
        "twitter:card": "summary_large_image" if page.image else "summary",
    }
    if not page.index:
        named["robots"] = "noindex"
    parts += [
        f'<meta data-seo name="{key}" content="{text(value)}">' for key, value in named.items() if value
    ]
    graph = {
        "og:site_name": SITE_NAME,
        "og:locale": "uk_UA",
        "og:type": page.kind,
        "og:title": page.title,
        "og:description": page.description,
        "og:url": url,
        "og:image": f"{site}{page.image}" if page.image else "",
    }
    parts += [
        f'<meta data-seo property="{key}" content="{text(value)}">' for key, value in graph.items() if value
    ]
    parts.append(f'<link data-seo rel="canonical" href="{text(url)}">')
    parts += [json_ld(data) for data in page.data]
    return "".join(parts)


def render(shell: str, page: Page, site: str) -> str | None:
    """The built shell with this page inside. None when the shell is not the one we know."""
    shell = OWN_HEAD.sub("", shell)
    root = ROOT.search(shell)
    end = shell.find("</head>")
    if root is None or end < 0 or end > root.start():
        return None
    # Joined, not substituted: a person's backslashes must stay as they are.
    return "".join(
        [
            shell[:end],
            head(page, site),
            shell[end : root.start()],
            f'<div id="root">{page.body}</div>',
            shell[root.end() :],
        ]
    )
