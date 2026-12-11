# Implementation progress

Updated 2026-12-11.

| Phase | Status |
| --- | --- |
| 0. Audit | Complete, approved |
| 1. Foundation | Complete |
| 2. Accounts | Next |
| 3-9 | Not started |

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

## Draft code

The earlier draft is in `backend/draft/`. It is not part of the application. Each phase ports what it needs, with
tests, and deletes it from there.

## Known issues

- `supabase/duel_vote_credits.sql` is corrupted in the source archive (audit, M1). Left as it is.
- The JavaScript bundle is 112 KB compressed before any feature exists. Pages must be split by route from Phase 2.
