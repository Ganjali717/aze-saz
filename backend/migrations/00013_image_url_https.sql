-- Picture addresses are https only (EM 23.12). The one exception is the
-- object store of the local dev stack (MEDIA_PUBLIC_BASE =
-- http://localhost:8333/…, docker-compose.yml).

-- +goose Up
ALTER TABLE images DROP CONSTRAINT IF EXISTS images_url_check;
ALTER TABLE images ADD CONSTRAINT images_url_check
    CHECK (url ~ '^(https://[^\s/]+|http://(localhost|127\.0\.0\.1)(:[0-9]+)?)/\S+$');

-- +goose Down
ALTER TABLE images DROP CONSTRAINT IF EXISTS images_url_check;
ALTER TABLE images ADD CONSTRAINT images_url_check CHECK (url ~ '^https?://[^\s/]+/\S+$');
