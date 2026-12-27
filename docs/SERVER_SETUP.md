# Сервер і довірений сертифікат

Для Ubuntu з Docker (Compose), Git і certbot. Відкриті порти: 22, 80, 443. Репозиторій лежить у `/opt/escapism`,
домен уже вказує на сервер. Замість `example.org` підставте свій. Команди виконуються від `root`.

1. Заповнити `/opt/escapism/.env` за `.env.example`. `TLS_CERT_DIR` можна лишити порожнім
   (тоді це `deploy/certs/production`).

2. Отримати перший сертифікат. nginx ще не запущений, тому certbot сам відповідає на порту 80:

       certbot certonly --standalone -d example.org \
         --deploy-hook "sh /opt/escapism/deploy/certbot/deploy-hook.sh"

3. Запустити стек:

       cd /opt/escapism && docker compose up -d --build --wait

4. Перевести оновлення на працюючий nginx. Без цього кроку воно не пройде, бо порт 80 зайнятий:

       certbot reconfigure --cert-name example.org --webroot -w /opt/escapism/deploy/acme

5. Перевірити: `certbot renew --dry-run`. Далі сертифікат оновлює `certbot.timer`, а
   [`deploy-hook.sh`](../deploy/certbot/deploy-hook.sh) копіює його для nginx і перечитує конфігурацію.
