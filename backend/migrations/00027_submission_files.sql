-- +goose Up
-- Files of «Material təqdim et» (C8): each one is a draft in the media
-- library, scanned like any other upload and never public by itself.
CREATE TABLE submission_files (
    submission_id uuid NOT NULL REFERENCES submissions (id) ON DELETE CASCADE,
    media_id      text COLLATE "C" NOT NULL REFERENCES media_assets (id) ON DELETE CASCADE,
    name          text NOT NULL CHECK (length(name) <= 255),
    PRIMARY KEY (submission_id, media_id)
);
CREATE INDEX submission_files_media ON submission_files (media_id);
-- The draft an editor made of the entry.
ALTER TABLE submissions ADD COLUMN draft_kind text, ADD COLUMN draft_id text;
ALTER TABLE submissions DROP CONSTRAINT submissions_status_check;
ALTER TABLE submissions ADD CONSTRAINT submissions_status_check CHECK (status IN ('yeni', 'baxilir', 'cavab', 'qebul', 'redd'));

-- +goose Down
UPDATE submissions SET status = 'baxilir' WHERE status = 'cavab';
ALTER TABLE submissions DROP CONSTRAINT submissions_status_check;
ALTER TABLE submissions ADD CONSTRAINT submissions_status_check CHECK (status IN ('yeni', 'baxilir', 'qebul', 'redd'));
ALTER TABLE submissions DROP COLUMN draft_id, DROP COLUMN draft_kind;
DROP TABLE submission_files;
