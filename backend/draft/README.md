# Draft code, not part of the application

Written before the current requirements. Each phase ports what it needs into `app/`, with async sessions and tests,
and deletes it from here. Nothing imports this folder, and linters and Docker images skip it.

| Phase | Ports |
| --- | --- |
| 2 | users, sessions, auth, people, email, audit |
| 3 | works, chapters, taxonomy, media, search, views, text handling |
| 4 | reading, collections, comments |
| 5 | workflow, editorial, admin statistics, settings |
| 6 | notifications, maintenance |
