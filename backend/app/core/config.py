"""Settings, read once from ESC_* environment variables. Nothing secret has a default."""

from datetime import timedelta
from enum import StrEnum
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Environment(StrEnum):
    DEVELOPMENT = "development"
    TEST = "test"
    PRODUCTION = "production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="ESC_",
        env_file=Path(__file__).resolve().parents[3] / ".env",
        extra="ignore",
    )

    environment: Environment = Environment.PRODUCTION
    database_url: str  # postgresql+psycopg://…
    redis_url: str
    # Signs access tokens. Changing it signs everyone out within the access token's lifetime.
    secret_key: str = Field(min_length=32)
    # Encrypts private messages in the database; empty: the key is made from secret_key. Keep a copy of
    # whichever is used apart from the database backups: without it the messages cannot be read.
    message_key: str = ""
    log_level: str = "INFO"
    database_pool_size: int = 20

    # Where people open the site. Links in letters lead here.
    site_url: str = "http://localhost:5173"
    # The built index.html that public pages are put into: an address or a file path.
    shell_source: str = "http://nginx:8080/index.html"
    # Requests that change data must come from one of these. Comma-separated in the environment.
    allowed_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]

    # Uploaded pictures. A directory that outlives the container and belongs in backups.
    media_dir: Path = Path("media")
    # Copies of the database. Never inside a directory the web server hands out.
    backup_dir: Path = Path("backups")

    access_minutes: int = 15
    refresh_days: int = 30

    # Google sign-in is offered only when both are set.
    google_client_id: str = ""
    google_client_secret: str = ""

    # Without a host, letters are written to the log instead of being sent.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = True
    mail_from: str = "Escapism <hello@escapism.top>"

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def _split(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]
        return value

    @property
    def docs_enabled(self) -> bool:
        return self.environment is not Environment.PRODUCTION

    @property
    def access_lifetime(self) -> timedelta:
        return timedelta(minutes=self.access_minutes)

    @property
    def refresh_lifetime(self) -> timedelta:
        return timedelta(days=self.refresh_days)

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)


@lru_cache
def get_settings() -> Settings:
    return Settings()
