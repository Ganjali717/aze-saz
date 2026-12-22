-- +goose Up
-- CMS history (M3 extended, EM 2026-12-22): a full snapshot of an item after
-- every change, and a trash that keeps a deleted item with its relations
-- until a super admin removes it for good.

CREATE TABLE item_versions (
    kind        text COLLATE "C" NOT NULL,
    id          text COLLATE "C" NOT NULL,
    n           integer NOT NULL CHECK (n > 0),
    action      text NOT NULL,
    actor_email text NOT NULL,
    saved_at    timestamptz NOT NULL,
    doc         jsonb NOT NULL,
    PRIMARY KEY (kind, id, n)
);

CREATE TABLE trash (
    kind        text COLLATE "C" NOT NULL,
    id          text COLLATE "C" NOT NULL,
    title       text NOT NULL,
    actor_email text NOT NULL,
    deleted_at  timestamptz NOT NULL,
    doc         jsonb NOT NULL,
    PRIMARY KEY (kind, id)
);
CREATE INDEX trash_list ON trash (deleted_at DESC);

-- +goose Down
DROP TABLE trash;
DROP TABLE item_versions;
