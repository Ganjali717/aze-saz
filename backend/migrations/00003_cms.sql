-- CMS: editors, sessions, login throttle, audit log and public form
-- submissions (M3, docs/em/M3-plan.md).

-- +goose Up
CREATE TABLE users (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email          citext NOT NULL UNIQUE CHECK (length(email) BETWEEN 3 AND 254),
    password_hash  text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
    totp_secret    bytea NOT NULL,          -- AES-256-GCM sealed (AUTH_KEY)
    totp_last_step bigint NOT NULL DEFAULT 0,
    role           text NOT NULL CHECK (role IN ('super_admin', 'science_editor', 'content_editor', 'media_archivist')),
    active         boolean NOT NULL DEFAULT true,
    failed_logins  integer NOT NULL DEFAULT 0,
    first_failure  timestamptz,
    locked_until   timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now(),
    last_login_at  timestamptz
);

CREATE TABLE sessions (
    token_hash   bytea PRIMARY KEY,         -- SHA-256 of the cookie token
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    csrf_token   text NOT NULL,
    created_at   timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL,
    expires_at   timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- Failed sign-ins per client address. ip_key is an HMAC of the address; the
-- address itself is never stored.
CREATE TABLE login_throttle (
    ip_key        text PRIMARY KEY,
    failures      integer NOT NULL,
    first_failure timestamptz NOT NULL,
    locked_until  timestamptz
);

-- Append-only: the application role may insert and read, never change.
CREATE TABLE audit_log (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at          timestamptz NOT NULL DEFAULT now(),
    actor_id    uuid,
    actor_email text,
    action      text NOT NULL,
    entity_kind text,
    entity_id   text,
    ip_key      text,
    diff        jsonb
);
CREATE INDEX audit_entity ON audit_log (entity_kind, entity_id, id);

CREATE TABLE submissions (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    form          text NOT NULL CHECK (form IN ('material', 'contact')),
    name          text NOT NULL CHECK (length(name) <= 120),
    email         text NOT NULL CHECK (length(email) <= 254),
    subject       text NOT NULL DEFAULT '' CHECK (length(subject) <= 200),
    material_type text NOT NULL DEFAULT '' CHECK (length(material_type) <= 60),
    message       text NOT NULL CHECK (length(message) <= 5000),
    consent       boolean NOT NULL CHECK (consent),
    status        text NOT NULL DEFAULT 'yeni' CHECK (status IN ('yeni', 'baxilir', 'qebul', 'redd')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX submissions_list ON submissions (form, status, created_at DESC);

-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'goyce_app') THEN
        REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM goyce_app;
    END IF;
END
$$;
-- +goose StatementEnd

-- +goose Down
DROP TABLE submissions;
DROP TABLE audit_log;
DROP TABLE login_throttle;
DROP TABLE sessions;
DROP TABLE users;
