-- +goose Up
-- Texts of an item in English and Russian. The site shows a translation
-- only when an editor marked it ready; until then it stays a draft
-- («Tərcümə yoxlanılır»). source_hash is of the Azerbaijani texts it was
-- made from: a different one means the original has changed since.
CREATE TABLE item_translations (
    kind        text COLLATE "C" NOT NULL,
    id          text COLLATE "C" NOT NULL,
    lang        text NOT NULL CHECK (lang IN ('en', 'ru')),
    fields      jsonb NOT NULL DEFAULT '{}',
    rich        jsonb NOT NULL DEFAULT '{}',
    status      text NOT NULL CHECK (status IN ('checking', 'ready')),
    source_hash text NOT NULL,
    actor_email text NOT NULL,
    updated_at  timestamptz NOT NULL,
    PRIMARY KEY (kind, id, lang),
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE item_translations;
