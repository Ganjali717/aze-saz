-- +goose Up
-- A PDF is a document, not a picture (mockups A02, A19: «Sənədlər (PDF)»).
ALTER TABLE media_assets DROP CONSTRAINT media_assets_media_kind_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_media_kind_check CHECK (media_kind IN ('audio', 'video', 'image', 'document'));

-- +goose Down
UPDATE media_assets SET media_kind = 'image' WHERE media_kind = 'document';
ALTER TABLE media_assets DROP CONSTRAINT media_assets_media_kind_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_media_kind_check CHECK (media_kind IN ('audio', 'video', 'image'));
