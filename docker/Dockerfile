FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY patches ./patches
RUN npm install --ignore-scripts && npx patch-package

COPY . .
RUN node scripts/build-hub-client.mjs web && npx expo export -p web

FROM nginx:alpine AS runtime

RUN apk add --no-cache jq

COPY --from=builder /app/dist /usr/share/nginx/html
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=0755 docker/docker-entrypoint.sh /docker-entrypoint.d/40-opera-config.sh

EXPOSE 80
