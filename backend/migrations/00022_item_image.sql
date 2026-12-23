-- +goose Up
-- The main picture of an item: a picture of the media library with its
-- place on this item (alt text, caption, crop and focal point, in percent).
-- The file itself is never changed.
ALTER TABLE items ADD COLUMN image jsonb;

-- +goose Down
ALTER TABLE items DROP COLUMN image;
