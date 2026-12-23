-- +goose Up
-- The number of an item's state. Every write adds one; the editor sends the
-- number it started from, and a save over a newer state is refused instead
-- of silently overwriting a colleague's work.
ALTER TABLE items ADD COLUMN rev bigint NOT NULL DEFAULT 1;

-- +goose Down
ALTER TABLE items DROP COLUMN rev;
