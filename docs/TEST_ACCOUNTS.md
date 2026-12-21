# Тестові облікові записи

Лише для локального комп’ютера. Паролі публічні (вони в репозиторії), тому команда відмовляється працювати, якщо
`ESC_ENVIRONMENT=production` або `ESC_SITE_URL` не є локальною адресою (`localhost`, `127.0.0.1`, `::1`, `*.localhost`,
`*.test`). Джерело даних: `backend/app/modules/users/test_accounts.json`.

| Роль | Username (адреса сторінки) | Email | Пароль |
| --- | --- | --- | --- |
| reader | `test-reader` | reader@example.com | `local-only-Reader-4hq9-zoshyt` |
| author | `test-author` | author@example.com | `local-only-Author-7mz2-chernetka` |
| moderator | `test-moderator` | moderator@example.com | `local-only-Moder-3xk8-poriadok` |
| editor | `test-editor` | editor@example.com | `local-only-Editor-9dp5-korektura` |
| administrator | `test-admin` | administrator@example.com | `local-only-Admin-2vn6-kliuchi` |
| super_administrator | `test-superadmin` | superadmin@example.com | `local-only-Super-8tb4-pechatka` |

Вхід виконується за email. Окремого поля username у системі немає: його роль виконує адреса сторінки (`slug`).
Guest не має облікового запису: це будь-який відвідувач без входу.

## Відзнаки тестового користувача

`python -m app.demo_honours` (після `seed-test-accounts`; `tools/stack.py seed` запускає її сам) робить `test-user`
автором із відкритою сторінкою та додає 52 вірші, 11 оповідей, досягнення, 11 нагород, почесний титул і
сертифікати. Повторний запуск нічого не дублює. `seed-test-accounts` повертає обліковий запис до закритого читача,
тож після нього сід варто запустити ще раз.

## Призначення та можливості

| Роль | Навіщо | Що дозволяє API зараз | Дозволи, для яких ще немає endpoint |
| --- | --- | --- | --- |
| reader | звичайний читач | власний профіль, пароль, сеанси, видалення акаунта | — |
| author | автор із відкритим профілем | те саме | `work.create` |
| moderator | модерація | перегляд і пошук користувачів | `comment.moderate` |
| editor | редакція | лише дії з власним акаунтом | `work.review/publish/feature/edit_any`, `taxonomy.manage` |
| administrator | адміністрування | користувачі, ролі (крім адміністраторських), призупинення, журнал аудиту | `work.delete_any`, `media.manage`, `announce`, `analytics.view`, `jobs.manage` |
| super_administrator | власник | усе вище, а також призначення адміністраторів | `settings.manage` |

Тестовий автор **не** має права публікувати без перевірки (`may_publish_directly = false`), як і будь-який новий автор.

## Створення

Локальний стек (https://localhost:8443):

```sh
python tools/stack.py up
python tools/stack.py seed  # акаунти, автори та опубліковані тестові пости
```

Стек розробки (http://localhost:5173):

```sh
docker compose -f docker-compose.dev.yml exec api python -m app.modules.users.commands seed-test-accounts
docker compose -f docker-compose.dev.yml exec api python -m app.modules.users.commands seed-test-works
```

## Повторне створення

Запустіть ту саму команду. Дублікати не з’являються; пароль, ролі, статус, адреса сторінки та видимість цих шести
записів повертаються до описаних тут. Видалений тестовий акаунт буде створено знову.

Після багатьох входів поспіль може спрацювати обмеження (10 спроб на акаунт, 30 з пристрою за 15 хвилин). Воно
скидається з часом або командою `python tools/stack.py restart redis`.

## Test activity

`python tools/stack.py seed` also writes activity between these accounts (`backend/app/demo.py`): works with
chapters and covers, follows, posts with replies and likes, notifications, three conversations, stories with
reactions, Sparks and worn shop items. Sign in as `author@example.com` to see most of it. Stories live a day:
run the command again to bring them back.

It also fills communities, events, contests (one taking entries, one voting, one finished with awards) and
their posts, with generated placeholder pictures (`backend/app/demo_life.py`).

## Left to try by hand

`backend/app/demo_open.py` leaves these untouched by the reader and the test author:

- contests «Весняна проба пера» (enter a text) and «Нічне місто» (cast a ballot);
- events «Відкрита зустріч читачів» (sign up), «Камерна майстерня» (join the queue), «Клуб критиків» (ask to
  join), «Вечір за запрошенням» (the author accepts an invitation);
- communities «Поетичні п’ятниці» (join), «Кімната редакторів» (ask to join), «Товариство перекладачів» (the
  author accepts an invitation).

The author also has a pending invitation to the team of «Відкрита зустріч читачів».
