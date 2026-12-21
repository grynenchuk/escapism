# Communities & Events: план і контракт

Складено 2026-12-19. Це спільний контракт для паралельних сесій: назви полів і шляхів не змінюються без запису тут.

## Джерело вимог

Master prompt «Communities & Events Ecosystem» отримано **неповним**: текст обривається на пункті 10 списку типів
подій («C…»). Відомі розділи 1 і 2.1–2.2. Для команд, учасників, журі, конкурсів, заявок, оцінювання, голосування,
рейтингів і нагород є тільки назви. 2026-12-19 замовник підтвердив, що інших вимог поки немає, тому етапи C–E нижче
спроєктовано на розсуд виконавця: це припущення, які замовник може змінити.

## Зміни після повних вимог (мають перевагу над рештою файлу)

2026-12-19 отримано повні вимоги (два документи: Communities & Events та Social Network & Content). Припущення, що
суперечать наведеному нижче, скасовані. Повний аналіз і проєкт етапів C–F готує сесія архітектора.

Етап A/B, врахувати зараз:

- Тип події `community` додається до списку (це десятий тип).
- Статус зберігається як `draft` | `published` | `cancelled` | `archived`. `registration_open`, `registration_closed`,
  `upcoming`, `live`, `completed` обчислюються; нові поля `registration_opens_at`, `registration_closes_at`
  (nullable). `POST /events/{slug}/archive` — лише для скасованих і завершених.
- Нове поле `registration_mode`: `open` | `approval` | `invite`. Статус учасника: `going` | `waitlist` | `pending` |
  `invited`. `PATCH` `DELETE /events/{slug}/participants/{user_slug}` (схвалити, відхилити, прибрати),
  `POST /events/{slug}/invitations`.
- Обране: `PUT` `DELETE /events/{slug}/favourite`, `GET /events?mine=favourite`; у відповіді `is_favourite`.
- Ролі спільноти: `owner` | `admin` | `moderator` | `member` (замість `organizer`). Події створюють `owner` та `admin`.
- Приватність спільноти: `public` | `private` | `hidden` (hidden немає в каталозі, вступ лише за запрошенням).
  Статус членства: `active` | `pending` | `invited` | `blocked`; `POST /communities/{slug}/invitations`.
- Спільнота має ще `tags`, `rules`, `language`, аватар і обкладинку (ті самі правила зображень, що й у подій:
  `POST` `GET` `DELETE /communities/{slug}/images/{avatar|cover}`).

Пізніші етапи: ролі `coordinator` і `jury_chair`, призначення суддів і конфлікт інтересів, шаблони критеріїв, версії
та файли заявок, етапи конкурсу, командна участь, номінації, сертифікати, повторювані події, нагадування, спільні
події кількох спільнот; соціальна частина (пости, опитування, стрічка, реакції, медіа, сповіщення, модерація) —
розширенням наявних `modules/social` і `follows`, без дублювання.

## Що вже є і чого немає

| Що | Стан у новій платформі (`backend/`, `frontend/`) |
| --- | --- |
| Communities | Лише зразковий вміст у `frontend/src/pages/community/CommunityPage.tsx`; членство в localStorage |
| Events | Лише зразковий вміст на тій самій сторінці |
| Teams, Participants, Jury, Competitions, Submissions, Evaluation, Voting, Leaderboards, Awards | Немає |

Правила старого сайту (тільки читати): `supabase/community*.sql`, `supabase/contest_*.sql`, `dist/community*.js`,
`dist/literary-communities.js`, `dist/contest*.js`. Рішення 1 з IMPLEMENTATION_ROADMAP.md для спільнот і подій:
переносимо.

## Етапи

| Етап | Зміст | Стан |
| --- | --- | --- |
| A | Communities + Events: backend | У роботі |
| B | Communities + Events: frontend | У роботі, паралельно з A |
| C | Команда організаторів і ролі | Після A |
| D | Конкурси, заявки, журі, оцінювання, голосування | Після C |
| E | Рейтинги, результати, нагороди | Після D |

## Власність файлів

Обидві сесії працюють в одній робочій теці. **Нічого не комітити й не перемикати гілки.**

- Backend-сесія: тільки `backend/`.
- Frontend-сесія: тільки `frontend/`.
- `docs/` крім цього файлу не чіпати; цей файл змінювати лише в розділі, що стосується своєї частини.

## Модель даних (етап A)

Модулі `backend/app/modules/communities` і `backend/app/modules/events`, розкладка за DEVELOPMENT.md.
Міграції `0011_communities` і `0012_events`, схема `app`. Значення enum захищені CHECK-обмеженнями.

**communities**: id, slug (унікальний), name, summary (≤240), description, category, privacy
(`public` | `private`), owner_id, created_at, updated_at.
**community_members**: community_id, user_id, role (`owner` | `organizer` | `member`), status
(`active` | `pending`), joined_at.

**events**: id, slug, title, summary (≤240), description, category, tags (список), type, status
(`draft` | `published` | `cancelled`), privacy (`public` | `unlisted` | `community`), starts_at, ends_at
(timestamptz), timezone (IANA), format (`offline` | `online` | `hybrid`), location, online_url (тільки http/https),
organizer_id, community_id (nullable), capacity (nullable = без обмежень), terms, price_minor (nullable = безкоштовно),
currency. Оплати немає: ціна лише показується.
**event_participants**: event_id, user_id, status (`going` | `waitlist`), joined_at.
**event_images**: id, event_id, kind (`cover` | `gallery`), position, content_type, data.

`type`: `social`, `meetup`, `competition`, `tournament`, `hackathon`, `workshop`, `conference`, `exhibition`,
`educational`, `other`. Десятий тип із вимог невідомий (обрив тексту).

`phase` обчислюється, не зберігається: `upcoming` | `ongoing` | `finished`.

## Правила

- Створювати спільноту чи подію може будь-який увійдений користувач із публічним профілем.
- Подію в спільноті створюють її `owner` та `organizer`.
- Чернетку бачить лише організатор; це і є попередній перегляд. Публікація — окрема дія з перевіркою обовʼязкових полів.
- Приватна спільнота: видно картку, вступ за запитом; її події `community` бачать тільки активні учасники.
- Приховане від людини повертає 404, а не 403.
- Місця не перевищуються при одночасних запитах (блокування рядка); зайві йдуть у `waitlist`, перший із черги займає
  звільнене місце.
- `online_url` приватної події віддається тільки учасникам та організатору.
- Власник не може вийти зі своєї спільноти. Модерація (`comment.moderate`) може приховати чи видалити чужий вміст.

## API (`/api/v1`)

Списки — `Page{items,total}` з `limit`, `offset`. Зміни — тільки для увійдених.

| Метод і шлях | Що |
| --- | --- |
| `GET /communities?q&category&mine` / `POST /communities` | список / створити |
| `GET` `PATCH` `DELETE /communities/{slug}` | одна спільнота |
| `PUT` `DELETE /communities/{slug}/membership` | вступити чи подати запит / вийти |
| `GET /communities/{slug}/members?status` | учасники |
| `PATCH` `DELETE /communities/{slug}/members/{user_slug}` | прийняти, змінити роль / прибрати |
| `GET /events?q&type&category&phase&community&mine` / `POST /events` | список / створити чернетку |
| `GET` `PATCH` `DELETE /events/{slug}` | одна подія |
| `POST /events/{slug}/publish`, `POST /events/{slug}/cancel` | зміна статусу |
| `PUT` `DELETE /events/{slug}/participation` | взяти участь / скасувати |
| `GET /events/{slug}/participants` | учасники |
| `POST /events/{slug}/images?kind=cover\|gallery` | тіло запиту — самі байти, `Content-Type: image/jpeg\|png\|webp`, ≤900 КБ |
| `GET /events/{slug}/images/{id}`, `DELETE` те саме | віддати / прибрати |

Відповіді містять поля моделі, а також: для спільноти `members_count`, `my_role`, `my_status`; для події `phase`,
`participants_count`, `waitlist_count`, `my_status`, `can_manage`, `organizer`, `community`, `cover_url`, `images`.

## Етапи C–E (припущення)

Модуль `events` отримує команду; конкурсна частина — окремий модуль `competitions`. Міграції `0013_event_team`,
`0014_competitions`, `0015_results`. Правила старих конкурсів (`supabase/contest_*.sql`) — довідка, не вимога.
Турнірні сітки, дуелі, командні заявки та грошові призи не входять.

**C. Команда.** **event_team**: event_id, user_id, role (`organizer` | `co_organizer` | `moderator` | `jury`), status
(`invited` | `accepted` | `declined`). Організатор керує всім і командою; співорганізатор — подією та заявками;
модератор — заявками й учасниками; журі — тільки оцінює. Журі не може подавати роботу в тому ж конкурсі.
`can_manage` — для organizer і co_organizer.

- `GET` `POST /events/{slug}/team`, `PATCH` `DELETE /events/{slug}/team/{user_slug}`, `PUT /events/{slug}/team/me`
  (прийняти чи відхилити запрошення).

**D. Конкурс** належить події (одна подія — кілька конкурсів).

- **competitions**: id, event_id, title, description, submissions_open_at, submissions_close_at, voting_close_at,
  scoring (`jury` | `public` | `mixed`), jury_weight (0–100, для `mixed`), blind (bool), max_per_author,
  results_published_at.
- **criteria**: id, competition_id, name, max_score, weight, position.
- **submissions**: id, competition_id, author_id, title, body, work_id (nullable, лише власний опублікований твір),
  status (`submitted` | `withdrawn` | `disqualified`), created_at.
- **scores**: submission_id, criterion_id, juror_id, value, comment; унікально за трійкою.
- **votes**: competition_id, submission_id, user_id; один голос на людину за заявку, за свою голосувати не можна.

Стадія обчислюється: `upcoming` → `submissions` → `voting` → `closed` → `published`. Заявки редагуються лише до
закриття прийому; оцінки й голоси — лише у `voting`. До `published` чужі оцінки та лічильники голосів не видно.
За `blind` автора заявки до `published` не бачать журі та глядачі.

- `GET` `POST /events/{slug}/competitions`; `GET` `PATCH` `DELETE /competitions/{id}` (критерії в тілі).
- `GET` `POST /competitions/{id}/submissions`; `PATCH` `DELETE /submissions/{id}`;
  `POST /submissions/{id}/disqualify`.
- `PUT /submissions/{id}/scores`; `PUT` `DELETE /submissions/{id}/vote`.

**E. Результати.** Бал журі: середнє між суддями зважених відсотків за критеріями (0–100). Публічний бал: голоси
заявки / найбільша кількість голосів × 100. `mixed` = за `jury_weight`. Однаковий бал — однакове місце.
**awards**: id, competition_id, submission_id, title, place.

- `GET /competitions/{id}/leaderboard` (до публікації — тільки для тих, хто керує).
- `POST /competitions/{id}/publish-results` (після `closed`, незворотно, фіксує місця); `POST` `DELETE
  /competitions/{id}/awards`.

**Інтерфейс:** блок конкурсів на сторінці події, `/competitions/:id` (заявки, голосування, рейтинг, переможці),
кабінет журі `/competitions/:id/judging`, керування командою в редакторі події, нагороди в профілі автора
(`GET /authors/{slug}/awards`).

## Інтерфейс (етап B)

Маршрути: `/community` (наявна сторінка, зразкові клуби й події замінити справжніми; stories лишаються),
`/communities/:slug`, `/communities/new`, `/events`, `/events/:slug`, `/events/new`, `/events/:slug/edit`.
Мова інтерфейсу — українська, наявна дизайн-система, телефон і компʼютер, стани завантаження, порожньо й помилка.

## Backend (етап A): як реалізовано

Точні форми — у `backend/openapi.json` (експортовано 2026-12-19). Тут лише те, чого з нього не видно або що
відрізняється від тексту вище чи припущень frontend.

**Форми**
- Учасники спільноти: `{user:{alias,slug,appearance}, role, status, joined_at}`; події — `{user, status, joined_at}`.
- Подія приймає й віддає `community_id` (не slug); `community` у відповіді `{id,slug,name,privacy}`.
- `online_url` — `null`, коли його немає або глядачеві ще не можна.
- `phase`: `upcoming` | `live` | `completed` (і для чернеток та скасованих — за датами). `registration_open`: bool —
  чи триває запис зараз. `registration_open`/`closed` зі статусів вимог — це поле, окремого статусу немає.
- `GET /events?mine=true|favourite`; `?community=<slug>`.
- Помилки форм мають `error.fields` з назвами полів API (публікація, дати, `capacity`, `community_id`).
- Спільнота: `tags`, `rules`, `language` (типово `uk`), `avatar_url`, `cover_url` (з `?v=`, придатні для `<img src>`).
  Завантаження: `POST /communities/{slug}/images/{avatar|cover}` замінює попереднє; `DELETE` — те саме.
- `PUT /membership` і `PUT /participation` повертають спільноту чи подію; `DELETE` — 204.
- `POST …/invitations` `{user_slug}` (лише люди з публічним профілем) повертає учасника.

**Правила, яких не було в тексті**
- `PATCH` учасника спільноти: `{status:"active"|"blocked"}` або `{role:"admin"|"moderator"|"member"}`. Діяти можна
  лише на нижчу роль і надавати лише нижчу за свою. `DELETE` прибирає, відхиляє запит, відкликає запрошення чи знімає
  блокування. Налаштування й події — `owner`, `admin`; `privacy` змінює тільки `owner`.
- Запрошення в спільноту приймається `PUT /membership`, відхиляється `DELETE`.
- Список учасників приватної та прихованої спільноти — лише її учасникам; не-`active` — лише модераторам і вище.
  Приховані профілі видно тільки керівникам.
- `PATCH` учасника події: `{status:"going"}` — схвалити запит чи підняти з черги (409 `full`).
- У `invite` без запрошення — 403 `invite_only`; поза вікном запису — 409 `registration_closed`; запрошення вікном не
  обмежене. Якщо подію перемкнути на `open`, запити `pending` стають у чергу.
- Запросити в подію `community` можна лише учасника спільноти (409 `not_member`).
- `online_url` відкрито всім лише для `public` + `open`; інакше — організаторові та `going`.
- Модератор сайту (`comment.moderate`) може скасувати й видалити будь-яку не-чернетку, видалити спільноту та
  зображення.
- Галерея — до 10 фото. Перенести опубліковану подію в іншу спільноту не можна.

**Не зроблено:** спільне сховище `media` (конфлікт 6 архітектури), soft delete (конфлікт 9: видалення тверде),
передача володіння спільнотою. Власник спільноти не може керувати чужою подією у своїй спільноті.

Перевірено 2026-12-19: ruff, mypy strict і 184 тести pytest проходять у Docker. Приклади спільнот і подій додає
`seed-test-works` (отже й `python tools/stack.py seed`).

## Backend: лінійні конкурси (як реалізовано)

Специфікація — `docs/LINEAR_CONTESTS.md`; модуль `modules/contests`, міграція `0013_contests`. Додано понад неї:
- кураторство передає адміністратор: `PATCH /contests/{slug}` з `curator_slug`;
- назви творів одного автора в конкурсі різні (нагороди розрізняються за назвою);
- прибраний куратором твір і далі враховується в ліміті заявок автора;
- `ContestOut` також має `status`, `curator`, `my_entries_count`;
- чернетку бачать лише куратор і адміністратор, скасований конкурс відкритий за посиланням, але не в списку.

Не зроблено: куратор не може прибрати твір після кінця голосування (так у специфікації).

## Backend: пакети B1–B3 (як реалізовано)

Міграції `0014_media`, `0015_event_team`, `0016_posts`. Зміни API лише додаткові, старі адреси зображень працюють.

Відхилення від архітектури:
- мініатюр немає: `/media/{id}/thumb` віддає саме зображення (для мініатюр потрібна бібліотека обробки зображень);
- `POST /media` без `purpose`: пряме завантаження лише для дописів;
- допис має тип `post` або `announcement` (другого документа вимог із повним переліком типів у репозиторії немає);
- модуль `media` не чистить EXIF із зображень;
- адміністратор (`event.manage_any`) керує будь-якою подією, крім чужих чернеток;
- конкурсами тепер керують куратор і `event.manage_any`, редактори більше ні.

Не зроблено в цих пакетах: сповіщення про згадки й запрошення (B4), приховування та скарги (B7), репости,
збережене, опитування (B8).

## Backend: SEO (docs/SEO_AI.md)

Модуль `seo`, без міграцій і без змін контракту API. Нова змінна `ESC_SHELL_SOURCE`. Відхилення від специфікації:

- `robots.txt` закриває `/api/`, але дозволяє публічні читальні адреси API: інакше пошуковик, що виконує
  JavaScript, не зможе намалювати сторінку;
- приватна спільнота віддає 404 (картка з назвою лишається доступною в самому застосунку);
- перенаправлень 301 немає: адреси творів, подій, конкурсів і спільнот не змінюються;
- дописи не мають серверних сторінок (їх немає в переліку адрес).

Залишилось (frontend): nginx, заголовки на клієнті, `noindex` особистих сторінок, зображення, `smoke`.

## Backend: B4, сповіщення (як реалізовано)

Міграція `0021_notifications`. Один модуль запису `social/notify.py`, читання — `social/inbox.py`.
`GET /notifications` лишається масивом; записи згруповані, поля лише додані. Видимість перевіряється під час
читання: хто втратив доступ до допису, спільноти чи події, не бачить і сповіщення про них.

Відхилення від архітектури:
- `actor_id` лишився обовʼязковим (для результатів конкурсу — куратор), щоб не ламати контракт;
- налаштування діють лише для каналу `in_app` і значень `instant`/`off`; вимкнене сповіщення не створюється;
- листів, дайджестів, push і нагадувань про початок події ще немає;
- запрошення спільноти стати співорганізатором події сповіщення не створює;
- відповідь на запрошення та вступ не позначають сповіщення прочитаним.
