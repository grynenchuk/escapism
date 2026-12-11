# Target architecture

A modular monolith: one backend codebase and one database, run as an API process and a worker process.

```
browser ── nginx ─┬─ static files                built React application
                  ├─ /api/v1                     FastAPI
                  ├─ /media                      local volume or S3-compatible storage
                  └─ public pages                FastAPI renders HTML, React takes over
                          │
              PostgreSQL 16 ── jobs table ── Celery worker and scheduler ── Redis
```

PostgreSQL and Redis are reachable only inside the Docker network.

## Backend

```
backend/app/
  core/            config, security, permissions, errors, logging
  infrastructure/  database, redis, storage, email
  modules/         auth, users, authors, publications, categories, tags, editorial, comments,
                   bookmarks, collections, reading_history, media, notifications, search,
                   analytics, audit
  workers/         celery_app, tasks
  api/             dependencies, v1 router
```

Each module holds its own `models`, `schemas`, `repository`, `service` and `router`, and only the files it needs.
Modules call each other's services, never each other's repositories.

| Layer | Does | Never |
| --- | --- | --- |
| Router | parse, authenticate, call one service, serialize | query the database, decide rules |
| Service | rules, permissions, transactions, audit | know about HTTP |
| Repository | queries | commit |

## Decisions

| # | Decision | Reason |
| --- | --- | --- |
| A1 | Async SQLAlchemy sessions, one per request, no lazy loading | Required. Celery tasks run the same services through one event loop per process |
| A2 | Short access token and rotating refresh token, both in HttpOnly cookies | Required. Nothing reachable from scripts; details in the API specification |
| A3 | Permissions are granular; roles are sets of permissions defined in code | Testable in one place, and no role can be widened by a database edit |
| A4 | Jobs are rows written in the same transaction as the change, then announced to Celery | Losing Redis loses no work. Gives status, retries with backoff, dead jobs and deduplication |
| A5 | Public pages are rendered by the API into the built HTML shell | See below |
| A6 | Storage behind an interface with local and S3 implementations | Required |
| A7 | PostgreSQL full-text search | No extra service for the expected size |

**A5, search visibility.** A client-only application is not sufficient: link previews do not run JavaScript, and
search engines do so late and unreliably. A Node SSR server would solve it but adds a second runtime and a second
place for page logic. Instead the API inserts title, metadata, structured data and the full text into the built
page, and React replaces it on load. Everyone gets the same content.

## Publication workflow

`DRAFT → SUBMITTED → IN_REVIEW → APPROVED → SCHEDULED → PUBLISHED`, plus `CHANGES_REQUESTED`, `REJECTED` and
`ARCHIVED`. One table lists every allowed move and who may make it. Each move records the previous status, the new
one, the person, the time and the message.

Some authors may publish without review. That is a property of the author, not of a role: a right with a reason
(`existing_author` or `approved`) and a restriction that suspends it. `modules/publications/publishing.py` is the only
place that decides. The workflow gets a direct `DRAFT → PUBLISHED` move for these authors.

## Frontend

React, strict TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form with Zod, Lucide, TipTap
for rich text. Folders follow the requirements: `app`, `shared`, `features`, `pages`, `styles`. Types are generated
from OpenAPI. Server data lives in TanStack Query only; reader settings are the one piece of global client state.

Design direction: the ruled margin of a Ukrainian school notebook. One thin burgundy line (the existing brand
colour) separates the text from notes, numbers and metadata beside it. Near-white paper, blue-black ink, no beige,
no imitation of old paper. Full rules: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

## Supabase

After cutover nothing depends on it. It stays read-only as a rollback point. The two systems are never both live
sources for the same content.
