"""Start the local API on Windows with the event loop required by async psycopg."""

import asyncio
import sys
from pathlib import Path

import uvicorn

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"


def main() -> None:
    sys.path.insert(0, str(BACKEND))
    config = uvicorn.Config(
        "app.main:create_app",
        factory=True,
        host="127.0.0.1",
        port=8010,
        loop="none",
    )
    server = uvicorn.Server(config)

    if sys.platform == "win32":
        loop = asyncio.SelectorEventLoop()
        asyncio.set_event_loop(loop)
        try:
            loop.run_until_complete(server.serve())
        finally:
            loop.close()
        return

    server.run()


if __name__ == "__main__":
    main()
