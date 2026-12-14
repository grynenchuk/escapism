# Escapism

Український літературний простір: https://escapism.top

## Технології

- Інтерфейс: статичні HTML, CSS і JavaScript у `dist/`; встановлюваний PWA.
- Публікація сайту: ChatGPT Sites (`.openai/hosting.json`), статичні файли на інфраструктурі Cloudflare.
- Дані та вхід: Supabase (Postgres, Auth, Storage, Edge Functions). SQL-зміни та функції лежать у `supabase/`.
- Аналітика: PostHog.

`dist/` у корені — робочі файли чинного сайту, а не тимчасовий результат збірки.

## Нова платформа (у розробці)

`backend/` (FastAPI) і `frontend/` (React) — нова версія, яка ще не замінює чинний сайт. Запуск і перевірки описано в [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), стан робіт — у [docs/IMPLEMENTATION_PROGRESS.md](docs/IMPLEMENTATION_PROGRESS.md).

Запуск нової платформи з Nginx і локальним HTTPS: `python tools/stack.py up`, потім https://localhost:8443. Звіт про
аудит і розгортання: [docs/PROJECT_TECHNICAL_AUDIT_AND_REFACTORING.md](docs/PROJECT_TECHNICAL_AUDIT_AND_REFACTORING.md).

## Локальний перегляд чинного сайту

Запустіть статичний HTTP-сервер з кореня репозиторію, наприклад `python3 -m http.server 8000 --directory dist`, і відкрийте `http://localhost:8000`. Функції, що потребують бази даних, працюють із налаштованим проєктом Supabase; не запускайте зміни SQL на робочій базі без перегляду.

## Спільна робота

Основна гілка — `main`. Створюйте окрему гілку для кожної правки та надсилайте pull request для перегляду. Публікація на `escapism.top` виконується окремо через ChatGPT Sites; сам push у GitHub не оновлює сайт.

Не додавайте до Git приватні ключі, паролі, токени та файли `.env`. Публічний ключ Supabase у клієнтському JavaScript не є серверним секретом. Для доступу розробника до Supabase та Sites потрібні окремі права, які власник може надати за потреби.
