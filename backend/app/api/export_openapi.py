"""Saves the OpenAPI document, from which the frontend generates its types."""

import json
from pathlib import Path

from app.core.config import Environment, Settings
from app.main import create_api

TARGET = Path(__file__).parents[2] / "openapi.json"


def document() -> str:
    # No connection is opened: that happens when the application starts serving.
    unused = Settings(
        environment=Environment.TEST,
        database_url="postgresql+psycopg://unused",
        redis_url="redis://unused",
        secret_key="unused" * 8,
    )
    return json.dumps(create_api(unused).openapi(), indent=2) + "\n"


if __name__ == "__main__":
    TARGET.write_text(document(), encoding="utf-8")
