# syntax=docker/dockerfile:1
FROM node:24-alpine AS base
WORKDIR /srv
RUN chown node:node /srv
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force

# Used by docker-compose.dev.yml, which mounts the source over /srv and keeps node_modules in a volume.
FROM base AS dev
CMD ["npm", "run", "dev"]

FROM base AS build
COPY --chown=node:node . .
RUN npm run build

# The only door into the system: serves the built site and passes /api to the backend. Runs as a normal user.
FROM nginxinc/nginx-unprivileged:1.29-alpine AS production
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY nginx/proxy.conf /etc/nginx/snippets/proxy.conf
COPY --from=build /srv/dist /usr/share/nginx/html
EXPOSE 8080 8443
