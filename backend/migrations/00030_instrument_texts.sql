-- +goose Up
-- An instrument has a page of its own (Ganjali 24.12): the line of its card,
-- the description and the history.
ALTER TABLE instruments ADD COLUMN summary text, ADD COLUMN description text, ADD COLUMN history text;

-- +goose Down
ALTER TABLE instruments DROP COLUMN summary, DROP COLUMN description, DROP COLUMN history;
