-- Research pictures are mirrored into the public bucket (api media research,
-- EM 23.12): the address may point at MEDIA_PUBLIC_BASE, not only at
-- upload.wikimedia.org. Still an absolute http(s) address.

-- +goose Up
ALTER TABLE images DROP CONSTRAINT IF EXISTS images_url_check;
ALTER TABLE images ADD CONSTRAINT images_url_check CHECK (url ~ '^https?://[^\s/]+/\S+$');

-- +goose Down
-- NOT VALID: rows already pointing at the bucket stay, new ones are checked.
ALTER TABLE images DROP CONSTRAINT IF EXISTS images_url_check;
ALTER TABLE images ADD CONSTRAINT images_url_check CHECK (url LIKE 'https://upload.wikimedia.org/%') NOT VALID;
