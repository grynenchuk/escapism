"""What search engines and link previews read, since they may not run the site's JavaScript.

nginx puts the head and body fragments into the page it serves; the application replaces the body once it
starts. Everything from the database is escaped: these strings become HTML.
"""

import re
from html import escape
from urllib.parse import quote

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.text import excerpt
from app.modules.publications import covers
from app.modules.publications import service as publications
from app.modules.publications.models import Chapter, Work

# The sitemap protocol allows 50 000 addresses in one file; authors share that allowance with works.
SITEMAP_WORKS = 25_000


async def _find(session: AsyncSession, slug: str, position: int | None) -> tuple[Work, Chapter | None] | None:
    work = await publications.public_work(session, slug)
    if work is None:
        return None
    if position is None:
        return work, None
    chapter = await publications.public_chapter(session, work, position)
    return None if chapter is None else (work, chapter)


def _paragraphs(text: str) -> str:
    blocks = (block.strip() for block in re.split(r"\n\s*\n", text.replace("\r", "")))
    return "".join(f"<p>{escape(block).replace(chr(10), '<br>')}</p>" for block in blocks if block)


def _title(work: Work, chapter: Chapter | None) -> str:
    if chapter is None:
        return work.title
    return f"{chapter.title or f'Розділ {chapter.position}'} · {work.title}"


async def head(session: AsyncSession, site: str, slug: str, position: int | None = None) -> str:
    found = await _find(session, slug, position)
    if found is None:
        return ""
    work, chapter = found
    title = escape(f"{_title(work, chapter)} · {work.author.alias}")
    text = work.summary or (excerpt(chapter.body) if chapter else work.excerpt)
    description = escape(excerpt(text, 300))
    path = f"/works/{quote(work.slug)}" + (f"/chapters/{chapter.position}" if chapter else "")
    url = escape(site.rstrip("/") + path)
    return (
        f"<title>{title}</title>"
        f'<meta name="description" content="{description}">'
        f'<link rel="canonical" href="{url}">'
        '<meta property="og:type" content="article">'
        '<meta property="og:site_name" content="Escapism">'
        f'<meta property="og:title" content="{title}">'
        f'<meta property="og:description" content="{description}">'
        f'<meta property="og:url" content="{url}">'
    ) + _picture(site, work)


def _picture(site: str, work: Work) -> str:
    address = covers.url(work.cover)
    if address is None:
        return ""
    return (
        f'<meta property="og:image" content="{escape(site.rstrip("/") + address)}">'
        '<meta name="twitter:card" content="summary_large_image">'
    )


async def body(session: AsyncSession, slug: str, position: int | None = None) -> str:
    found = await _find(session, slug, position)
    if found is None:
        return ""
    work, chapter = found
    author = f'<a href="/authors/{quote(work.author.slug)}">{escape(work.author.alias)}</a>'
    parts = [f"<article><h1>{escape(_title(work, chapter))}</h1><p>{author}</p>"]
    if chapter is not None:
        parts.append(_paragraphs(chapter.body))
    else:
        if work.summary:
            parts.append(f"<p>{escape(work.summary)}</p>")
        parts.append(_paragraphs(work.body))
        links = "".join(
            f'<li><a href="/works/{quote(work.slug)}/chapters/{item.position}">'
            f"{escape(item.title or f'Розділ {item.position}')}</a></li>"
            for item in work.chapters
            if item.status == "published"
        )
        if links:
            parts.append(f"<ol>{links}</ol>")
    parts.append("</article>")
    return "".join(parts)


async def sitemap(session: AsyncSession, site: str) -> str:
    site = site.rstrip("/")
    rows = await publications.public_addresses(session, SITEMAP_WORKS)
    entries = [f"<url><loc>{escape(site)}/</loc></url>", f"<url><loc>{escape(site)}/read</loc></url>"]
    for work, _, changed in rows:
        entries.append(
            f"<url><loc>{escape(f'{site}/works/{quote(work)}')}</loc>"
            f"<lastmod>{changed.date().isoformat()}</lastmod></url>"
        )
    for author in dict.fromkeys(author for _, author, _ in rows):
        entries.append(f"<url><loc>{escape(f'{site}/authors/{quote(author)}')}</loc></url>")
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(entries) + "</urlset>"
    )


def robots(site: str) -> str:
    return f"User-agent: *\nDisallow: /api/\nSitemap: {site.rstrip('/')}/sitemap.xml\n"
