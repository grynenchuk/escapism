# Project audit (Phase 0)

Date: 2026-12-11. Source: `escapism-main.zip` (no Git history included).

**How it was inspected.** All 184 SQL files were run against an empty local PostgreSQL 16 with Supabase stand-ins
(`tools/legacy-schema/`), and the resulting schema was queried. All 4 Edge Functions were opened; three were read
whole, `esc-literary-events-sync` in its main part. The browser code (1.17 MB) was searched, syntax-checked and
read selectively, not line by line. The live site and the production database were **not** accessed.

## Summary

1. **The product is a literary social network, not only a publishing platform.** Publications are a minority of the
   schema. Chats, duels, contests, a Mafia game and a virtual currency make up most of it, and the target
   requirements do not mention them.
2. **The repository cannot rebuild the production database.** One file is corrupted, files have no order, and some
   patch whatever function happens to be live. A schema dump is needed before migration work is trustworthy.
3. **Data protection is better than the code style suggests.** RLS covers every table, and every privileged function
   pins its `search_path`.
4. **Administration is one hard-coded user ID.** There are no roles.
5. **Publications are invisible to search engines.** The site is rendered in the browser, with no description,
   Open Graph tags, sitemap or robots.txt.

## Architecture today

| Area | Finding |
| --- | --- |
| Frontend | Plain HTML, CSS and JavaScript in `dist/`, about 60 ordered scripts sharing `window.*` globals. No build, package manifest, types or tests. Every script passes a syntax check |
| Largest files | `literary-ecosystem.js` 149 KB, `cloud.js` 97 KB, `community-events.js` 95 KB; `style.css` 542 KB with 447 lines using `!important` |
| Assets | `dist/` is 48 MB. City pictures are 0.7-3.9 MB each |
| Backend | Supabase. Business rules live in SQL functions, triggers and RLS policies; 181 distinct RPC names appear in browser code |
| Sign-in | Google only (PKCE). **There are no passwords to migrate** |
| Realtime | Shared chat and presence use Supabase Realtime |
| Deployment | Static files on ChatGPT Sites, published by hand. Pushing to GitHub does not deploy |
| PWA | Manifest and a push-only service worker. It caches nothing |

## Database (measured)

| | |
| --- | --- |
| Tables defined in the repository | 129, plus `author_state`, which is used but never defined |
| Foreign keys / without a supporting index | 223 / 112 |
| Indexes / RLS policies / triggers | 212 / 153 / 59 |
| `esc_*` functions / `security definer` | 281 / 262 |
| Storage buckets | 6, all private. Five allow 10 MB files; profile covers allow 500 KB |
| Scheduled jobs found | 7: push delivery and Mafia clock (every minute), knockouts (5 min), event reminders (10 min), auction (hourly), event import (daily), weekly topic. An eighth, monthly duel prizes, is in a file that did not apply |

Counts come from the 176 files that applied, so production will differ slightly.

## Findings

### Must resolve before migration

| # | Finding | Evidence |
| --- | --- | --- |
| M1 | `duel_vote_credits.sql` is corrupted: `$` where PostgreSQL needs `$$`. It cannot run as committed, and five more files depend on it, including `account_deletion_cascade.sql`. Repairing it in a temporary copy made all five apply. **Not changed in the repository** | rebuild log |
| M2 | No migration order or ledger. `esc_spark_roulette_spin` is redefined five times in different files, and `duel_reliability_ranking_prizes.sql` edits the text of whatever function is live | `supabase/` |
| M3 | Five `_draft` files sit beside final versions, with nothing recording which were applied | `*_draft.sql` |
| M4 | `author_state` holds notebooks and private drafts as one JSON document per user. Its structure is not documented here | `writing_creativity_counter.sql` |

### Security and privacy

| # | Severity | Finding |
| --- | --- | --- |
| S1 | High | The administrator is one UUID written into seven SQL files, an Edge Function and the browser code. Access cannot be delegated or revoked without editing functions |
| S2 | High | `account_deletion_cascade.sql` deletes spark audit rows with the account they mention, so deleting an administrator erases their audit trail |
| S3 | Medium | 405 uses of `innerHTML`, each relying on its author to escape. No Content-Security-Policy in the repository. No specific exploit was found or looked for |
| S4 | Medium | `supabase-js` loads from a CDN by major version only, without an integrity hash |
| S5 | Medium | The shared chat and forum are readable without signing in, including each author's account ID. Confirm this is intended |
| S6 | Low | Article comments and saves check that the article is published, but not that its author's profile is still public |
| S7 | Info | The keys in browser code are publishable ones. **No server secret was found in the repository** |

### Data

| # | Finding |
| --- | --- |
| D1 | Profile photos, post images and covers are base64 text inside rows, up to 500 KB each |
| D2 | Text has three encodings: plain, `[escfmt1]` (Markdown-like), `[escfmt2]` (HTML) |
| D3 | Posts have no title. Posts, articles and books are three unrelated models |
| D4 | Saved reading positions are free-form JSON: reading mode, page, chapter ID, page within chapter |

### Product gaps against the new requirements

| # | Gap |
| --- | --- |
| P1 | Books, articles, authors and communities have links (`/?book=<id>`), but all open the same page shell. Posts have no link |
| P2 | Authors publish instantly. There is no review |
| P3 | Search covers people and communities, not texts |
| P4 | No way to report content in the interface; the terms ask for an email instead |
| P5 | The admin panel has statistics, spark adjustment and a support inbox. It cannot manage content or accounts |

### Reusable

- The direction and genre taxonomy, the four reading fonts, the logo and the Ukrainian copy.
- RLS policies and SQL functions, as a precise statement of current business rules.
- Two good ideas to keep: "Живий аркуш", a real excerpt on the front page, and the book reader's settings.

## Configuration

Edge Functions read `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY`,
`POSTHOG_HOST`, `POSTHOG_PROJECT_ID` and `POSTHOG_PERSONAL_API_KEY`. Push keys and scheduler secrets are in database
tables. External services: Google sign-in, PostHog, Web Push, Google Fonts, jsDelivr, and five Ukrainian event sites
that are scraped daily.

## Not verified

Production schema, row counts, orphaned rows, bucket contents, whether the live site has runtime errors, and which
SQL files were applied.
