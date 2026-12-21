# Communities, Events і соціальна платформа: архітектура

Складено 2026-12-19 за [вимогами](COMMUNITIES_EVENTS_REQUIREMENTS.md) (далі «CE §n» — перший документ, «SN §n» —
другий). Контракт етапів A/B — [COMMUNITIES_EVENTS_PLAN.md](COMMUNITIES_EVENTS_PLAN.md). Для етапів C і далі цей
файл замінює розділ «Етапи C–E (припущення)» плану. Код не змінювався.

Зміст: 1. Що вже є · 2. Конфлікти з роботою A/B · 3. Аналіз прогалин · 4. Принципи · 5. ERD · 6. Права ·
7. Стани й розрахунки · 8. API · 9. UX · 10. Робочі пакети · 11. Рішення замовника.

## 1. Що вже є (використати, не дублювати)

| Механізм | Де | Стан і межі |
| --- | --- | --- |
| Акаунти, сесії, ролі, дозволи | `modules/auth`, `modules/users/permissions.py` | 6 глобальних ролей; права перевіряють сервіси через `require()` |
| Профіль | `users.Profile` | alias, slug, bio, `is_public`, `appearance` (куплені аватарні рамки, обкладинки). Немає завантаженого аватара, інтересів, посилань, налаштувань приватності |
| Пости й коментарі | `modules/social` `posts` | Одна таблиця: відповідь = пост з `parent_id`/`root_id`; може посилатись на твір, мати `quote`, `topic`. Кореневий пост **вимагає** твір або тему; лише текст; редагування немає; видалення тверде й каскадне |
| Реакції | `post_likes` | Тільки «вподобання» |
| Стрічка | `GET /feed?scope=all\|following` | Курсор за `created_at`; правило видимості `_visible_posts` у `social/service.py` |
| Сповіщення | `social.notifications` | `like`, `reply`, `follow`; `actor_id` обовʼязковий і не дорівнює отримувачу; лише в застосунку; групування й налаштувань немає |
| Приватні повідомлення | `conversations`, `messages` | Двоє учасників, до 2000 знаків |
| Підписки, пошук людей | `modules/follows` | Підписка на людину без підтвердження; блокувань немає |
| Stories | `modules/stories` | Поширення твору на 24 год |
| Зображення | `shop_media` (PNG/JPEG/WEBP ≤512 КБ у БД, тіло запиту = байти) | Лише для крамниці; файлового сховища немає; nginx: тіло ≤1 МБ, CSP `img-src 'self' data:` |
| Фонові задачі | `modules/jobs`, `workers/handlers.py`, Celery beat | `enqueue(dedupe_key, delay)` — готова основа для листів і нагадувань |
| Аудит | `modules/audit.record()` | Пише все; читати може лише `audit.view` |
| Ліміти запитів | `api/rate_limit.py` | Лише для auth; при відмові Redis пропускає запит |
| Винагороди | `wallet/rewards.py` | Досягнення та Sparks |
| Загальний чат, «Відкриття», тиндер | `features/chat`, `features/discovery` | Лише localStorage; у ці вимоги не входять |
| Сторінка «Спільнота» | `pages/community/CommunityPage.tsx` | Зразкові дані; замінює етап B |

Модерації контенту (скарги, черга, приховування, апеляції) немає; є лише дозвіл `comment.moderate`.

## 2. Конфлікти роботи A/B з вимогами

Знімок 2026-12-19, під час роботи A/B. Backend зʼявився, поки писався документ, і його `models.py` та міграції
`0011`/`0012` відповідають **початковому** контракту (пункти 1–5 ще не враховані, крім типів: там `other` без
`community`); frontend-типи теж. Пункти 1–5 описані в розділі плану «Зміни після повних вимог» — **перед прийманням
A/B перевірити, що їх виконано**; поки міграції не закомічені, їх можна змінювати на місці.

| № | Початковий контракт | Вимоги | Що зробити |
| --- | --- | --- | --- |
| 1 | Типи без `community` | CE §2.2 | У плані; перевірити `TYPE_LABELS` |
| 2 | `draft\|published\|cancelled`, `phase` | CE §2.3: 9 статусів | У плані (`archived`, обчислювані стани, вікно реєстрації) |
| 3 | Участь `going\|waitlist` | CE §2.4: схвалення, запрошення, обране | У плані. Командна реєстрація — пакет B5 |
| 4 | Ролі `owner\|organizer\|member`, `public\|private` | CE §9.2–9.3 | У плані. Перевірити `features/communities/types.ts` |
| 5 | Спільнота без обкладинки, правил, тегів, мови | CE §9.1 | У плані |
| 6 | `event_images` і зображення спільнот окремо | SN §7: одна медіасистема | **Відкрито.** Якщо A ще не завершено — одразу зробити `media`; інакше B1 переносить дані міграцією `0013`. Адреси `/images` лишити |
| 7 | `events.organizer_id` — єдиний керівник | CE §3: команда й ролі | A лишає поле як власника; B2 додає `event_team`, `can_manage` рахує з дозволів |
| 8 | Один `community_id` | CE §9.6: кілька спільнот-організаторів | `community_id` — головна; B2 додає `event_communities` |
| 9 | `DELETE` події та спільноти тверде | CE §13–14: soft delete, архів | Видаляти лише чернетки; опубліковане — скасувати чи архівувати; спільнота — `deleted_at` |
| 10 | `online_url` схований тільки для приватних подій | CE §14 | Рекомендація: для `approval`/`invite` і платних — лише учасникам `going` |
| 11 | Припущення C–E: без команд, без номінацій, один голос на заявку | CE §6.3, §7, §8 | Скасовані цим документом |

## 3. Аналіз прогалин

Стани: **Є** — у коді; **A/B** — у роботі; **Частково**; **Немає**. Пакет — з розділу 10.

### Communities & Events

| Вимога | Стан | Пакет |
| --- | --- | --- |
| CE 2.1 поля події, чернетка, перегляд, публікація | A/B | — |
| CE 2.2 типи з власною конфігурацією вкладок | Частково (типи A/B) | B2 (`features`), F2 |
| CE 2.3 календар, пояси, найближчі/минулі, фільтр дат | Частково | B8, F6 |
| CE 2.3 повторювані, нагадування, `.ics` | Немає | B8 |
| CE 2.4 приєднання, схвалення, запрошення, ліст очікування, обране | A/B | — |
| CE 2.4 командна реєстрація, історія участі | Немає | B5, B8 |
| CE 3 команда, 8 ролей, дозволи, делегування, журнал | Немає | B2, F2 |
| CE 4 журі, профілі, призначення, конфлікт інтересів | Немає | B6, F4 |
| CE 5 конструктор оцінювання, прозорість, журнал оцінок | Немає | B6, F4 |
| CE 6 заявки, версії, файли, етапи, команди | Немає | B1, B5, F3 |
| CE 7 голосування | Немає | B9, F5 |
| CE 8 рейтинги, результати, нагороди, сертифікати | Немає | B9, F5 |
| CE 9.1–9.3, 9.5 створення, типи, ролі, вступ | A/B (журнал модерації — Немає: B7) | B7 |
| CE 9.4 стрічка, обговорення, оголошення, закріплене, галерея | Немає | B3, B8, F2 |
| CE 9.6 події спільноти та її календар | A/B; спільна організація — Немає | B2, F6 |
| CE 10 коментарі, відповіді, реакції | Є для творів і тем; для подій/спільнот — Немає | B3 |
| CE 10 згадки, запрошення друзів | Немає | B3, B4 |
| CE 11 сповіщення, канали, частота | Частково (3 типи, в застосунку) | B4, F2 |
| CE 12 преміальний вигляд, 14 + 10 сторінок | Частково (B) | F1–F6 |
| CE 13–14 ключі, індекси, аудит, захист | Підходи є в проєкті | усі |
| CE 15 адаптивність і доступність | Є як практика; перевіряти | QA |
| CE 16 тести, у т. ч. конкурентні | pytest, Vitest є | усі, QA |

### Social Network & Content

| Вимога | Стан | Пакет |
| --- | --- | --- |
| SN 1 типи постів, редактор, чернетки, планування, видимість, згадки, хештеги | Частково (текст + твір) | B3, F2 |
| SN 1 відео | Немає (потрібне сховище, рішення D4) | B1 пізніше |
| SN 2 стрічка: 6 режимів і ранжування | Частково (усі / підписки) | B8, F6 |
| SN 3 реакції, вкладені коментарі | Частково (лайк, відповіді) | B3 |
| SN 3 репост, збережене, скарга, приховати, блокувати, статистика | Немає | B7, B8 |
| SN 4 опитування | Немає | B8, F6 |
| SN 5 профіль: фото, інтереси, посилання, нагороди, участь, приватність | Частково | B8, F6 |
| SN 6 підписки на людей | Є; спільноти = членство (A), «стежити без вступу» — Немає | B8 |
| SN 6 рекомендації, блокування, приховування | Немає | B7, B8 |
| SN 7 медіасистема | Немає (лише `shop_media`) | B1 |
| SN 8 сповіщення й групування | Частково | B4 |
| SN 9 скарги, черга, апеляції, контекстні права | Немає | B7, F5 |
| SN 10 сценарії | Немає | QA |
| SN 11 сторінки навігації | Частково (Notifications, Followers, User Profile є) | F2–F6 |

## 4. Архітектурні рішення

1. **Той самий модульний моноліт**: `router → service → repository → models`, схема `app`, enum + CHECK,
   `Page{items,total}`, помилки `{error:{code,…}}`, приховане = 404.
2. **Коментарі не дублюються.** Обговорення події, спільноти, заявки та оголошення — це `posts` з контекстом:
   `community_id`, `event_id`, `submission_id` (nullable, справжні FK). Коментар = відповідь (`parent_id`) з тим
   самим контекстом. CHECK: `submission_id` не поєднується з іншими. Універсальної таблиці «сутність/тип» немає.
3. **Одна функція видимості** `social/visibility.py::visible_posts(viewer)`, якою користуються всі читання постів
   (стрічка, гілка, автор, обговорення, сповіщення, лічильники, досягнення). Без неї приватний вміст витече.
   Це перше, що робить B3, з тестом на кожен шлях.
4. **Реакції** — `post_likes.kind` (`like`, `love`, `laugh`, `wow`, `support`); одна реакція людини на пост.
5. **Сповіщення** — розширення `social.notifications`, одна функція `social.notify()`; листи через `jobs`.
6. **Медіа** — модуль `media`: метадані в БД, байти за інтерфейсом сховища (спочатку БД, далі том/S3). Доступ до
   файла визначає модуль-власник (`may_read`), а не адреса.
7. **Права** — глобальні (`users/permissions.py`) окремо від контекстних (`events/permissions.py`,
   `communities/permissions.py`). Роль у спільноті чи події не дає жодних глобальних прав.
8. **Час** — `timestamptz` у UTC плюс IANA-пояс. Стани «триває», «реєстрація відкрита» обчислюються на сервері й не
   зберігаються.
9. **Голоси й оцінки** — різні таблиці, різні сервіси.

## 5. ERD

```mermaid
erDiagram
  users ||--o{ communities : owns
  communities ||--o{ community_members : has
  communities ||--o{ events : hosts
  events ||--o{ event_communities : cohosted
  events ||--o{ event_participants : has
  events ||--o{ event_team : staffed
  events ||--o{ competitions : contains
  competitions ||--o{ competition_stages : staged
  competitions ||--o{ competition_categories : splits
  competitions ||--o{ criteria : scored_by
  competitions ||--o{ submissions : receives
  teams ||--o{ team_members : has
  teams ||--o{ submissions : authors
  submissions ||--o{ submission_versions : versions
  submissions ||--o{ jury_assignments : assigned
  jury_assignments ||--o| reviews : produces
  reviews ||--o{ scores : contains
  criteria ||--o{ scores : for
  competitions ||--o{ nominations : defines
  competitions ||--o{ votes : collects
  competitions ||--o{ results : ranks
  submissions ||--o{ awards : wins
  posts ||--o{ posts : replies
  posts ||--o{ post_likes : reactions
  posts ||--o| polls : embeds
  media ||--o{ post_media : used
```

Уже заплановані в A: `communities`, `community_members`, `events`, `event_participants`, зображення, обране.

| Таблиця | Ключові поля та обмеження |
| --- | --- |
| `media` | id, owner_id, purpose, content_type, size, width, height, storage_key, thumb_key, created_at; сироти видаляє задача |
| `event_team` | PK (event_id, user_id, role); status `invited\|accepted\|declined`; scopes text[]; extra_permissions text[]; invited_by |
| `event_communities` | PK (event_id, community_id); status `invited\|accepted` |
| `events` + | `features` jsonb (увімкнені модулі: discussion, competitions, jury, voting, results), `series_id` |
| `teams`, `team_members` | event_id, name (унікальна в події), captain_id; PK (team_id, user_id); людина в одній команді події |
| `event_participants` + | team_id nullable |
| `competitions` | event_id, title, description, rules, entry_kind `individual\|team`, max_entries, transparency, scoring `jury\|public\|mixed`, jury_weight 0–100, aggregation `weighted_mean\|mean\|sum`, reviews_per_entry, results_status |
| `competition_stages` | competition_id, kind `registration\|submission\|screening\|judging\|final\|winners\|publication`, position, starts_at, ends_at, rules, responsible_id; CHECK ends>starts |
| `competition_categories`, `nominations` | competition_id, name |
| `submissions` | competition_id, category_id, author_id, team_id, title, status, submitted_at; індекс (competition_id, status) |
| `submission_versions` | submission_id, number, description, body, links, work_id; незмінні; `submission_files` → media |
| `evaluation_templates` | owner_id, name, criteria jsonb |
| `criteria` | competition_id, name, description, scale `five\|ten\|hundred\|points`, min, max, weight, required, allow_comment, position |
| `jury_profiles` | event_id, user_id nullable, name, bio, expertise, links, photo_id (експерт без акаунта не оцінює) |
| `jury_assignments` | unique (submission_id, juror_id); stage_id; status `assigned\|recused\|done`; reason |
| `conflicts_of_interest` | juror_id, submission_id, reason, declared_by, created_at |
| `reviews`, `scores` | review: assignment_id unique, comment, submitted_at; score: unique (review_id, criterion_id), value numeric |
| `score_changes` | review_id, criterion_id, old, new, actor_id, reason, at; лише додавання |
| `voting_rules`, `votes` | target `entry\|participant\|nomination`, per_user_limit, opens_at, closes_at, anonymous; votes: unique (competition_id, nomination_id, submission_id, user_id) `nulls not distinct`, ip_hash, suspicious |
| `results` | competition_id, ranking `overall\|category\|nomination\|team\|jury\|public`, submission_id, place, total, breakdown jsonb; знімок |
| `awards`, `certificates` | competition_id, submission_id, user_id, title, place; certificate: unique code |
| `posts` + | kind, title, status `draft\|scheduled\|published\|hidden\|removed`, published_at, edited_at, pinned_at, community_id, event_id, submission_id, repost_of_id, link_url |
| `post_media`, `post_mentions`, `post_tags`, `saved_posts`, `hidden_posts`, `event_favourites` | складені PK |
| `polls`, `poll_options`, `poll_votes` | post_id unique, multiple, anonymous, closes_at, audience; PK (option_id, user_id) |
| `notifications` + | kind String(40), actor_id nullable, community_id, event_id, competition_id, group_key; `notification_preferences` PK (user_id, category, channel), frequency `instant\|daily\|off` |
| `user_blocks` | PK (blocker_id, blocked_id), не себе |
| `reports`, `moderation_actions`, `appeals` | reporter, ціль (окремі FK post/user/community/event, CHECK рівно одна), reason, status; дії з причиною та строком |
| `event_series` | rule `daily\|weekly\|monthly`, interval, until/count; екземпляри — звичайні події |

Підрахунки місць і лімітів голосів — під `SELECT … FOR UPDATE` на рядку події/змагання; повтори відсікають
унікальні обмеження. Видалений акаунт: `results` і `awards` лишаються з копією імені (`author_label`), як в аудиті.

## 6. Матриця прав

### Спільнота

| Дія | owner | admin | moderator | member | сторонній |
| --- | :-: | :-: | :-: | :-: | :-: |
| Бачити вміст `public` | + | + | + | + | + |
| Бачити вміст `private`/`hidden` | + | + | + | + | − |
| Писати пости й коментарі | + | + | + | + | − |
| Оголошення, закріплення | + | + | + | − | − |
| Приховати чужий вміст, заблокувати члена | + | + | + | − | − |
| Приймати заявки, запрошувати | + | + | + | − | − |
| Призначати moderator | + | + | − | − | − |
| Призначати admin, передати володіння, видалити | + | − | − | − | − |
| Налаштування, створення подій | + | + | − | − | − |

Ніхто не діє на рівного чи вищого за рангом (як `rank_of` у `users`).

### Подія

Ролі: **O** owner (`organizer_id`), **Or** organizer, **Co** co_organizer, **Cr** coordinator, **M** moderator,
**JC** jury_chair, **J** jury, **P** учасник.

| Дозвіл | O | Or | Co | Cr | M | JC | J | P |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `event.settings`, `event.delete`, `event.transfer` | + | | | | | | | |
| `event.edit`, `event.publish`, `event.cancel` | + | + | edit | | | | | |
| `team.manage` (призначає лише нижчі ролі) | + | + | | | | | | |
| `participants.manage` | + | + | + | scope | | | | |
| `announce` | + | + | + | | | | | |
| `discussion.moderate` | + | + | + | | + | | | |
| `competition.manage` (етапи, критерії) | + | + | + | scope | | | | |
| `submission.screen`, `.disqualify` | + | + | + | scope | | + | | |
| `jury.manage` (призначення, дедлайни) | + | + | | | | + | | |
| `review.write` (лише призначене) | | | | | | + | + | |
| `review.read_all` | + | + | | | | + | | |
| `results.confirm` | | | | | | + | | |
| `results.publish` | + | + | | | | | | |
| `submission.create`, `vote` | + | + | + | + | + | | | + |

- Coordinator і co_organizer: `scopes` (`participants`, `competitions:{id}`, …) звужують дозволи.
- Делегувати можна лише дозвіл, який маєш сам; кожна зміна ролі → `audit.record`, власник читає
  `GET /events/{slug}/team/log`.
- Конфлікти (перевіряє сервер): журі не подає заявок у тому ж змаганні і не голосує в ньому; хто має заявку — не
  може стати журі цього змагання чи мати `review.read_all`/`jury.manage` щодо нього; суддя не бачить призначення з
  оголошеним конфліктом. Організатори можуть брати участь лише у змаганнях, якими не керують.
- Поки незалежне оцінювання триває, суддя бачить тільки свої оцінки; голова бачить прогрес, значення — після
  закриття етапу.

### Глобальні

Нові: `content.moderate` (moderator+, черга скарг, будь-який контекст), `community.manage_any`,
`event.manage_any` (administrator+). Дії з ними пишуться в аудит.

## 7. Стани й розрахунки

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> published: publish (обовʼязкові поля)
  published --> cancelled: cancel
  published --> archived: archive (лише після ends_at)
  cancelled --> archived
  draft --> [*]: delete
```

Показаний стан (перше, що підходить): `draft`, `cancelled`, `archived`, `completed` (now ≥ ends_at), `live`
(now ≥ starts_at), `registration_open` (у вікні реєстрації), `registration_closed` (вікно минуло або місць і черги
немає), `upcoming`. Зміна часу чи місця опублікованої події → сповіщення учасникам і перепланування нагадувань.

| Обʼєкт | Переходи |
| --- | --- |
| Участь | `invited → going\|declined`; `pending → going\|waitlist\|rejected`; `going → cancelled`; `waitlist → going` (автоматично, за чергою) |
| Роль у команді | `invited → accepted\|declined`; `accepted → revoked` |
| Етап | обчислюється: `scheduled → active → finished`; дострокове закриття = зміна `ends_at` |
| Заявка | `draft → submitted → accepted\|rejected` (відбір); `submitted → withdrawn` (до дедлайну); будь-яка → `disqualified` (з причиною); `accepted → finalist` |
| Оцінка | `чернетка → submitted`; зміна після подання — поки етап активний; пізніше лише голова з причиною |
| Результати | `open → calculated → confirmed (jury_chair) → published`; назад з `published` не можна |
| Пост | `draft → scheduled → published ↔ hidden → removed` |
| Скарга | `new → in_review → resolved\|dismissed`; апеляція `open → upheld\|reversed` (інший модератор) |

### Оцінювання

- Нормалізація критерію: `(v − min) / (max − min) × 100`.
- Бал судді: `Σ(норм × вага) / Σ вага` по заповнених критеріях. Подати огляд можна лише з усіма обовʼязковими.
  `sum` — сума сирих балів; `mean` — без ваг.
- Бал журі: середнє поданих оглядів; `decimal`, округлення half-up до 2 знаків лише в кінці.
- Менше ніж `reviews_per_entry` оглядів → заявка позначена; публікація потребує явного підтвердження з причиною.
  Відсторонені та дискваліфіковані не враховуються.
- Розбіжність: критерій, де max − min між суддями > 30 пунктів, підсвічується голові.
- Глядацький бал: `голоси / максимум голосів × 100` (0, якщо голосів немає); підозрілі виключаються після рішення.
- `mixed`: `журі × w + глядачі × (100 − w)`, поділити на 100.
- Нічия: вищий бал за критерієм з найбільшою вагою, далі наступними; інакше спільне місце (1, 1, 3).

### Прозорість (`transparency`)

`open` — оцінки видно після подання; `hidden` — лише суддя й керівники до публікації; `anonymous` — те саме, плюс
автори заявок приховані від журі й глядачів, а судді — від учасників; `delayed` — усе відкривається датою публікації.
Приховане **не потрапляє у відповідь API**, а не ховається на клієнті.

### Захист голосування

Унікальні обмеження, ліміт під блокуванням, підтверджена пошта, акаунт старший за 24 год, rate limit (для голосів —
відмова при недоступному Redis), `ip_hash` і прапорець сплесків; лічильники приховані до закриття.

## 8. API-контракти (`/api/v1`, нові; етапи A/B — у плані)

Списки — `Page` з `limit`/`offset`, стрічки — курсор `before`. Зміни вимагають сеансу й CSRF-заголовка.
Помилки: 401, 403 (бачить, але не може), 404 (приховано), 409 з кодом (`full`, `closed`, `duplicate`,
`conflict_of_interest`, `limit_reached`), 422, 429.

| Пакет | Шляхи |
| --- | --- |
| B1 media | `POST /media?purpose=` (байти) → `{id,url,thumb_url,width,height,size}`; `GET /media/{id}[/thumb]`; `DELETE /media/{id}` |
| B2 команда | `GET POST /events/{slug}/team`; `PATCH DELETE /events/{slug}/team/{user}/{role}`; `PUT /events/{slug}/team/me {role,accept}`; `GET …/team/log`; `POST /events/{slug}/transfer`; `POST DELETE …/communities/{community}` |
| B3 пости | `POST /posts {kind,title,body,community?,event?,media_ids[],link_url,status,publish_at}`; `PATCH /posts/{id}`; `GET /communities/{slug}/posts`; `GET /events/{slug}/posts?kind=`; `PUT /posts/{id}/reaction {kind}`, `DELETE`; `PUT DELETE /posts/{id}/pin`; `GET /me/posts?status=` |
| B4 сповіщення | `GET /notifications?before&unread` (згруповані: `{group_key,kind,actors[],count,target}`); `POST /notifications/read`; `GET PUT /me/notification-preferences` |
| B5 змагання | `GET POST /events/{slug}/competitions`; `GET PATCH DELETE /competitions/{id}`; `PUT …/stages`, `…/categories`; `GET POST …/submissions`; `GET PATCH /submissions/{id}`; `POST /submissions/{id}/versions\|submit\|withdraw\|screen\|disqualify`; `GET POST /events/{slug}/teams`; `POST DELETE /teams/{id}/members`, `PUT /teams/{id}/members/me`, `PUT /teams/{id}/captain` |
| B6 журі | `GET POST /events/{slug}/jury`; `PUT …/criteria`; `GET POST /evaluation-templates`; `POST /competitions/{id}/assignments[/auto]`; `GET /me/judging`; `GET PUT /assignments/{id}/review`; `POST /assignments/{id}/conflict`; `GET /competitions/{id}/reviews` |
| B7 модерація | `POST /reports`; `GET /moderation/queue?community&event`; `POST /moderation/reports/{id}/decide`; `GET /moderation/log`; `POST /appeals`, `POST /appeals/{id}/decide`; `PUT DELETE /blocks/{user}`; `PUT DELETE /posts/{id}/hide` |
| B8 соціальне | `GET /feed?mode=for_you\|following\|communities\|events\|popular\|latest&cursor`; `PUT DELETE /posts/{id}/save`, `GET /me/saved`; `POST /posts/{id}/repost`; `PUT DELETE /polls/{id}/vote`; `PATCH /me` (avatar_id, cover_id, interests, links, privacy); `GET /authors/{slug}/activity`; `GET /recommendations/people\|communities\|events`; `GET /events/{slug}/calendar.ics`, `GET /events/calendar?from&to`; `POST /events/{slug}/series`; `GET /posts/{id}/stats` |
| B9 результати | `PUT DELETE /submissions/{id}/vote`; `GET PUT /competitions/{id}/voting`; `GET /competitions/{id}/leaderboard?ranking&category`; `POST /competitions/{id}/results/calculate\|confirm\|publish`; `GET /competitions/{id}/results`; `POST DELETE …/awards`; `GET /authors/{slug}/awards`; `GET /certificates/{code}` |

## 9. UX-сценарії

| Сценарій | Кроки | Крайні стани |
| --- | --- | --- |
| Спільнота | `/communities/new` → обкладинка → запросити → перший пост | приватна: заявка «очікує»; blocked: 404 на вступ |
| Подія спільноти | вкладка «Події» → створити → чернетка → перегляд → опублікувати | подія зʼявляється в спільноті й стрічці лише тих, кому видима |
| Участь | картка → «Долучитися» → `going`/`waitlist`/`pending` | місця скінчились під час кліку → черга з поясненням |
| Команда події | пошук людини → роль → запрошення → прийняти | конфлікт ролей: пояснення, чому не можна |
| Конкурс | майстер: деталі → етапи → критерії (сума ваг наочно) → журі → перевірка | після старту подання критерії заблоковані |
| Подання | заявка → чернетка → файли → подати → нова версія до дедлайну | сервер вирішує, чи дедлайн минув |
| Суддівство | `/judging` → черга → форма з критеріями, автозбереження | «маю конфлікт інтересів»; чужих оцінок немає |
| Голосування | галерея заявок → голос → залишок голосів | закрито / ліміт / власна заявка |
| Результати | голова підтверджує → організатор публікує → сповіщення → нагороди в профілі | заявки з нестачею оглядів |
| Після події | пости з фото → опитування → репост у стрічку | приватна подія не репоститься назовні |
| Скарга | «…» → причина → черга → рішення → апеляція | автор бачить причину обмеження |

Вкладки сторінки події будуються з відповіді сервера (`features` + дозволи). `social`/`meetup` за замовчуванням:
Опис, Учасники, Обговорення. `competition`/`hackathon`/`tournament` додають Роботи, Оцінювання, Рейтинг, Результати,
Журі. Дизайн — наявна система (`Masthead`, `Loader`, теми), великі обкладинки із запасним візерунком за slug,
скелетони, 375/768/1440 px без горизонтальної прокрутки, керування клавіатурою.

## 10. Робочі пакети

**Першими після A/B ідуть [лінійні конкурси](LINEAR_CONTESTS.md)** (вимога від 2026-12-19). Вони займають міграцію
`0013_contests`, тому номери `0013`–`0021` нижче зсуваються на один (`0014`–`0022`), а B5 і B9 розширюють модуль
`contests` замість окремого `competitions`.

### Правила паралельної роботи

- **Передумова:** A і B завершені, перевірені й **закомічені** (рішення D1). Далі кожен пакет — у власному
  worktree. У спільній теці паралельні backend-сесії ламали б одна одній імпорт, `openapi.json` і тестову базу.
- **W0 (одна сесія, спершу)** створює всі «шви», щоб пакети не редагували спільних файлів: порожні модулі та
  роутери, заглушки `social.notify()` і `social/visibility.py` (щоб модулі викликали їх, не чекаючи B3/B4), реєстрацію в `router.py` і `migrations/env.py`, нові дозволи, реєстр задач і ліміти, список таблиць у
  `tests/conftest.py`, **порожні міграції `0013`–`0021` з готовим ланцюжком**, усі маршрути React з
  заглушками, пункти навігації.
- Два перенесення колонок між пакетами: `posts.submission_id` (FK) додає B5 у `0016` разом з одним рядком у
  `social/models.py` (B3 уже злитий); `notifications.competition_id` додає B6 у `0019`, бо B4 іде паралельно з B5.
- Пакет наповнює тільки свою міграцію. Міграція, залежна від таблиць іншої, може виконуватись лише після її злиття —
  це враховано хвилями. Після наповнення dev-базу треба перестворити (порожня ревізія вже застосована).
- `openapi.json` і `schema.d.ts` не зливати вручну: після злиття хвилі згенерувати заново.
- Кожен worktree має власну назву compose-проєкту (`-p`), щоб тестові бази не перетинались.

### Файли, міграції, тести

`M/x` = `backend/app/modules/x/`, тести — `backend/tests/api/`; `FE/x` = `frontend/src/features/x/` +
`frontend/src/pages/x/` з тестами поруч.

| Пакет | Власні файли | Міграція | Головні тести | Залежить |
| --- | --- | --- | --- | --- |
| W0 шви | спільні файли, перелічені вище | 0013–0021 порожні | міграції вгору/вниз, маршрути | A, B |
| B1 медіа | `M/media`, перенесення зображень A, `nginx/`, `test_media.py` | 0013 | тип за байтами, розмір, доступ, сироти, перенесення даних | W0 |
| B2 команда | `M/events` (team, permissions), `test_event_team.py` | 0014 | матриця прав по ролях, конфлікти, делегування, IDOR | W0 |
| B3 пости | `M/social` (posts, visibility), `M/communities` (ролі в контенті), `test_posts.py` | 0015 | витік приватного на кожному шляху, реакції, чернетки | W0 |
| B5 змагання | `M/competitions` (етапи, заявки, команди), `test_competitions.py` | 0016 | вікна часу, версії, команди, файли чужих заявок | B1, B2 |
| B4 сповіщення | `M/notifications_prefs`, `social/notify.py`, задачі листів і нагадувань, `test_notifications.py` | 0017 | отримувачі, групування, повторний запуск задачі | B2, B3 |
| B7 модерація | `M/moderation`, `test_moderation.py` | 0018 | контекстні права, блокування всюди, апеляції | B3 |
| B6 журі | `M/judging`, `test_judging.py` | 0019 | незалежність, анонімність, відсторонення, журнал | B5 |
| B8 соціальне | `M/feed`, `M/polls`, `M/discovery`, `users` (профіль), `events` (календар, серії), `test_feed.py`, `test_polls.py` | 0020 | ранжування без витоків, курсор, конкурентні голоси, пояси й DST | B3, B4, B7 |
| B9 результати | `M/results`, `test_voting.py`, `test_results.py` | 0021 | конкурентні голоси, округлення, нічиї, незворотність | B6 |
| F1 медіа й основа UI | `features/media`, `shared/components` | — | завантаження, fallback | B1 |
| F2 команда, пости, сповіщення | `FE/event-team`, `FE/social`, `FE/inbox` | — | редактор, вкладки за правами | B2–B4 |
| F3 заявки | `FE/competitions` | — | форма заявки, команди | B5 |
| F4 суддівство | `FE/judging` | — | автозбереження, конфлікт | B6 |
| F5 голосування, результати, модерація | `FE/results`, `FE/moderation` | — | ліміти, приховані дані | B7, B9 |
| F6 стрічка, опитування, профіль, календар | `FE/feed`, `FE/polls`, `FE/calendar`, `pages/reader/author` | — | режими стрічки, приватність | B8 |
| QA | `backend/tests/integration/test_scenarios.py`, браузерна перевірка, `docs/` | — | 9 сценаріїв SN §10, CE §17, 375/768/1440 | кожна хвиля |

`features/events` і `pages/events` (з B) після W0 мають точки вставки вкладок; пакети F реєструють вкладки зі своїх
тек, а не редагують сторінку події.

### Хвилі

| Хвиля | Паралельно | Результат |
| --- | --- | --- |
| 0 | W0 | шви |
| 1 | B1, B2, B3 → F1 | медіа, команда, пости спільнот і подій |
| 2 | B5, B4, B7, F2 | заявки, сповіщення, модерація |
| 3 | B6, B8, F3, F5 (модерація) | журі, стрічка, опитування, профілі |
| 4 | B9, F4, F6, F5 (результати) | голосування, рейтинги, нагороди |
| кінець | QA, `code-review` + `security-review` | критерії CE §17 |

Якщо комітити не можна: ті самі пакети по черзі, одна backend- і одна frontend-сесія в спільній теці.

## 11. Рішення, які може прийняти лише замовник

| № | Питання | Рекомендація |
| --- | --- | --- |
| D1 | Закомітити A/B і вести далі у worktree з гілками? | Так, після перевірки; інакше пакети лише по черзі |
| D2 | Хто може створювати спільноти та події? | Кожен із підтвердженою поштою та публічним профілем, із лімітом на добу |
| D3 | Участь платна: потрібна оплата? | Ні; показувати ціну й умови. Оплата — окремий проєкт |
| D4 | Відео, архіви, документи: де зберігати? | Спершу зображення й PDF ≤10 МБ на томі сервера, відео лише посиланням; S3 — коли буде потреба. Архіви без антивіруса не приймати |
| D5 | Канали сповіщень | У застосунку + email (дайджест за замовчуванням); push пізніше |
| D6 | Чи можна писати пост без твору й теми (зараз не можна)? | Так: цього вимагають SN §1 |
| D7 | Сертифікати | Вебсторінка з кодом перевірки та друком; PDF-генерацію не додавати |
| D8 | Переносити дані старого сайту (спільноти, конкурси)? | Окремо у фазі 7 міграції, не в цих пакетах |
| D9 | Алгоритм «Для вас» | Прості прозорі ваги (свіжість, підписки, спільноти, взаємодії) і перемикач на хронологію; без ML |
| D10 | Загальний чат (зараз лише в браузері) | Поза цими вимогами; вирішити окремо |
| D11 | Значення за замовчуванням: поріг віку акаунта для голосу (24 год), `reviews_per_entry` (3), поріг розбіжності (30) | Прийняти; організатор може змінити останні два |
