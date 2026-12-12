# API specification

**Status: design, except the health checks, the error format, and the Auth, Account, `/admin/users` and `/admin/audit`
endpoints, which exist (Phase 2).** For anything built, the
OpenAPI document (`backend/openapi.json`) is the reference, and the frontend's types are generated from it.

## Conventions

| Topic | Rule |
| --- | --- |
| Base | `/api/v1`, JSON, plural nouns |
| Success | The resource itself. Lists return `{"items": [...], "total": 123}` |
| Errors | `{"error": {"code": "invalid_transition", "message": "…", "fields": {"title": "…"}, "request_id": "…"}}`. `message` is Ukrainian and safe to show; `code` is for programs |
| Status codes | 200, 201, 204; 401 not signed in, 403 not allowed, 404 missing **or hidden**, 409 wrong state, 422 invalid, 429 too many |
| Paging | `limit` (max 100) and `offset` |
| Sorting, filtering | `sort` from a fixed list, named query parameters |
| Unknown fields | Refused with 422 |

## Authentication

- Access token: 15 minutes. Refresh token: 30 days, replaced on each use. Both in HttpOnly, Secure, SameSite=Lax
  cookies; the refresh cookie is sent only to `/api/v1/auth`. Nothing is kept in localStorage.
- Reusing a replaced refresh token revokes the whole session, with a short grace period for parallel tabs.
- Each request checks that the session and account are still active, so suspension applies immediately.
- Requests that change data need the header `X-Requested-With: escapism` and an `Origin` listed in
  `ESC_ALLOWED_ORIGINS`; otherwise 403 `bad_origin`.
- When the access cookie expires, the frontend calls `POST /auth/refresh` once and repeats the request.
- A replaced refresh token shown again within 30 seconds (two tabs refreshing together) gets a new access cookie only.
  Later, it ends the session (reason `reuse`).
- Sign-in, registration, letters and token use are rate limited per device and per account in Redis. If Redis is down,
  requests are let through.
- Suspended accounts cannot sign in (403 `suspended`). A deactivated account is restored when its owner signs in.
- Google sign-in uses PKCE and a signed state cookie. Without `ESC_GOOGLE_CLIENT_ID` and `_SECRET` the button returns
  to `/sign-in?error=google_unavailable`.

## Endpoints

| Area | Endpoints | Access |
| --- | --- | --- |
| Auth | `POST /auth/register`, `/login`, `/refresh`, `/logout`, `/verify-email`, `/verify-email/resend`, `/password/forgot`, `/password/reset`; `GET /auth/google`, `/auth/google/callback` | public, rate limited |
| Account | `GET, PATCH, DELETE /me`; `POST /me/deactivate`, `/me/password`; `GET /me/sessions`, `DELETE /me/sessions/{id}` | own account |
| Publications | `GET /works`, `/works/{slug}`, `/works/{slug}/chapters/{n}`, `/works/{id}/related` | public |
| Discovery | `GET /home`, `/categories`, `/tags`, `/authors`, `/authors/{slug}`, `/search`, `/search/suggestions` | public |
| Marks | `PUT, DELETE /works/{id}/like`, `/works/{id}/bookmark`, `/authors/{id}/follow`; `PUT /works/{id}/progress` | signed in |
| Library | `GET /me/bookmarks`, `/me/history`; `/me/collections` and their items | own data |
| Comments | `GET, POST /works/{id}/comments`; `PATCH, DELETE /comments/{id}`; `POST /comments/{id}/reports` | read public, write with an open profile |
| Writing | `GET, POST /me/works`; `GET, PATCH, DELETE /manage/works/{id}`; `/manage/works/{id}/chapters`, `/versions`, `/transitions` | owner or editor |
| Media | `POST /media` | signed in |
| Notifications | `GET /me/notifications`, `POST /me/notifications/read`, `PATCH /me/notification-preferences` | own data |
| Editorial | `GET /editorial/submissions`; `PUT, DELETE /editorial/works/{id}/featured`; `/editorial/collections` | `work.review`, `work.feature` |
| Administration | `/admin/overview`, `/analytics`, `/works`, `/works/bulk`, `/users`, `/users/{id}/roles`, `/users/{id}/suspension`, `/categories`, `/tags`, `/comments`, `/reports`, `/media`, `/announcements`, `/settings`, `/audit`, `/jobs`, `/jobs/{id}/retry`, `/health` | one permission each |

Publishing without review is refused with 403 and the code `review_required` or `publishing_restricted`.

One endpoint changes publication status: `POST /manage/works/{id}/transitions` with the target status, a message
and, for scheduling, a time. It refuses moves that the workflow does not allow.

## Outside `/api`

`/sitemap.xml`, `/robots.txt`, `/health/live`, `/health/ready`, server-rendered public pages, and permanent redirects
from legacy links (see [DATA_MIGRATION_PLAN.md](DATA_MIGRATION_PLAN.md#links)).
