import json
from pathlib import Path

from app.api.export_openapi import document


def test_saved_api_description_is_current() -> None:
    """The frontend takes its types from this file. docs/DEVELOPMENT.md explains how to regenerate it."""
    saved = json.loads((Path(__file__).parents[2] / "openapi.json").read_text(encoding="utf-8"))
    assert saved == json.loads(document())
