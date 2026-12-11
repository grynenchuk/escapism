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

# The static files. Phase 9 adds the nginx image that serves them.
FROM base AS build
COPY --chown=node:node . .
RUN npm run build
