-- +goose Up
-- Two-factor set up at the first sign-in in the browser (Ganjali 25.12).
-- totp_secret NULL: the authenticator is not set up yet («totp_pending»);
-- the password alone opens nothing but that step.
ALTER TABLE users ALTER COLUMN totp_secret DROP NOT NULL;

-- One started set-up: a cookie of its own, 15 minutes, no access to the CMS.
-- Only the hash of the token; the secret waits sealed for its first code.
CREATE TABLE totp_enrolments (
    token_hash  bytea PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    totp_secret bytea NOT NULL,
    failures    integer NOT NULL DEFAULT 0,
    created_at  timestamptz NOT NULL,
    expires_at  timestamptz NOT NULL
);
CREATE INDEX totp_enrolments_user ON totp_enrolments (user_id);

-- Codes for a lost phone, each good once; keyed hashes only.
CREATE TABLE recovery_codes (
    user_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_hash bytea NOT NULL,
    used_at   timestamptz,
    PRIMARY KEY (user_id, code_hash)
);

-- +goose Down
DROP TABLE recovery_codes;
DROP TABLE totp_enrolments;
DELETE FROM users WHERE totp_secret IS NULL;
ALTER TABLE users ALTER COLUMN totp_secret SET NOT NULL;
