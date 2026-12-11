# Development

You need Docker. Nothing else has to be installed, and nothing here touches the live site.

```sh
docker compose -f docker-compose.dev.yml up --build
```

| Address | What |
| --- | --- |
| http://localhost:5173 | The site, reloading on every change |
| http://localhost:5173/design | Every shared component in every state (development only) |
| http://localhost:8010/api/v1/docs | API documentation |
| http://localhost:8010/health/ready | State of the database and Redis |

If a port is taken, set `WEB_PORT` or `API_PORT`. PostgreSQL and Redis are not published.

## Checks

```sh
docker compose -f docker-compose.dev.yml run --rm backend-tests    # ruff, mypy, pytest
docker compose -f docker-compose.dev.yml run --rm frontend-tests   # types, eslint, prettier, vitest, build
```

Backend tests recreate a separate database, `escapism_test`, and refuse to run against any whose name does not end in
`_test`. `.github/workflows/checks.yml` runs the same two commands on GitHub.

## Common tasks

| Task | Command (after `docker compose -f docker-compose.dev.yml`) |
| --- | --- |
| Create a migration from changed models | `run --rm api alembic revision --autogenerate --rev-id 0002 -m "what changed"` |
| Apply migrations | `run --rm migrate` |
| After changing the API | `run --rm backend-tests python -m app.api.export_openapi`, then `run --rm frontend-tests npm run types` |
| Change a Python dependency | Edit `backend/pyproject.toml`, `run --rm --user root backend-tests uv lock`, then `up --build` |
| Change an npm dependency | `run --rm frontend npm install <name>@<version> --save-exact` |
| Read logs | `logs -f api worker` |
| Delete the development database | `down --volumes` |

Read a generated migration before applying it, and make sure it has a working `downgrade`: a test reverses all of them.

## Adding a module

1. Create `backend/app/modules/<name>/` with only the files it needs: `models`, `schemas`, `repository`, `service`,
   `router`.
2. Import the models in `migrations/env.py` and add the router in `app/api/v1/router.py`.
3. Services raise the errors in `app/core/errors.py` with a Ukrainian message. Routers do not catch them.
4. To do something later or slowly, call `enqueue` in the same transaction, then `commit` from `app.modules.jobs.service`,
   and register the handler in `app/workers/handlers.py`. A handler can run twice after a crash, so effects outside
   the database must tolerate that.

`backend/draft/` is old code waiting to be ported. Nothing imports it.
