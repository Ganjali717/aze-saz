.DEFAULT_GOAL := help
SHELL := /bin/sh

VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
COMMIT  ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo unknown)
LDFLAGS := -s -w -X main.version=$(VERSION) -X main.commit=$(COMMIT)

.PHONY: help dev dev-local down db-reset migrate seed import test-pg sqlc test lint glyphs build clean

help: ## Show available targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*## "}{printf "  %-10s %s\n", $$1, $$2}'

up: ## Production path in Docker: built site served by the API (http://localhost:8080)
	sh scripts/dev-env.sh
	docker compose up

dev: ## Same plus Vite with HMR (http://localhost:5173)
	sh scripts/dev-env.sh
	docker compose --profile dev up

dev-local: ## Run api + web natively (needs Go 1.26+ and Node 22)
	cd frontend && npm ci --no-audit --no-fund
	@trap 'trap - INT TERM; kill 0' INT TERM; \
	  sh scripts/dev-api.sh & \
	  (cd frontend && npm run dev) & \
	  wait

down: ## Stop the Docker stack
	docker compose --profile dev down

# DSNs for the dev Postgres from the generated .env (never printed).
PG_ENV = set -a && . ./.env && set +a && \
	export MIGRATE_DATABASE_URL="postgres://goyce_migrator:$${DB_MIGRATOR_PASSWORD}@127.0.0.1:5432/goyce?sslmode=disable" \
	       DATABASE_URL="postgres://goyce_app:$${DB_APP_PASSWORD}@127.0.0.1:5432/goyce?sslmode=disable"

migrate: ## Apply migrations to the dev Postgres (role goyce_migrator)
	@$(PG_ENV) && cd backend && go run ./cmd/api migrate up

seed: ## Load the sample data into the dev Postgres (role goyce_app)
	@$(PG_ENV) && cd backend && go run ./cmd/api seed

import: ## Import the research packages as drafts into the dev Postgres (development/staging)
	@$(PG_ENV) && cd backend && go run ./cmd/api import ../research/wiki-goyce-ashiqs/data ../research/goyce-elmi-irs/data

test-pg: ## Run the PostgreSQL adapter tests against a throwaway goyce_test database
	@sh scripts/test-pg.sh

sqlc: ## Regenerate the postgres adapter queries (sqlc 1.31.1)
	cd backend && sqlc generate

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
