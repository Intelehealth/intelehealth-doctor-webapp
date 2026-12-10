# Doctor webapp image for the testezazi / ezazi servers.
#
# The server's .env must sit in the build context (repo root) before
# `docker build` runs: the ezazi-web workflow copies it down from
# /home/ubuntu/deploy/webapp/.env. `npm run build` runs scripts/set-env.js
# first, which fails the build if .env is missing or incomplete. The values
# are fixed into the bundle at build time, so each server needs its own image.

# ---------- build ----------
FROM node:18.14-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install --legacy-peer-deps

COPY . .

ENV NODE_OPTIONS=--max-old-space-size=4096
RUN npm run build

# ---------- serve ----------
FROM nginx:1.27-alpine

RUN rm -rf /usr/share/nginx/html/*
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/intelehealth-ui /usr/share/nginx/html/intelehealth

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
