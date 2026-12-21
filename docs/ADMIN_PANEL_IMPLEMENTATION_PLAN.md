# План реалізації адмін-панелі

Основа — `ADMIN_PANEL_AUDIT.md`. Архітектуру, ролі й правила публікації не змінюємо, залежностей не додаємо.

## Структура `/admin`

| Адреса | Розділ | Дозвіл |
|---|---|---|
| `/admin` | Огляд: KPI, графіки, операційні блоки | `analytics.view` |
| `/admin/analytics` | Аудиторія, автори, твори, читачі, залученість, конкурси | `analytics.view` |
| `/admin/users`, `/admin/users/:id` | Користувачі та автори | `user.view` |
| `/admin/works` | Твори: пошук, приховування, рубрика, статистика | `work.edit_any` |
| `/admin/comments` | Дописи та коментарі | `comment.moderate` |
| `/admin/categories` | Рубрики | `taxonomy.manage` |
| `/admin/audit` | Журнал | `audit.view` |
| `/admin/system` | Стан сервісів і невдалі задачі | `jobs.manage` |
| `/honours-admin`, `/economy` | наявні сторінки | без змін |

Нових дозволів немає: орієнтовний список завдання покривається наявними (`users.manage` = `user.suspend` +
`role.assign`, `moderation.*` = `work.edit_any` / `comment.moderate`).

## Зміни даних (міграція `0026_admin`)

- `works.hidden_at`, `hidden_reason`, `hidden_by`.
- `activity_days(user_id, day)` — один рядок на людину за день.
- `work_views(work_id, day, visitor, user_id)` — один рядок на читача, твір і день.
- Тригер: `audit_log` не можна змінювати й видаляти з нього.
- Індекси під фільтри журналу та реєстрацій.

## Події

| Подія | Звідки береться |
|---|---|
| user_registered | `users.created_at` |
| user_login, user_active | `activity_days` (вхід і оновлення сесії) |
| work_created / published | `works.created_at` / `published_at` |
| work_viewed | `work_views`: без автора, модераторів і вище, ботів; повтор за добу не рахується |
| comment_created | `posts` з `parent_id` |
| work_liked (реакція на допис) | `post_likes` |
| follow | `follows` |
| contest_joined | `contest_entries` |
| award_granted | `awards.created_at` |
| work_bookmarked, author_profile_viewed | функції/збору немає |

Приватність: для гостя зберігається лише HMAC від (день, IP, браузер), тому він не впізнається наступного дня;
IP не зберігається. Для учасника — HMAC від id; агрегати не показують, хто саме що читав.

## Нові API

`/admin/dashboard`, `/admin/analytics/{audience,authors,works,readers,engagement,contests}`,
`/admin/works` (+`/{id}`, `/{id}/hidden`, `/{id}/category`), `/admin/posts` (+`/{id}/hidden`),
`/admin/categories`, `/admin/users/{id}/activity`, `/admin/users/{id}/publishing-restriction`,
`/admin/jobs` (+`/{id}/retry`). Розширення без зламу контракту: фільтри `GET /admin/users` і `GET /admin/audit`.

Обчислення тільки в SQL, посторінково; період — дати за Києвом, порівняння з попереднім таким самим;
якщо збір даних почався пізніше, ніж попередній період, порівняння не показується. Кеш — лише `staleTime`
на клієнті: навантаження не виправдовує більшого.

## Послідовність

1. Міграція, збір подій, приховування (з виправленнями видимості).
2. Модуль `admin` з читанням і діями, тести.
3. Оболонка `/admin`, графіки (власний SVG), сторінки.
4. Перевірка: pytest, vitest, tsc, eslint, build, браузер. Фінальний звіт.

Поза обсягом: скарги, черга попередньої перевірки, налаштування платформи (нема чого налаштовувати),
джерела переходів, вимірювання дочитування.
