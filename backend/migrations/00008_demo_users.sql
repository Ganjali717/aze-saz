-- Test users of the local stack, one per role (EM 2026-12-22). Created only
-- with APP_ENV=development (`api dev users`); the service refuses their
-- login in every other environment.

-- +goose Up
ALTER TABLE users ADD COLUMN is_demo boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE users DROP COLUMN is_demo;
