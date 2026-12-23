-- +goose Up
-- What the owner builds in «Sayt»: pages made of blocks, the theme, menus.
-- One draft per document; publishing copies it into a version the site
-- reads. Restoring an old version publishes it again as a new one.
CREATE TABLE site_docs (
    key         text PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 100),
    draft       jsonb,           -- NULL: nothing changed since the last publish
    rev         bigint NOT NULL DEFAULT 1,
    published   integer,         -- site_versions.n; NULL: the built-in one
    actor_email text NOT NULL,
    updated_at  timestamptz NOT NULL
);
CREATE TABLE site_versions (
    key          text NOT NULL REFERENCES site_docs (key) ON DELETE CASCADE,
    n            integer NOT NULL,
    value        jsonb NOT NULL,
    note         text NOT NULL DEFAULT '',
    actor_email  text NOT NULL,
    published_at timestamptz NOT NULL,
    PRIMARY KEY (key, n)
);

-- Menus saved before: their first published version. site_settings keeps the
-- old rows, unread from now on, so a rollback loses nothing.
INSERT INTO site_docs (key, draft, published, actor_email, updated_at)
    SELECT key, NULL, 1, actor_email, updated_at FROM site_settings WHERE key IN ('menu', 'footer', 'topbar');
INSERT INTO site_versions (key, n, value, actor_email, published_at)
    SELECT key, 1, value, actor_email, updated_at FROM site_settings WHERE key IN ('menu', 'footer', 'topbar');

-- +goose Down
DROP TABLE site_versions;
DROP TABLE site_docs;
