-- +goose Up
-- Formatted versions of an item's long texts: {"bio": <ProseMirror document>}.
-- The plain text stays in its own column (search, SEO, CSV); the server
-- derives it from the document on every save.
ALTER TABLE items ADD COLUMN rich jsonb NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE items DROP COLUMN rich;
