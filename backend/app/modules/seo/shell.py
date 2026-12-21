"""The built index.html that pages are put into. It names the current asset files, so it is read from
wherever the site is served and not copied into this image."""

import asyncio
import logging
import time
from pathlib import Path

import httpx

log = logging.getLogger(__name__)

# How long a copy is trusted: a new frontend build is picked up within this time.
FRESH_SECONDS = 30.0


class Shell:
    def __init__(self) -> None:
        self._source = ""
        self._html: str | None = None
        self._read = 0.0

    async def get(self, source: str) -> str | None:
        """`source` is an address or a file. When it cannot be read, the last copy still serves."""
        now = time.monotonic()
        if source != self._source:
            self._source, self._html, self._read = source, None, 0.0
        if self._html is not None and now - self._read < FRESH_SECONDS:
            return self._html
        try:
            if source.startswith(("http://", "https://")):
                async with httpx.AsyncClient(timeout=3) as client:
                    response = await client.get(source)
                    response.raise_for_status()
                    html = response.text
            else:
                html = await asyncio.to_thread(Path(source).read_text, encoding="utf-8")
        except (httpx.HTTPError, OSError) as error:
            log.warning("The page shell could not be read from %s: %s", source, type(error).__name__)
            return self._html
        self._html, self._read = html, now
        return html
