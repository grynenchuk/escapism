# Налаштування входу через Google (OAuth) для Ескапізму

Ця інструкція покроково показує, як створити проєкт у Google Cloud, OAuth Client ID і внести ключі в `.env`.

## Що потрібно отримати

| Змінна в `.env` | Звідки | Обов'язково |
|---|---|---|
| `ESC_GOOGLE_CLIENT_ID` | Google Cloud Console, OAuth client | Для входу через Google |
| `ESC_GOOGLE_CLIENT_SECRET` | Там само | Для входу через Google |
| `ESC_SECRET_KEY` | Генерується `tools/stack.py init` | Так |
| `POSTGRES_PASSWORD` | Генерується `tools/stack.py init` | Так (лише літери й цифри) |
| `ESC_SITE_URL` | Адреса, з якої заходите на сайт | Так |
| `ESC_ALLOWED_ORIGINS` | Та сама адреса | Так |
| `ESC_SMTP_*` | Поштовий сервіс | Ні (без нього листи пишуться в лог) |

---

## Крок 1. Створити проєкт у Google Cloud

1. Відкрийте <https://console.cloud.google.com> і увійдіть у свій Google-акаунт.
2. У верхньому меню натисніть вибір проєкту, потім **New project**.
3. Назвіть проєкт, наприклад `escapism`, і натисніть **Create**.
4. Переконайтеся, що зверху вибрано цей проєкт.

## Крок 2. Налаштувати екран згоди OAuth

1. Меню → **APIs & Services** → **OAuth consent screen**.
   У новому інтерфейсі це розділ **Google Auth Platform**.
2. Натисніть **Get started** або **Configure consent screen**.
3. Заповніть поля:
   - **App name**: назва застосунку;
   - **User support email**: ваша пошта;
   - **Audience**: **External**;
   - **Developer contact email**: ваша пошта.
4. Збережіть. Для особистого використання залиште статус **Testing**.
5. Якщо є розділ **Test users**, додайте email акаунтів, які будуть входити. У режимі Testing без цього вхід не працюватиме.

## Крок 3. Створити OAuth Client ID

1. Меню → **APIs & Services** → **Credentials** (у Google Auth Platform це розділ **Clients**).
2. Натисніть **Create credentials** → **OAuth client ID**.
3. **Application type**: **Web application**. Назва довільна.
4. У полі **Authorized redirect URIs** натисніть **Add URI** і вставте адресу, яка має збігатися з `ESC_SITE_URL` + `/api/v1/auth/google/callback`:
   - локальний запуск: `https://localhost:8443/api/v1/auth/google/callback`
   - продакшн: `https://ваш-домен/api/v1/auth/google/callback`
5. Якщо з'явилося поле **Authorized JavaScript origins**, додайте `https://localhost:8443` (або ваш домен). Для цього серверного потоку воно не обов'язкове.
6. Натисніть **Create**. Скопіюйте **Client ID** і **Client secret**.

> **Важливо:** redirect URI має збігатися повністю, включно з `https`, портом і шляхом. Інакше Google покаже помилку `redirect_uri_mismatch`.

> **Обмеження для локального запуску:** Google не приймає IP-адреси (наприклад, `192.168.0.199`) і не завжди приймає самопідписані сертифікати. Для входу через Google використовуйте `localhost`. Для входу з інших пристроїв у мережі потрібен справжній домен.

## Крок 4. Заповнити `.env`

У корені проєкту, у PowerShell:

```powershell
Copy-Item .env.example .env
python tools/stack.py init
```

`tools/stack.py init` згенерує `ESC_SECRET_KEY` і `POSTGRES_PASSWORD`. Потім відкрийте `.env` і вставте значення для локального запуску:

```
ESC_GOOGLE_CLIENT_ID=ваш-client-id.apps.googleusercontent.com
ESC_GOOGLE_CLIENT_SECRET=ваш-client-secret
ESC_SITE_URL=https://localhost:8443
ESC_ALLOWED_ORIGINS=https://localhost:8443
```

Для SMTP заповніть `ESC_SMTP_HOST`, `ESC_SMTP_PORT`, `ESC_SMTP_USER` і `ESC_SMTP_PASSWORD`, якщо потрібна реальна відправка листів.

Файл `.env` ігнорується Git. Не додавайте реальні секрети в `.env.example` чи інші файли репозиторію.

## Крок 5. Перевірка

- Кнопка входу через Google з'являється лише тоді, коли заповнені і `ESC_GOOGLE_CLIENT_ID`, і `ESC_GOOGLE_CLIENT_SECRET`.
- Після входу через Google браузер повертається на `/api/v1/auth/google/callback` без помилок.
- Якщо бачите `redirect_uri_mismatch`, перевірте, що URI в Google Cloud збігається з `ESC_SITE_URL` + `/api/v1/auth/google/callback`.
- Якщо бачите `access_denied` у тестовому режимі, перевірте, що ваш email доданий у **Test users**.

## Типові помилки

| Симптом | Причина | Що зробити |
|---|---|---|
| `redirect_uri_mismatch` | URI в Google не збігається з адресою сайту | Виправте URI або `ESC_SITE_URL` |
| `access_denied` | Акаунт не в Test users | Додайте email у розділ Test users |
| Немає кнопки Google | Не задано Client ID або Secret | Перевірте `.env` і перезапустіть стек |
| Помилка сертифіката | Самопідписаний сертифікат | Довірте сертифікат у браузері або використайте домен |
