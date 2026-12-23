-- Bucket names come from configuration (S3_BUCKET_*, EM 22.12): staging
-- uses goyce-*-staging, so the fixed list of names goes. The column keeps
-- an S3 bucket-name format check.

-- +goose Up
ALTER TABLE media_files DROP CONSTRAINT IF EXISTS media_files_bucket_check;
ALTER TABLE media_files ADD CONSTRAINT media_files_bucket_check CHECK (bucket ~ '^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$');

-- +goose Down
ALTER TABLE media_files DROP CONSTRAINT IF EXISTS media_files_bucket_check;
ALTER TABLE media_files ADD CONSTRAINT media_files_bucket_check CHECK (bucket IN ('goyce-public', 'goyce-protected', 'goyce-masters'));
