.DEFAULT_GOAL := help
SHELL := /bin/sh

VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
COMMIT  ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo unknown)
LDFLAGS := -s -w -X main.version=$(VERSION) -X main.commit=$(COMMIT)

.PHONY: help dev dev-local down db-reset test lint glyphs build clean

help: ## Show available targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*## "}{printf "  %-10s %s\n", $$1, $$2}'

dev: ## Run api + web + postgres in Docker (http://localhost:5173)
	sh scripts/dev-env.sh
	docker compose up

dev-local: ## Run api + web natively (needs Go 1.26+ and Node 22)
	cd frontend && npm ci --no-audit --no-fund
	@trap 'trap - INT TERM; kill 0' INT TERM; \
	  sh scripts/dev-api.sh & \
	  (cd frontend && npm run dev) & \
	  wait

down: ## Stop the Docker dev stack
	docker compose down

db-reset: ## Drop the dev Postgres volume (roles are re-created on next start)
	docker compose rm -sfv postgres
	docker volume rm -f goyce-portal-dev_pg-data

test: ## Run backend tests (race detector), frontend type check and vitest
	cd backend && go test -race -count=1 ./...
	cd frontend && npm run typecheck && npm test

glyphs: ## Check every bundled font face draws all 14 Azerbaijani letters (needs fonttools, brotli)
	cd frontend && python3 -I scripts/check-glyphs.py

lint: ## gofmt, go vet, eslint, tsc
	@unformatted="$$(cd backend && gofmt -l .)"; \
	  if [ -n "$$unformatted" ]; then echo "gofmt needed:"; echo "$$unformatted"; exit 1; fi
	cd backend && go vet ./...
	cd frontend && npm run lint && npm run typecheck

build: ## Build bin/api and frontend/dist
	cd backend && CGO_ENABLED=0 go build -trimpath -ldflags "$(LDFLAGS)" -o ../bin/api ./cmd/api
	cd frontend && npm run build

clean: ## Remove build output
	rm -rf bin frontend/dist
