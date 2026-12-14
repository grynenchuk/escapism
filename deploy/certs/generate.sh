#!/bin/sh
# Makes a self-signed certificate in /certs, unless a usable one is already there. FORCE=1 replaces it.
set -eu

cert=/certs/fullchain.pem
key=/certs/privkey.pem
days=397          # the longest a browser accepts
renew_before=2592000  # seconds: 30 days

if [ "${FORCE:-0}" != 1 ] && [ -f "$key" ] && openssl x509 -in "$cert" -noout -checkend "$renew_before" >/dev/null 2>&1; then
  echo "The certificate is still valid:"
else
  umask 077
  rm -f "$cert" "$key"
  openssl req -x509 -nodes -newkey rsa:2048 -days "$days" -config /etc/certs/openssl.cnf -keyout "$key" -out "$cert"
  # nginx runs as user 101 and only reads.
  chown 101:101 "$key" "$cert"
  chmod 400 "$key"
  chmod 444 "$cert"
  echo "A new self-signed certificate:"
fi
openssl x509 -in "$cert" -noout -subject -enddate -ext subjectAltName
