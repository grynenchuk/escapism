# syntax=docker/dockerfile:1
FROM python:3.13-slim AS base
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 UV_PROJECT_ENVIRONMENT=/venv UV_LINK_MODE=copy PATH=/venv/bin:$PATH
RUN useradd --uid 1000 --create-home escapism
WORKDIR /srv

FROM base AS tooling
RUN pip install --no-cache-dir uv==0.13.14
COPY pyproject.toml uv.lock ./

# Used by docker-compose.dev.yml, which mounts the source over /srv.
FROM tooling AS dev
RUN uv sync --locked --no-cache
COPY . .
USER escapism

FROM tooling AS dependencies
RUN uv sync --locked --no-dev --no-cache

# Only the installed packages and the application: no package manager, tests or development tools.
FROM base AS production
COPY --from=dependencies /venv /venv
COPY alembic.ini ./
COPY migrations ./migrations
COPY app ./app
# Uploaded pictures; a volume mounted here takes this owner.
RUN mkdir media && chown escapism media
USER escapism
CMD ["uvicorn", "--factory", "app.main:create_app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
