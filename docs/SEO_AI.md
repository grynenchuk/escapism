# SEO та оптимізація для ШІ-пошуку

Затверджено замовником 2026-12-19. Реалізує рішення A5 з [TARGET_ARCHITECTURE.md](TARGET_ARCHITECTURE.md): API
вставляє метадані й повний текст у зібрану HTML-оболонку, React замінює їх після завантаження. Без SSR на Node і без
нових фреймворків. Усі отримують однаковий вміст (без окремої версії для ботів).

## Backend (`backend/app/modules/seo`)

- HTML для публічних сторінок: `/`, `/read`, `/works/{slug}` і глави, `/authors/{slug}`, `/contests`,
  `/contests/{slug}`, `/events`, `/events/{slug}`, `/communities/{slug}`, `/publish`, `/privacy`, `/terms`, `/delete-account`.
- Текст юридичних сторінок — у `legal.json`, з копією в `frontend/src/shared/content/legal.json` (тест звіряє їх).
  Зміна тексту потребує нової `version` і такого самого `LEGAL_VERSION` в `users/service.py`.
- `/publish` — запрошення для авторів («опублікувати твір»). Текст у `publish.json`, з копією в
  `frontend/src/shared/content/publish.json` (тест звіряє їх).
- Заголовки сторінок однакові в `service.py` і `frontend/src/shared/seo/titles.ts`; у назві твору є його вид
  («вірш», «проза», «книга»), якщо рубрика його визначає.
- У `<head>`: `title`, `description`, `canonical`, Open Graph і Twitter Card (з картинкою, де є), JSON-LD schema.org
  (`CreativeWork`/`Book`/`Chapter`, `Person`, `Event`, `Organization`, `BreadcrumbList`, `WebSite`).
- У `#root`: семантичний HTML із заголовком, автором, датою й повним текстом. Увесь користувацький текст
  екранується, у тому числі всередині JSON-LD (`<`, `>`, `&`); `dangerous`-вставок немає.
- Видимість — тими самими правилами, що й API. Чернетки, приховане, приватне та видалене: 404 без вмісту.
  `unlisted` — доступне за посиланням, але `noindex` і не в карті сайту. Вірші конкурсу зʼявляються, коли
  закінчиться прийом, так само як в API; бали до завершення — ніколи.
- `GET /sitemap.xml` (головні розділи й усі публічні адреси, з поділом після 50 000 адрес, `lastmod`), `GET /robots.txt`, `GET /llms.txt` (короткий опис
  сайту й головні розділи; користь не доведена, тому мінімально).
- Коректні коди 404 і 301 (після зміни slug, якщо така можливість є).

## Боти

`robots.txt` закриває особисті розділи (`/account`, `/messages`, `/notifications`, `/wallet`, `/reader`, `/api/`
тощо). ШІ-боти:

| Дозволені (пошук і відповіді з посиланням) | Заборонені (збір для навчання) |
| --- | --- |
| `OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot`, Googlebot, Bingbot | `GPTBot`, `ClaudeBot`, `Google-Extended`, `CCBot`, `Applebot-Extended`, `meta-externalagent` |

Назви агентів звірити з документацією постачальників під час реалізації. Заборона діє лише на тих, хто її
дотримується. Список — в одному місці, щоб замовник міг змінити політику.

## Nginx і frontend

- Публічні адреси з переліку, `sitemap.xml`, `robots.txt`, `llms.txt` проксуються на API; решта — статика. Якщо API
  недоступний, віддається звичайна оболонка. CSP не послаблювати.
- Заголовки на клієнті збігаються з серверними; особисті сторінки мають `noindex`.
- Швидкість: ліниве завантаження зображень із заданими розмірами, кешування, перевірка на телефоні.

## Тести

Текст є в HTML без JavaScript; приватне й чернетки не витікають; екранування (`</script>` у назві); карта сайту без
прихованого; `robots.txt`; після `python tools/stack.py up` — перевірка `smoke` на публічній сторінці.

Позиції в пошуку та згадки ШІ не гарантуються. Ефект буде лише після переходу escapism.top на нову платформу.
