-- +goose Up
-- «Şifrəni unutmusunuz?» (Ganjali 25.12): a link by mail, good once and for
-- 30 minutes. Only the hash of its token. Closed rows stay for a day: they
-- count how many letters one person got.
CREATE TABLE password_resets (
    token_hash bytea PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    failures   integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    closed_at  timestamptz
);
CREATE INDEX password_resets_user ON password_resets (user_id, created_at);

-- +goose Down
DROP TABLE password_resets;
