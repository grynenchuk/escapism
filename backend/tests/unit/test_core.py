import json
import logging
import sys

import pytest
from pydantic import ValidationError

from app.core.config import Environment, Settings
from app.core.logging import JsonFormatter, request_id
from app.modules.jobs.service import MAX_ATTEMPTS, backoff


def test_settings_refuse_to_start_without_a_database(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ESC_DATABASE_URL", raising=False)
    monkeypatch.setenv("ESC_REDIS_URL", "redis://example")
    with pytest.raises(ValidationError, match="database_url"):
        Settings()


def test_production_is_the_default_and_hides_the_api_docs(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ESC_ENVIRONMENT", raising=False)
    settings = Settings(database_url="postgresql+psycopg://x", redis_url="redis://x")
    assert settings.environment is Environment.PRODUCTION
    assert not settings.docs_enabled


def test_log_line_is_json_with_request_id_and_exception() -> None:
    token = request_id.set("request-1")
    try:
        raise ValueError("зламалось")
    except ValueError:
        record = logging.LogRecord("app", logging.ERROR, __file__, 1, "oops", None, sys.exc_info())
        record.data = {"job": 7}
        line = JsonFormatter().format(record)
    finally:
        request_id.reset(token)
    entry = json.loads(line)
    assert entry["request_id"] == "request-1"
    assert entry["job"] == 7
    assert "ValueError: зламалось" in entry["exception"]
    assert "\n" not in line


def test_retries_wait_longer_each_time() -> None:
    minutes = [backoff(attempt).total_seconds() / 60 for attempt in range(1, MAX_ATTEMPTS)]
    assert minutes == [1, 4, 16, 64]
