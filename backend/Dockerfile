# syntax=docker/dockerfile:1
FROM python:3.13-slim AS base
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 UV_PROJECT_ENVIRONMENT=/venv UV_LINK_MODE=copy PATH=/venv/bin:$PATH
RUN useradd --uid 1000 --create-home escapism
WORKDIR /srv

# pg_dump of the database's own version, for copies made from the administration.
FROM postgres:16-trixie AS postgres

FROM base AS client
RUN apt-get update && apt-get install -y --no-install-recommends libpq5 && rm -rf /var/lib/apt/lists/*
COPY --from=postgres /usr/lib/postgresql/16/bin/pg_dump /usr/lib/postgresql/16/bin/pg_restore /usr/local/bin/

FROM client AS tooling
RUN pip install --no-cache-dir uv==0.13.14
COPY pyproject.toml uv.lock ./

# Used by docker-compose.dev.yml, which mounts the source over /srv.
FROM tooling AS dev
RUN uv sync --locked --no-cache
COPY . .
USER escapism

FROM tooling AS dependencies
RUN uv sync --locked --no-dev --no-cache --compile-bytecode

# Only the installed packages and the application: no package manager, tests or development tools.
FROM client AS production
# Nothing can write bytecode in a running container, so all of it is compiled here: Python itself comes without
# any. Otherwise every start, health checks included, compiles everything it imports again.
RUN python -m compileall -q -j 0 /usr/local/lib/python3.13
COPY --from=dependencies /venv /venv
COPY alembic.ini ./
COPY migrations ./migrations
COPY app ./app
RUN python -m compileall -q -j 0 app migrations
# Uploaded pictures and copies of the database; a volume mounted on either takes this owner.
RUN mkdir media backups && chown escapism media backups
USER escapism
CMD ["uvicorn", "--factory", "app.main:create_app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
