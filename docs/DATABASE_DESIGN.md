# Database design

PostgreSQL 16, schema `app`. Legacy tables stay in `public` in the same database until every module is decided, so
the importer reads them with plain SQL.

**Status.** `jobs` exists, and since Phase 2 `users`, `profiles`, `user_roles`, `legal_consents`, `sessions`,
`user_tokens` and `audit_log`. The other tables are designed but not created; each arrives with the phase that uses it.
✓ marks tables that have draft models in `backend/draft`, ＋ marks what the draft lacks.

## Conventions

- `uuid` primary keys, so legacy identifiers are kept unchanged. All times are `timestamptz`, stored in UTC.
- Constraints named by pattern: `fk_works_author_id`, `uq_profiles_slug`.
- Every foreign key has an index, or is the leading column of one.
- JSONB only for open-ended documents: reader settings, job payloads, audit details, unmapped legacy columns.
- Soft deletion only for comments, so replies keep their thread.

## Tables

| Area | Tables | Notes |
| --- | --- | --- |
| Accounts | ✓ `users`, `profiles`, `user_roles`, `legal_consents`, `user_tokens` | Case-insensitive unique email. `google_sub` links legacy accounts. ＋ deactivation status, `author_verified_at`, comment restriction, `publishing_right` (`existing_author`, `approved` or empty), who granted it and when, publishing restriction with its reason |
| Sessions | ✓ `sessions` | ＋ refresh-token family: current hash, previous hash, rotation time, revocation reason |
| Taxonomy | ✓ `directions`, `genres`, `tags`, `work_tags` | ＋ Replace the first two with one `categories` table: `parent_id`, `slug`, `position`, SEO title and description. Legacy keys are kept |
| Publications | ✓ `works`, `chapters`, `work_events` | `works.format` is post, article or book. ＋ SEO title and description, `work_versions` |
| Curation | ＋ `featured_authors`, `curated_collections`, `curated_collection_items` | Homepage content chosen by editors |
| Reading | ✓ `likes`, `bookmarks`, `follows`, `reading_progress`, `collections`, `collection_items` | ＋ exact position within a chapter |
| Comments | ✓ `comments`, `comment_reports`, `comment_blocks` | ＋ `comment_likes`, which legacy has and the draft missed |
| Media | ✓ `media` | ＋ storage backend and object key |
| System | ✓ `notifications`, `announcements`, `jobs`, `audit_log`, `site_settings`, `work_daily_views` | ＋ `notification_preferences` by type |

## Rules enforced by the database

- A published work has `published_at`; a scheduled work has `scheduled_for`.
- One like, bookmark, follow or report per person and target (composite keys).
- Nobody follows themselves. Reading progress is 0-100.
- `jobs.dedupe_key` is unique: asking twice for the same work creates one job.
- `audit_log` has no foreign keys. Entries copy names, so they survive account deletion (fixes S2). The application's
  database role gets INSERT and SELECT on it, but not UPDATE or DELETE.

## Deletion

| Deleting | Removes | Keeps |
| --- | --- | --- |
| An account | profile, works, comments, marks, sessions | audit entries |
| A work | chapters, versions, comments, marks | audit entries |
| A category | nothing: refused while in use | |
| A media file | its copies; covers become empty | |

## Search

Generated `tsvector` columns on works and chapters, with GIN indexes, plus trigram indexes on titles and author
names. PostgreSQL has no Ukrainian stemmer, so query words are shortened and matched by prefix. This costs some
precision. Revisit if the catalogue passes roughly 100,000 works.

## Migrations

Alembic, each reversible, which a test checks by reversing all of them. Autogeneration is limited to
`app`, so it can never propose changes to legacy tables.
