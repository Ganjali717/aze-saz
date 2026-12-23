-- +goose Up
-- The team (C7): names and pictures of the editors, links for new ones and
-- for a new phone or password, and sessions an editor can end.
CREATE TABLE user_profiles (
    user_id    uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    name       text NOT NULL DEFAULT '' CHECK (length(name) <= 80),
    avatar     bytea CHECK (length(avatar) <= 100000), -- a small JPEG made by the server
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- A link works once and for a few days. Only the hash of its token is
-- kept; the TOTP secret waits sealed until its first code is right.
CREATE TABLE team_links (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash  bytea NOT NULL UNIQUE,
    kind        text NOT NULL CHECK (kind IN ('invite', 'totp', 'password')),
    email       citext NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
    name        text NOT NULL DEFAULT '' CHECK (length(name) <= 80),
    role        text NOT NULL CHECK (role IN ('super_admin', 'science_editor', 'content_editor', 'media_archivist')),
    user_id     uuid REFERENCES users (id) ON DELETE CASCADE, -- NULL: a new editor
    totp_secret bytea,
    failures    integer NOT NULL DEFAULT 0,
    created_at  timestamptz NOT NULL,
    expires_at  timestamptz NOT NULL,
    used_at     timestamptz,
    CHECK ((kind = 'invite') = (user_id IS NULL))
);
CREATE INDEX team_links_email ON team_links (email);

ALTER TABLE sessions ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE sessions ADD COLUMN agent text NOT NULL DEFAULT '' CHECK (length(agent) <= 80); -- «Chrome · Windows»
CREATE UNIQUE INDEX sessions_id ON sessions (id);

-- +goose Down
DROP INDEX sessions_id;
ALTER TABLE sessions DROP COLUMN agent, DROP COLUMN id;
DROP TABLE team_links;
DROP TABLE user_profiles;
