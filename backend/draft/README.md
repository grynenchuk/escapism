# Draft code, not part of the application

Written before the current requirements. Each phase ports what it needs into `app/`, with async sessions and tests,
and deletes it from here. Nothing imports this folder, and linters and Docker images skip it.

| Phase | Ports |
| --- | --- |
| 2 | **Done.** Ported and deleted: security, auth, people, audit, access, the users repository |
| 3 | works, chapters, taxonomy, media, search, views, text handling |
| 4 | reading, collections, comments |
| 5 | workflow, editorial, admin statistics, settings |
| 6 | notifications, maintenance |

Left from Phase 2 on purpose: `models/users.py` and `schemas/accounts.py` still describe profile fields (photo, story,
city, reader settings) that arrive in Phases 3-4; `services/email.py` keeps notification letters for Phase 6;
`core/text.py` keeps text handling for Phase 3 (`slugify` is already in `app/core/text.py`).
