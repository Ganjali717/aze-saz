# syntax=docker/dockerfile:1
# Production image (EM item 3): the Go binary, the built site (dist) and
# ffmpeg. No Node in production (architect's decision): Node exists only in
# the `web` build stage. Multi-arch (linux/amd64, linux/arm64; prod is a
# Hetzner CAX21, Arm64), each arch built natively in CI and pushed to ghcr.io.
# The server only pulls: `docker compose pull && docker compose up -d`.
ARG GO_IMAGE=golang:1.26-bookworm
ARG NODE_IMAGE=node:22-bookworm-slim
ARG RUN_IMAGE=debian:bookworm-slim

FROM ${NODE_IMAGE} AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
# The optional "ca" secret only exists behind an intercepting proxy.
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
    npm ci --no-audit --no-fund --ignore-scripts
COPY frontend/ ./
COPY assets/ /src/assets/
RUN npx vite build --emptyOutDir

FROM ${GO_IMAGE} AS build
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export SSL_CERT_FILE=/run/secrets/ca; fi; go mod download
COPY backend/ ./
ARG VERSION=dev
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

FROM ${RUN_IMAGE}
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates curl \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home-dir /app --shell /usr/sbin/nologin goyce
WORKDIR /app
COPY --from=build /out/api /usr/local/bin/api
COPY --from=web /src/frontend/dist /app/web
COPY scripts/api-run.sh /usr/local/bin/api-run.sh
ENV APP_ENV=production \
    API_ADDR=:8080 \
    WEB_DIR=/app/web \
    GOMEMLIMIT=250MiB
USER goyce
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=60s CMD curl -fsS http://localhost:8080/api/v1/health || exit 1
CMD ["sh", "/usr/local/bin/api-run.sh"]
