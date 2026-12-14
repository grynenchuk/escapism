# syntax=docker/dockerfile:1
# For local development only. The key is made at run time into a volume; no image ever holds one.
FROM alpine:3.22
RUN apk add --no-cache openssl
COPY openssl.cnf generate.sh /etc/certs/
CMD ["sh", "/etc/certs/generate.sh"]
