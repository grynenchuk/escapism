# Data migration plan

**Status: plan. The importer is not written.** It belongs to Phase 7 and needs your approval before any run against
real data.

## Principle

Restore a dump of production into a separate PostgreSQL server. Legacy tables stay in `public`, the new ones live in
`app`. The importer reads `public` and inserts into `app`. It never updates or deletes legacy rows, and production is
only ever read.

## Mapping

| Legacy | New | Notes |
| --- | --- | --- |
| `auth.users` | `users` | Same UUID, email and registration date |
| `auth.identities` (Google) | `users.google_sub` | People sign in with the same Google account |
| `esc_public_profiles` | `profiles` | base64 photo becomes a file |
| `esc_share_links` (authors) | `profiles.slug` | Otherwise made from the alias |
| `esc_public_posts` | `works` (post) | Same UUID. First line becomes the title and is marked as generated |
| `esc_literary_articles`, `esc_author_books` | `works` (article, book) | Same UUID |
| `esc_book_chapters` | `chapters` | Same UUID and order |
| `esc_post_feedback`, `esc_feedback_replies`, `esc_article_comments` | `comments` | Same UUID, threads kept |
| `esc_feedback_likes` | `comment_likes` | |
| `esc_post_likes`, the three `*_saves`, `esc_author_follows`, `esc_comment_blocks` | matching tables | Original dates where legacy has them |
| `esc_book_reading_progress` | `reading_progress` | Keeps the chapter. Page numbers depend on the old layout, so the place within it is approximate |
| `esc_book_views` | `work_daily_views` | By date of first view |
| `esc_legal_consents` | `legal_consents` | |
| authors with at least one published work | `profiles.publishing_right` = `existing_author` | Posts, articles and books all count. Other accounts get no right |
| hard-coded administrator | role `SUPER_ADMINISTRATOR` | Assigned once, by command |

Columns without a counterpart (ISBN, publisher, purchase link, feedback preference, attachments) are kept on the
work in `legacy_meta`. Published works stay published; nobody's existing work goes back to review.

## Links

| Legacy | New (permanent redirect) |
| --- | --- |
| `/?author=<slug or id>` | `/authors/<slug>` |
| `/?book=<id>`, `/?article=<id>` | `/works/<slug>` |
| `/?community=…`, `/?section=…`, `/?contest=…` | Depends on the decision for those modules |
| `/about.html`, `/privacy.html`, `/terms.html` | `/about`, `/privacy`, `/terms` |

## Steps

1. You provide a **schema-only** dump. It resolves M1-M4 in the audit and contains no personal data.
2. Compare it with the repository, then write the importer and test it on generated rows in the real structure.
3. Restore a full dump on a staging server you control. Copy the storage buckets.
4. Dry run: counts, problems, rollback.
5. Import, then verify: source rows = imported + skipped, with a reason for every skipped row; no orphans; a sample
   of texts compared character by character after decoding. Any mismatch fails the run.
6. You review the result on staging.
7. Cutover, only on your approval: legacy read-only, final dump, repeat 5, switch DNS.

## Rollback

Before cutover, drop `app`. After it, point DNS back to the legacy site, which was not modified. Anything written in
the new system after cutover would need exporting, so decide within about 48 hours.

## Risks

| Risk | Response |
| --- | --- |
| Production differs from the repository (certain, given M1) | Step 1 |
| `author_state` contains private drafts in an unknown structure | Not imported until inspected; the owner's copy stays in the legacy table |
| Spark balances belong to users | Not imported until that module is decided, then reconciled against the ledger |
| Files in private buckets | Copied with their paths; access rules are rewritten per module |
