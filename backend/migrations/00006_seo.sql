-- +goose Up
-- SEO overrides per item and the 301 redirect manager (M3 extended).

CREATE TABLE item_seo (
    kind        text COLLATE "C" NOT NULL,
    id          text COLLATE "C" NOT NULL,
    title       text CHECK (length(title) <= 120),
    description text CHECK (length(description) <= 300),
    og_image    text CHECK (length(og_image) <= 500),
    noindex     boolean NOT NULL DEFAULT false,
    PRIMARY KEY (kind, id),
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE redirects (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    from_path   text COLLATE "C" NOT NULL UNIQUE CHECK (from_path ~ '^/[^?#]*$' AND length(from_path) <= 300),
    to_path     text COLLATE "C" NOT NULL CHECK (to_path ~ '^/[^#]*$' AND length(to_path) <= 300),
    note        text CHECK (length(note) <= 300),
    actor_email text NOT NULL,
    created_at  timestamptz NOT NULL
);

-- +goose Down
DROP TABLE redirects;
DROP TABLE item_seo;
