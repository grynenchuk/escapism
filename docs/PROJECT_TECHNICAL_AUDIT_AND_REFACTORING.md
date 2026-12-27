# Технічний аудит, рефакторинг і розгортання Escapism

Дата: 2026-12-14. Гілка: `escapismv2-develop` (зміни не закомічені).

## 1. Executive Summary

**Початковий стан.** У репозиторії дві системи:

1. **Чинний сайт** (`dist/`, `supabase/`): статичний JavaScript і Supabase, працює на escapism.top.
2. **Нова платформа** (`backend/`, `frontend/`): FastAPI і React. Готові фази 0–2 (основа та облікові записи);
   публікації (фази 3+) ще не написані.

Рефакторинг стосується **нової платформи**. Чинний сайт не змінювався: він працює в production, не має тестів, а
його дані живуть поза репозиторієм. Його аудит — у [PROJECT_AUDIT.md](PROJECT_AUDIT.md).

Нова платформа виявилася в доброму стані: шари `router → service → repository → models` розмежовані, токени в
HttpOnly-куках, права перевіряються в сервісах, 125 backend- і 48 frontend-тестів. Тому її не переписано.

**Основні проблеми:** не було production-конфігурації (Nginx, TLS, production compose); за проксі всі відвідувачі
мали б одну IP-адресу для обмеження спроб; кілька запитів могли спричинити помилку 500 або гонку; база не
перевіряла частину фіксованих значень; на Windows не проходила перевірка frontend; не було тестових акаунтів.

**Поточний стан.** Стек збирається, запускається і проходить healthcheck; HTTPS локально працює; 139 backend- і
56 frontend-тестів та 50 зовнішніх перевірок проходять. **Це ще не production-ready** (розділи 12 і 14).

## 2. Architecture Audit

**Архітектура** — модульний моноліт: `nginx → React (статика) / FastAPI → PostgreSQL`, фонові задачі через таблицю
`jobs` і Celery/Redis. Вона відповідає [TARGET_ARCHITECTURE.md](TARGET_ARCHITECTURE.md) і збережена. Циклічних
імпортів під час перевірок не виявлено.

### Знахідки

| № | Файл / компонент | Проблема | Чому це проблема й наслідки | Рішення | Пріоритет | Стан |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | корінь, `frontend/Dockerfile` | Немає Nginx, TLS, production compose | Систему не можна розгорнути | Додано (розділи 7, 8) | Критичний | Виправлено |
| 2 | `api/rate_limit.py` за проксі | `request.client.host` був би адресою Nginx | Спільний ліміт: один зловмисник блокує вхід усім | `--proxy-headers`, Nginx перезаписує `X-Forwarded-For` | Високий | Виправлено, перевірено |
| 3 | `core/security.py`, `auth/service.py` | `compare_digest` на не-ASCII тексті кидає `TypeError` | Пошкоджена кука або `state` дає 500 | Порівняння байтів (`same_secret`) | Середній | Виправлено + тести |
| 4 | `users/service.create`, `update_profile` | Гонка «перевірив, потім вставив» | Два одночасні запити: один отримує 500 | `IntegrityError` → 409 | Середній | Виправлено + тест |
| 5 | `users/service._assert_not_last_super` | Підрахунок без блокування | Два головні адміністратори могли піти одночасно й не лишити жодного | `SELECT … FOR UPDATE` | Середній | Виправлено + тест |
| 6 | `user_roles.role`, `sessions.revoked_reason`, `user_tokens.purpose`, `legal_consents.document` | Вільні рядки без обмежень | Помилка або ручна правка записує невідоме значення | Enum у коді, CHECK у базі (міграція 0003) | Середній | Виправлено + тести |
| 7 | `users/schemas.py`, `router.py` | `status: str`, `permissions: list[str]`, окремий `Literal` статусів | Дублювання, слабкі типи на frontend | Enum `UserStatus`, `Permission` | Низький | Виправлено |
| 8 | Git `core.autocrlf` | CRLF у контейнерах | `npm run check` падав на Windows | `.gitattributes` | Середній | Виправлено |
| 9 | `queryClient.ts` | Завершений сеанс не помічався | Користувач лишався на «мертвій» приватній сторінці з помилками | 401 на будь-якому запиті → вхід | Середній | Виправлено + тест |
| 10 | `SignInPage.tsx`, `session.ts` | Двічі написана перевірка `next`, без заборони `\` | Дублювання і розбіжність із backend | Один `safePath` | Низький | Виправлено + тести |
| 11 | `AccountPage.tsx` (427 рядків) | Пʼять розділів і запитів в одному файлі | SRP, складно змінювати | Розділ на файл у `sections/` | Низький | Виправлено |
| 12 | `AccountPage`, `AuthSheets` | Імпортували код з папки головної сторінки | Приховані залежності між сторінками | `shared/motion.ts`, `shared/content/` | Низький | Виправлено |
| 13 | `frontend/src/test/setup.ts` | Тест з лінивим завантаженням інколи не вкладався в 1 с | Випадкові падіння | Таймаут 5 с | Низький | Виправлено |
| 14 | `backend/Dockerfile` | Production-образ містив `uv`/pip-інструменти | Зайвий розмір і поверхня атаки | Multi-stage | Низький | Виправлено |
| 15 | `shared/components/Ink.tsx`, `auth.css` | Залежать від класів `home.css` і `auth.css` | Зміна стилів головної може зламати інші сторінки | Винести спільні стилі | Низький | Відкрито |
| 16 | `auth/router.py`, ліміт входу | Ліміт за адресою дозволяє тимчасово заблокувати чужий вхід | DoS проти конкретного користувача | Потрібне продуктове рішення | Низький | Відкрито |

## 3. Backend

**Структура:** `core/` (конфігурація, помилки, логи, безпека), `infrastructure/` (база, пошта), `modules/`
(auth, users, audit, jobs, system, publications), `api/` (залежності, помилки, middleware), `workers/`.

- **Models:** UUID-ключі, зовнішні ключі з явним `ondelete`, індекси на них, `created_at`/`updated_at`. Audit log
  свідомо без зовнішніх ключів. Soft delete немає: деактивація — це статус, видалення — остаточне (так визначено
  бізнес-логікою).
- **Schemas:** вхідні відхиляють невідомі поля (`extra="forbid"`), тому mass assignment неможливий.
- **Services / Repositories:** правила та `commit` у сервісах, запити в репозиторіях; модулі спілкуються через
  сервіси.
- **API:** префікс `/api/v1`, єдиний формат помилки `{error:{code,message,fields,request_id}}`, пагінація
  `limit/offset`, фільтри й сортування списку користувачів; стек-трейси назовні не виходять.
- **Enums:** `Role`, `UserStatus`, `LegalDocument` (`users/models.py`), `Permission` (`users/permissions.py`),
  `SessionEndReason`, `TokenPurpose` (`auth/models.py`), `JobStatus`, `PublishingRight`, `Environment`. Значення не
  змінювалися, тому дані сумісні. Назви дій audit log лишилися рядками: це відкритий набір.
- **Authentication:** Argon2id; access-токен 15 хв, refresh 30 днів із ротацією та виявленням повторного
  використання; Google (PKCE).

## 4. Frontend

React 19, суворий TypeScript, Vite, TanStack Query, React Router. `any` та `dangerouslySetInnerHTML` у коді немає.

- **API layer:** один клієнт (`shared/api/client.ts`), типи генеруються з OpenAPI, одна обробка помилок і одне
  оновлення сесії на всі паралельні запити.
- **State:** серверні дані лише в TanStack Query; токенів у JavaScript немає.
- **Routing:** приватні сторінки під `RequireAuth`, решта завантажується ліниво; є error element і 404.
- **Forms:** нативні форми, повідомлення про поля надходять від API.
- **Зміни:** пункти 9–13 із таблиці. Дизайн не змінювався.
- **UX:** на 375 та 768 px горизонтального переповнення не виявлено (`/`, `/account`, `/register`,
  `/forgot-password`, на 375 також 404).
- **Чого немає:** інтерфейсу адміністрування (є лише API).

## 5. Security

- **Authentication:** розділ 3. Куки `HttpOnly`, `Secure`, `SameSite=Lax`, з обмеженими шляхами.
- **Authorization / RBAC:** ролі — набори дозволів у коді; кожна привілейована операція починається з `require()`.
  Ніхто не керує собою чи рівним за рангом; адміністраторів призначає лише super administrator.
- **Ownership / IDOR:** особисті дії беруть користувача з сеансу, а не із запиту; чужий сеанс завершити не можна.
  Ресурсів-творів ще немає, тому перевірки власності контенту ще не існують.
- **CSRF:** `X-Requested-With` і перевірка `Origin`. **CORS** не вмикається (один origin).
- **SQL injection:** лише параметризовані запити SQLAlchemy; `ILIKE` екранується.
- **Паролі:** Argon2id, мінімум 10 символів, у відкритому вигляді не зберігаються.
- **Nginx:** CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS (production),
  ліміт тіла 1 МБ; query string не пишеться в лог.
- **Секрети:** `.env`, ключі та сертифікати в `.gitignore`; в образах ключів і `.env` не знайдено. Пошук за
  типовими шаблонами секретів у `dist/` і `supabase/` дав лише назви ролі `service_role` у SQL.

## 6. Test Accounts

По одному на кожну з шести ролей; Guest — без акаунта. Дані, можливості й команди:
[TEST_ACCOUNTS.md](TEST_ACCOUNTS.md).

## 7. Nginx & SSL

- `frontend/nginx/default.conf.template`: 8080 → перенаправлення на HTTPS (крім `/nginx-health` та ACME);
  8443 → статика з SPA fallback, `/api/` і `/health/` → `api:8000`. TLS 1.2/1.3, HTTP/2, gzip, тайм-аути 5/30/60 с.
  Якщо API недоступний, відповідь — 503 у форматі API. WebSocket у проєкті немає.
- Кеш: `/assets/` — рік, `index.html` — `no-cache`.
- **Локальний сертифікат:** `deploy/certs/openssl.cnf` (SAN: `localhost`, `127.0.0.1`, `::1`), RSA 2048, 397 днів.
  Ключ створюється під час запуску в Docker-томі `certs` (власник 101, режим 0400); в образ і Git не потрапляє.
  `python tools/stack.py cert` показує його й копіює **лише публічну частину** в `deploy/certs/local.crt`.
  Новий замість чинного: `FORCE=1`. Браузер попереджатиме, доки ви самі не вирішите йому довіряти.
- **Production:** `docker-compose.yml` монтує `TLS_CERT_DIR` із `fullchain.pem` і `privkey.pem` від довіреного
  центру (наприклад, Let's Encrypt), читабельними для uid 101. Самопідписаний сертифікат туди не потрапляє.
- **Відмінності:** локально порти 8080/8443 лише на `127.0.0.1`, HSTS вимкнено, увімкнена документація API
  (`/api/v1/docs`) з послабленим CSP лише для неї.

## 8. Docker

| Контейнер | Призначення | Мережі | Healthcheck |
| --- | --- | --- | --- |
| nginx | єдина точка входу, статика | web | `/nginx-health` |
| api | FastAPI | web, data | `/health/ready` |
| worker | фонові задачі | data, outbound | `celery inspect ping` |
| scheduler | періодичний sweep | data | немає (є `restart`) |
| db | PostgreSQL 16 | data (internal) | `pg_isready` |
| redis | ліміти й черга | data (internal) | `redis-cli ping` |
| migrate | `alembic upgrade head`, один раз | data | — |
| certs (лише локально) | локальний сертифікат | без мережі | — |

- **Ports:** назовні тільки Nginx. **Volumes:** `escapism_db` (дані), `escapism_certs` (локально). Дані переживають
  `down`/`up` (перевірено).
- **Залежності:** `service_healthy` / `service_completed_successfully`.
- **Захист:** не root, `read_only`, `cap_drop: ALL`, `no-new-privileges`, ротація логів.
- **Build:** multi-stage; `escapism-api` 285 МБ, `escapism-nginx` 83 МБ.
- `docker-compose.dev.yml` (hot reload) лишився без змін і працює окремим проєктом.

## 9. Database & Migrations

- Нова міграція `0003_value_checks.py`: чотири CHECK-обмеження. Дані не змінює; `downgrade` є.
- `0001`, `0002` не змінювалися. Перевірено: міграції відповідають моделям і всі відкочуються (на тестовій базі).
- Наявні обмеження: унікальність `lower(email)`, `google_sub`, `slug`, `refresh_hash`, `dedupe_key`; FK із каскадами.
- **Ризики:** `0003` не застосується, якщо в наявній базі є значення поза списками (код таких не записує).
  Прострочені сеанси й токени поки не очищаються (заплановано на фазу 6). Права БД для audit log «лише
  додавання» не налаштовані.

## 10. Testing Results

Команди виконувалися з кореня репозиторію на Windows 10, Docker 29.1.3.

| Перевірка | Команда | Результат | Статус |
| --- | --- | --- | --- |
| Backend до змін | `docker compose -f docker-compose.dev.yml run --rm --build backend-tests` | ruff, mypy, 125 тестів | ✅ |
| Frontend до змін | `… run --rm --build frontend-tests` | типи «застарілі» через CRLF | ❌ |
| Backend після | та сама команда | ruff, format, mypy strict, **139 тестів** | ✅ |
| Frontend після | та сама команда | типи, ESLint, Prettier, **56 тестів**, tsc, build | ✅ |
| Compose config | `docker compose -f … config -q` | production і dev коректні | ✅ |
| Build і запуск | `python tools/stack.py up`, `rebuild` | усе healthy (scheduler без healthcheck) | ✅ |
| Міграції | `python tools/stack.py migrate` | версія `0003` | ✅ |
| Seed двічі | `python tools/stack.py seed` | 6 створено, потім 6 «already there» | ✅ |
| HTTPS, маршрути, ролі, IDOR | `python tools/stack.py smoke` | 50 PASS, 0 FAIL | ✅ |
| TLS | `openssl s_client -CAfile deploy/certs/local.crt` | TLS 1.3, verify ok | ✅ |
| Seed у production-режимі | `docker compose -f docker-compose.yml run --rm --no-deps api … seed-test-accounts` | відмова | ✅ |
| Фонова задача | реєстрація через HTTPS | `email.link` → `succeeded` (лист у лог) | ✅ |
| Підроблений `X-Forwarded-For` | ключі Redis | записана реальна адреса | ✅ |
| API зупинено | `docker compose … stop api` | `/api` 503 JSON, сторінки 200 | ✅ |
| Логи | `docker compose … logs`, пошук error/warning | помилок не знайдено | ✅ |
| Інтерфейс у браузері | вхід і `/account` на dev-сервері | працює | ✅ |
| **Інтерфейс через Nginx у браузері** | відкрити `https://localhost:8443` | браузер не довіряє сертифікату | ⚠️ **не перевірено** |

Отже, CSP перевірено лише за заголовками, а не виконанням сторінки в браузері.

**Не перевірялося:** GitHub Actions, реальні SMTP і Google, сертифікат від довіреного центру, навантаження, інші
браузери, відновлення з резервної копії, аудит залежностей на вразливості.

## 11. Files Changed

**Створено**

| Файл | Навіщо |
| --- | --- |
| `docker-compose.yml`, `docker-compose.local.yml`, `.env.example` | production-стек, локальне доповнення, змінні |
| `frontend/nginx/*` | конфігурація Nginx |
| `deploy/certs/{Dockerfile,openssl.cnf,generate.sh,.dockerignore}` | локальний сертифікат |
| `tools/stack.py`, `tools/smoke.py` | команди стеку та зовнішні перевірки |
| `.gitattributes` | LF для нової платформи |
| `backend/app/modules/users/{seed.py,test_accounts.json}` | тестові акаунти |
| `backend/migrations/versions/0003_value_checks.py` | CHECK-обмеження |
| `backend/tests/api/{test_seed,test_integrity}.py` | тести |
| `frontend/src/pages/account/{sections/*,describeDevice.ts}` | розділення сторінки акаунта |
| `frontend/src/shared/lib/{safePath.ts,safePath.test.ts}` | безпечне повернення |
| `docs/TEST_ACCOUNTS.md`, цей звіт | документація |

**Переміщено:** `pages/public/home/motion.ts` → `shared/motion.ts`; `…/excerpts.ts` → `shared/content/excerpts.ts`.

**Змінено**

| Файли | Що |
| --- | --- |
| `backend/app/{core/security,infrastructure/database}.py` | `same_secret`, `one_of` |
| `backend/app/modules/{auth,users,jobs}/*`, `workers/handlers.py` | Enum, гонки, seed-команда |
| `backend/openapi.json`, `frontend/src/shared/api/schema.d.ts` | згенеровано заново |
| `backend/tests/*` | переїзд `Role` |
| `backend/Dockerfile`, `frontend/Dockerfile`, `.dockerignore`, `.gitignore` | образи та винятки |
| `frontend/src/{app/queryClient.ts,features/auth/*,pages/*,test/setup.ts}` | пункти 9–13 |
| `docs/DEVELOPMENT.md`, `docs/IMPLEMENTATION_PROGRESS.md`, `README.md` | посилання й стан |

## 12. Known Issues

1. Публікацій, коментарів, модерації контенту ще немає (фази 3–6), тож RBAC для створення, редагування та
   публікації перевірено лише на рівні таблиці дозволів.
2. Немає інтерфейсу адміністратора.
3. Чинний сайт (`dist/`, `supabase/`) не рефакторений; його ризики (S1–S6, M1–M4) у PROJECT_AUDIT.md лишаються.
4. Немає резервного копіювання бази.
5. Redis без пароля; захист — лише ізольована мережа. Якщо Redis недоступний, ліміти спроб не діють (свідоме
   рішення проєкту).
6. Healthcheck scheduler відсутній.
7. Nginx приймає будь-який `Host` (default server).
8. Пункти 15–16 із таблиці знахідок.
9. Вхідна дія «видалити акаунт» підтверджується адресою, а не паролем (чинна поведінка, не змінювалася).

## 13. How to Run

Потрібні Docker і Python 3.10+ (лише для `tools/`).

```sh
python tools/stack.py up      # .env із секретами, build, міграції, сертифікат, запуск
python tools/stack.py seed    # тестові акаунти
python tools/stack.py smoke   # перевірка
```

| Що | Адреса |
| --- | --- |
| Сайт | https://localhost:8443 (HTTP 8080 перенаправляє) |
| API | https://localhost:8443/api/v1, документація `/api/v1/docs` |
| Стан | https://localhost:8443/health/ready |

| Дія | `python tools/stack.py …` |
| --- | --- |
| Лише збірка | `build` |
| Зупинити (дані лишаються) | `down` |
| Перезапуск / перезбірка | `restart` / `rebuild` |
| Стан / логи | `status` / `logs api worker` |
| Міграції / healthcheck / сертифікат | `migrate` / `health` / `cert` |

Інші порти: `HTTP_PORT`, `HTTPS_PORT`. **`.env` не видаляйте:** пароль бази задається під час створення тому.

Без Python: `docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build --wait`
(`.env` тоді заповніть за `.env.example`).

Розробка з hot reload і тестами: [DEVELOPMENT.md](DEVELOPMENT.md).

## 14. Production Readiness

**Не готово.** Перед запуском:

1. Дописати функціональність (фази 3–8) і перенести дані ([DATA_MIGRATION_PLAN.md](DATA_MIGRATION_PLAN.md)).
2. Довірений TLS-сертифікат, його оновлення та права для uid 101; домен у `.env`.
3. SMTP (без нього листи не надсилаються) і, за потреби, Google OAuth.
4. Резервні копії PostgreSQL та перевірка відновлення.
5. Моніторинг і сповіщення; відхилення чужих `Host`.
6. Секрети з менеджера секретів; права БД лише на додавання для audit log.
7. Аудит залежностей і образів, фіксація образів за digest.
8. Перевірити CSP у браузері з довіреним сертифікатом; прогнати CI.

Запуск на сервері: заповнити `.env` і виконати `docker compose up -d --build --wait` (без локального файлу).
Сертифікат і його оновлення: [SERVER_SETUP.md](SERVER_SETUP.md).
