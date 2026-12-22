-- +goose Up
-- Site settings edited in the CMS (M3 extended): one JSON document per key.
-- site: contacts, socials, banner, maintenance; menu/footer/topbar, home
-- blocks and UI text overrides use their own keys. Secrets and security
-- policy are never stored here (they stay in env).

CREATE TABLE site_settings (
    key         text COLLATE "C" PRIMARY KEY CHECK (key IN ('site', 'menu', 'footer', 'topbar', 'home', 'texts', 'pages')),
    value       jsonb NOT NULL CHECK (jsonb_typeof(value) = 'object' AND length(value::text) <= 262144),
    updated_at  timestamptz NOT NULL,
    actor_email text NOT NULL
);

-- +goose Down
DROP TABLE site_settings;
