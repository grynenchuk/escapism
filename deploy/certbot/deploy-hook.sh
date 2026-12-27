#!/bin/sh
# certbot runs this after it issues or renews a certificate. It copies the pair to the directory nginx
# mounts (TLS_CERT_DIR), readable by user 101, and reloads nginx. certbot's own files are links that a
# container cannot follow, and only root may read the key.
#
#   certbot certonly ... --deploy-hook "sh /opt/escapism/deploy/certbot/deploy-hook.sh"
set -eu

: "${RENEWED_LINEAGE:?certbot sets this; by hand give /etc/letsencrypt/live/<domain>}"

root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$root"

target=${TLS_CERT_DIR:-}
if [ -z "$target" ] && [ -f .env ]; then
  target=$(sed -n 's/^TLS_CERT_DIR=//p' .env | tail -n 1 | tr -d "\r\"'")
fi
target=${target:-./deploy/certs/production}

mkdir -p "$target"
chmod 755 "$target"
# Written beside the old file and renamed, so that nginx never reads half a file.
install -o 101 -g 101 -m 444 "$RENEWED_LINEAGE/fullchain.pem" "$target/fullchain.pem.new"
install -o 101 -g 101 -m 400 "$RENEWED_LINEAGE/privkey.pem" "$target/privkey.pem.new"
mv -f "$target/fullchain.pem.new" "$target/fullchain.pem"
mv -f "$target/privkey.pem.new" "$target/privkey.pem"

# Before the first start there is no nginx to reload.
if [ -n "$(docker compose ps -q --status running nginx)" ]; then
  docker compose exec -T nginx nginx -s reload </dev/null
fi
