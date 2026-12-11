# Implementation roadmap

Each phase ends with tests run, results reported, and [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md)
updated. A phase is finished only when its exit check passes.

| Phase | Delivers | Exit check |
| --- | --- | --- |
| 0. Audit | These documents | Your approval |
| 1. Foundation | Async database layer, module structure, errors, logging, design tokens, React shell, Docker for development, CI-ready checks | Both applications start in Docker; lint, types and tests pass |
| 2. Accounts | Registration, Google, verification, reset, token rotation, roles, protected routes | Permission tests for every role |
| 3. Publishing | Works, chapters, versions, categories, tags, media, search, public pages and SEO | A visitor finds and reads a work; its HTML contains the text |
| 4. Readers and authors | Library, progress, collections, reading settings, editor, submission | Scenarios 5-8 and 11 of the requirements |
| 5. Editorial and admin | Review, scheduling, curation, moderation, all admin sections, audit log | Scenarios 9-15 |
| 6. Background work | Email, notifications, scheduling, images, analytics, cleanup, monitoring | Failure, retry and duplicate tests |
| 7. Migration | Importer, verification report, redirects | Verified import of a staging copy |
| 8. Quality | End-to-end suite, nine viewport widths, accessibility, security, performance | Full suite passes |
| 9. Production | Compose for production, backups, restore drill, guides | A backup restored successfully |

Phase 6 is mostly built alongside 2-5, because those features need jobs. The phase then completes and hardens it.

## Decisions

| # | Question | Status |
| --- | --- | --- |
| 1 | What happens to chats, communities, contests, duels, sparks, the Mafia game and the other modules outside the requirements? | **Decided.** The literary core is built first and the current site stays live. Each module is decided (port or retire) before cutover |
| 2 | Who may publish without review? | **Decided**, see below |
| 3 | Can you provide a schema-only production dump? | **Open.** Needed by Phase 7, useful from Phase 3. No personal data |
| 4 | What exactly counts as approving a new author? | **Open**, needed by Phase 5. Until decided, a member of the editorial team grants the right by hand |

### Who may publish without review

| Author | Result |
| --- | --- |
| Has published works on the current site | Keeps instant publishing |
| Newly registered | No automatic right. Works go through review |
| New, after approval | Receives the right, according to policy |
| Temporarily restricted | Cannot publish until the restriction is lifted |

Two consequences, worked out from these rules:

- A restriction suspends the right and does not cancel it. Lifting it gives the right back.
- An existing account without any published work counts as new.

## Main risks

| Risk | Response |
| --- | --- |
| Losing the community by dropping social features | Each module is decided before any cutover |
| Scope: nine phases, five workspaces, 18 admin sections | Each phase is usable and reviewable alone |
| Uncertain production schema | Decision 3 |
| Weak Ukrainian search | Tested with real word forms in Phase 3 |
