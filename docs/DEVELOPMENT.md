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

## Production-like stack with HTTPS

```sh
python tools/stack.py up     # https://localhost:8443 behind nginx, built images
python tools/stack.py seed   # test accounts, sample authors, and published posts
python tools/stack.py smoke  # checks it from outside
```

It is a separate Compose project from the one above, with its own database. All commands: `python tools/stack.py`.
Details and what production still needs: [PROJECT_TECHNICAL_AUDIT_AND_REFACTORING.md](PROJECT_TECHNICAL_AUDIT_AND_REFACTORING.md).

## Run the API locally on Windows

Python 3.13 and the locked backend dependencies are installed in the repository's `.venv`. The root `.env` is
loaded by the API; it contains the PostgreSQL account and local connection URLs. PostgreSQL and Redis run in Docker,
bound only to this computer (`127.0.0.1:5433` and `127.0.0.1:6380`).

Start only the data services and apply migrations:

```powershell
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d db redis migrate
```

In a second PowerShell window, start the API. The helper selects the event loop Windows needs for async PostgreSQL:

```powershell
.\.venv\Scripts\python.exe tools\run_local_api.py
```

In a third window, start the React app:

```powershell
Set-Location frontend
npm run dev
```

Open `http://localhost:5173`. Vite sends `/api` requests to the local API on port 8010. To reinstall the locked Python
packages later, run `uv sync --project backend --active --locked` from the repository root with `.venv` active.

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
| Create a migration from changed models | `run --rm api alembic revision --autogenerate --rev-id 0004 -m "what changed"` |
| Apply migrations | `run --rm migrate` |
| After changing the API | `run --rm backend-tests python -m app.api.export_openapi`, then `run --rm frontend-tests npm run types` |
| Change a Python dependency | Edit `backend/pyproject.toml`, `run --rm --user root backend-tests uv lock`, then `up --build` |
| Change an npm dependency | `run --rm frontend npm install <name>@<version> --save-exact` |
| Read logs (in development, letters are written here instead of being sent) | `logs -f api worker` |
| Make an account a super administrator | `run --rm api python -m app.modules.users.commands grant-super <email>` |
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

### How a backend module is laid out

Each module in `backend/app/modules/<name>/` has the same files, and each file has one job:

| File | Holds | Never |
| --- | --- | --- |
| `models.py` | Tables: columns, keys, indexes, relationships | methods, rules |
| `repository.py` | `<Name>Repository(session)`: every query, every new or deleted row | rules, commits |
| `service.py` | The rules: permission checks, changes to loaded rows, audit, commit | SQL, HTTP, another module's repository |
| `schemas.py` | Request bodies (`In`) and responses, built from rows with `of()` | queries, service calls |
| `router.py` | HTTP: read the request, call one service function, set cookies, return a schema | rules, repositories |

A request goes `router -> service -> repository -> models`, and the answer comes back as a schema. Modules reach
each other through services only: `auth` asks `users.sign_in`, `users.set_password_hash` and so on, and never imports
the users repository. Permissions are checked in services with `require(permissions_of(actor), ...)` from
`modules/users/permissions.py`, which also holds `roles_of`, `rank_of` and `standing_of`.

`backend/draft/` is old code waiting to be ported. Nothing imports it.

## Резервні копії бази

Супер-адміністратор створює, завантажує й видаляє копії в «Адміністрування → Система». Копії лежать у томі
`backups`; завантажені картинки (том `media`) в них не входять. Зберігай хоча б одну копію поза сервером.

Відновлення замінює все, що є в базі, тому спершу зроби свіжу копію й зупини `api`, `worker` та `scheduler`:

```powershell
docker compose cp .\escapism-РРРРММДД-ГГХХСС.dump db:/tmp/restore.dump
docker compose exec db pg_restore -U escapism -d escapism --clean --if-exists --single-transaction /tmp/restore.dump
```

Потім знову запусти сайт: `python tools/stack.py up`.
