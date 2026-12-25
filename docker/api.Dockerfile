# syntax=docker/dockerfile:1
# API image of the local stack (M4.1): the binary is built here, not in the
# running container, so `go build` (hundreds of MB) never counts against the
# API's memory budget (120 MB idle / 300 MB peak). Hot reload of Go code is
# `make dev-local`. Production builds its own image (Infra).
FROM golang:1.26 AS build
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
# The optional "ca" secret only exists behind an intercepting proxy.
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export SSL_CERT_FILE=/run/secrets/ca; fi; go mod download
COPY backend/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg poppler-utils ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY --from=build /out/api /usr/local/bin/api
COPY research/wiki-goyce-ashiqs/data /app/research/wiki-goyce-ashiqs/data
COPY research/goyce-elmi-irs/data /app/research/goyce-elmi-irs/data
COPY scripts/api-run.sh /usr/local/bin/api-run.sh
CMD ["sh", "/usr/local/bin/api-run.sh"]
