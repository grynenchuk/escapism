"""Settings, read once from ESC_* environment variables. Nothing secret has a default."""

from enum import StrEnum
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Environment(StrEnum):
    DEVELOPMENT = "development"
    TEST = "test"
    PRODUCTION = "production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ESC_", extra="ignore")

    environment: Environment = Environment.PRODUCTION
    database_url: str  # postgresql+psycopg://…
    redis_url: str
    log_level: str = "INFO"
    database_pool_size: int = 5

    @property
    def docs_enabled(self) -> bool:
        return self.environment is not Environment.PRODUCTION


@lru_cache
def get_settings() -> Settings:
    return Settings()
