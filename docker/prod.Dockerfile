# syntax=docker/dockerfile:1
# Production images (EM 2026-12-22): two targets from one file.
#   api     — Go binary + built site, distroless, no shell, no Node (~30 MB)
#   worker  — Go binary + ffmpeg (media pipeline), one job at a time
# Multi-arch (linux/amd64, linux/arm64; prod is a Hetzner CAX21, Arm64): Go
# and Vite run on the build machine ($BUILDPLATFORM) and Go cross-compiles
# (GOARCH=$TARGETARCH), so no emulation is needed for them; only the worker's
# apt-get runs under QEMU for arm64. Built and pushed to ghcr.io on tags v*.
ARG GO_IMAGE=golang:1.26-bookworm
ARG NODE_IMAGE=node:22-bookworm-slim
ARG API_BASE=gcr.io/distroless/static-debian12:nonroot
ARG WORKER_BASE=debian:bookworm-slim

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS web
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

FROM --platform=$BUILDPLATFORM ${GO_IMAGE} AS build
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export SSL_CERT_FILE=/run/secrets/ca; fi; go mod download
COPY backend/ ./
ARG TARGETOS=linux
ARG TARGETARCH
ARG VERSION=dev
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags="-s -w -X main.version=${VERSION} -X main.commit=${VERSION}" -o /out/api ./cmd/api

FROM ${WORKER_BASE} AS worker
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg poppler-utils ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home-dir /app --shell /usr/sbin/nologin goyce
WORKDIR /app
COPY --from=build /out/api /usr/local/bin/api
COPY scripts/api-run.sh /usr/local/bin/api-run.sh
ENV APP_ENV=production GOMEMLIMIT=500MiB
USER goyce
CMD ["sh", "/usr/local/bin/api-run.sh", "worker"]

FROM ${API_BASE} AS api
COPY --from=build /out/api /usr/local/bin/api
COPY --from=web /src/frontend/dist /app/web
ENV APP_ENV=production \
    API_ADDR=:8080 \
    WEB_DIR=/app/web \
    MEDIA_WORKER=off \
    GOMEMLIMIT=250MiB
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=4s --start-period=30s CMD ["/usr/local/bin/api", "health"]
ENTRYPOINT ["/usr/local/bin/api"]
CMD ["start"]
