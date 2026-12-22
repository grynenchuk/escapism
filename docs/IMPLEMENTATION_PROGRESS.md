# Implementation progress

Updated 2026-12-20.

| Phase | Status |
| --- | --- |
| 0. Audit | Complete, approved |
| 1. Foundation | Complete |
| 2. Accounts | Complete |
| 3. Publishing | In progress (see below) |
| 4-9 | Parts built ahead of order (social, follows, chat, economy, author studio); not reviewed against the roadmap |

## Phase 1

### What exists

- **Backend core**: settings, JSON logs with request IDs, async database sessions, one error format, health checks.
- **Job queue**: jobs are saved in PostgreSQL with the change that needs them. Retries, dead jobs, recovery after a
  worker crash or a Redis outage. No job kinds yet.
- **Publishing policy** (`modules/publications/publishing.py`): your four rules as tested code. Nothing calls it yet,
  because accounts arrive in Phase 2 and publishing in Phase 3.
- **Frontend shell**: layout, home page with an honest empty state, 404 and error pages, themes, shared components,
  typed API client.
- **Development environment**, checks and a GitHub workflow: see [DEVELOPMENT.md](DEVELOPMENT.md).

### Checks run

| Check | Result |
| --- | --- |
| Backend: ruff, mypy (strict), pytest on PostgreSQL 16 and Redis 7 | 36 tests pass |
| Frontend: type freshness, ESLint, Prettier, TypeScript, Vitest, build | 32 tests pass |
| Four deliberate mistakes in the policy and the queue | each caught by a test |
| Whole stack in Docker, with a job going from scheduler to worker | works |
| Production backend image | starts, not as root, with API docs hidden |
| Three pages at ten widths, 320-1920 px, in the built-in browser | no horizontal overflow |

Not checked: the GitHub workflow has never run, and no browser other than the built-in one was used.

### Changes to the plan

- TypeScript 5 and ESLint 9 instead of the newest majors, which the type generator and the accessibility plugin do not
  support yet.
- Forms (React Hook Form, Zod), the editor (TipTap) and Playwright are added in the phases that first use them.

## Phase 2

### What exists

- **Modules** `users`, `auth` and `audit`, each with its own `models`, `schemas`, `repository`, `service` and `router`,
  laid out as described in DEVELOPMENT.md. Health checks (`system`) follow the same split.
- **Accounts**: registration with email and password (Argon2), Google sign-in (PKCE), email confirmation, forgotten
  password, password change, sessions list and ending a session, deactivation (undone by signing in), deletion after
  typing the address. Letters go through the job queue (`email.link`).
- **Sessions**: a 15-minute signed access cookie and a 30-day refresh cookie, both HttpOnly. The refresh token is
  replaced on every use; a replaced token shown again ends the session, except for 30 seconds after a refresh, for
  parallel tabs. Every request checks the session and the account, so suspension applies at once.
- **Protection**: changes need `X-Requested-With: escapism` and a known `Origin`; rate limits in Redis.
- **Roles**: reader, author, moderator, editor, administrator, super administrator, as sets of 18 permissions in
  `modules/users/permissions.py`. Opening a public profile makes an author (legacy rule). Nobody manages their own
  account or one of equal rank through administration; only super administrators appoint administrators; the last
  super administrator cannot leave. The first one is appointed by command (see DEVELOPMENT.md).
- **Administration API**: `/admin/users` (search, view, roles, suspension) and `/admin/audit`. Every change is in the
  audit log, which copies names and has no foreign keys.
- **Profiles** already hold the publishing right and restriction from the roadmap; `/me` reports
  `may_publish_directly` through the Phase 1 policy.
- **Frontend**: sign in, registration, forgotten and new password, email confirmation, account settings (profile,
  address, password, devices, sign out, deactivate, delete), a guard for private pages, the account link in the
  header, and silent session renewal in the API client. Each of these pages is a separate file loaded on demand.

### Checks run

Docker Desktop did not start on this computer (its engine never came up), so the two check commands were **not** run.
The same checks were run natively instead:

| Check | Result |
| --- | --- |
| Backend: ruff, ruff format, mypy (strict) | pass |
| Backend: pytest on PostgreSQL 16.2 (local) and a Redis stand-in (fakeredis) | 124 tests pass |
| The exit check: 6 roles × 6 administrative endpoints, plus a visitor for each | pass, inside the 124 |
| Migrations match the models and reverse cleanly | pass |
| Four deliberate mistakes: wider moderator role, no per-request suspension check, no reuse detection, no custom-header check | each caught by a test |
| Frontend: type freshness, ESLint, Prettier, TypeScript, Vitest, build | 47 tests pass |

Not checked: `tests/integration/test_worker.py` (a real Celery worker needs real Redis and does not run on Windows),
the whole stack in Docker, real SMTP, real Google sign-in, and the pages in a browser. Run
`docker compose -f docker-compose.dev.yml run --rm backend-tests` and `frontend-tests` before relying on this phase.

### Changes to the plan

- React Hook Form and Zod are still not added: the account forms are short and the API names every invalid field.
  They arrive with the editor in Phase 4.
- Expired sessions and one-time tokens are not cleaned up yet; that is a scheduled job for Phase 6.
- The audit log's database grants (INSERT and SELECT only) belong to the production setup in Phase 9.

## Audit and deployment, 2026-12-14

Phase 2's checks have now run in Docker: backend 139 tests, frontend 56. nginx, HTTPS, a production Compose file and
test accounts exist, ahead of Phase 9. What changed and what is still missing:
[PROJECT_TECHNICAL_AUDIT_AND_REFACTORING.md](PROJECT_TECHNICAL_AUDIT_AND_REFACTORING.md).

## Phase 3

Built: works (post, article, book), versions on save, categories, search, catalogue and public pages; chapters of
books (write, publish and unpublish one by one, delete); tags; a work keeps its address unless its title changes;
text and link-preview tags of works and chapters put into the page by nginx, `sitemap.xml` and `robots.txt`.

Still missing:

- Pictures inside a text: only covers of works can be uploaded (the text is plain).

Covers are files on the server's disk (`ESC_MEDIA_DIR`, the `media` volume in production), rewritten as WebP with
camera data removed. **Back the volume up with the database.** A cover's address is unguessable but not private:
whoever has it can open the picture of a draft too.

Also still missing:

- Search does not look inside chapters.
- A published post or article cannot be edited in place; it goes back to a draft first, and its comments stay.
- The crawler text is added by nginx only, so the Vite development server serves the page without it.

## Stories and pins

Added on 2026-12-20, outside the roadmap's phases: a work goes to a story from where it is read; stories open full
screen, can be liked and commented; an author pins up to three published works to the top of their page. Story
reactions do not yet send notifications, and there is no way to report or block a commenter.

Added on 2026-12-22: the writer's workshop got a plot map for each book (parts, chapters, subchapters; migration
0033) and a private notebook with folders and pinning. Old notebook entries and outlines are not imported. The
writer's-life simulator is still not ported.

## Draft code

The earlier draft is in `backend/draft/`. It is not part of the application. Each phase ports what it needs, with
tests, and deletes it from there.

## Known issues

- `supabase/duel_vote_credits.sql` is corrupted in the source archive (audit, M1). Left as it is.
- The main JavaScript bundle is 125 KB compressed. Account pages are split off (1-3 KB each); the shared part is
  mostly React, React Router and TanStack Query.
