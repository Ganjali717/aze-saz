-- YouTube as a media source (EM 22.12): the video ID, start second and the
-- oEmbed title/channel/availability (domain.YouTubeRef). Never the pasted
-- link. The index finds an item by its video (idempotent research import).

-- +goose Up
ALTER TABLE media_assets ADD COLUMN youtube jsonb
    CHECK (youtube IS NULL OR (jsonb_typeof(youtube) = 'object' AND youtube ? 'id'));
CREATE INDEX media_assets_youtube_id ON media_assets ((youtube ->> 'id')) WHERE youtube IS NOT NULL;

-- +goose Down
DROP INDEX media_assets_youtube_id;
ALTER TABLE media_assets DROP COLUMN youtube;
