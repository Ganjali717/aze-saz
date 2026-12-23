-- +goose Up
-- Uploads sent in parts straight to the object store (Cloudflare refuses
-- request bodies over 100 MB): one row per unfinished S3 multipart upload,
-- so an editor can go on after a reload. The row goes when the file is
-- registered or the upload is cancelled.
CREATE TABLE media_uploads (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    media_id    text COLLATE "C" REFERENCES media_assets (id) ON DELETE CASCADE, -- NULL: a draft is made at the end
    name        text NOT NULL,   -- as uploaded, metadata only
    size        bigint NOT NULL CHECK (size > 0),
    modified_at bigint NOT NULL, -- the file's own time (ms): recognises the same file
    object_key  text NOT NULL,
    upload_id   text NOT NULL,   -- of the S3 multipart upload, never sent to the browser
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_uploads_user ON media_uploads (user_id, created_at);

-- The virus scan of the original: 'clean', 'too_large' (over the scanner's
-- limit: only a super admin gets the original) or NULL (sent before this, or
-- re-encoded without a scan).
ALTER TABLE media_jobs ADD COLUMN scan text CHECK (scan IN ('clean', 'too_large'));

-- +goose Down
ALTER TABLE media_jobs DROP COLUMN scan;
DROP TABLE media_uploads;
