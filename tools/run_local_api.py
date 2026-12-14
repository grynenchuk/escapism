"""Start the local API on Windows with the event loop required by async psycopg."""

import asyncio
import sys
from pathlib import Path

import uvicorn

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"


def main() -> None:
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    uvicorn.run(
        "app.main:create_app",
        app_dir=str(BACKEND),
        factory=True,
        host="127.0.0.1",
        port=8010,
    )


if __name__ == "__main__":
    main()
