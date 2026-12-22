-- Fail-closed virus scan (EM/Infra I3): a file the scanner has not cleared
-- waits in the quarantine with status 'scanning' («Yoxlanılır») and is
-- retried; it is never stored, published or served before that.

-- +goose Up
ALTER TABLE media_jobs DROP CONSTRAINT media_jobs_status_check;
ALTER TABLE media_jobs ADD CONSTRAINT media_jobs_status_check
    CHECK (status IN ('queued', 'processing', 'scanning', 'ready', 'failed'));

-- +goose Down
UPDATE media_jobs SET status = 'queued' WHERE status = 'scanning';
ALTER TABLE media_jobs DROP CONSTRAINT media_jobs_status_check;
ALTER TABLE media_jobs ADD CONSTRAINT media_jobs_status_check
    CHECK (status IN ('queued', 'processing', 'ready', 'failed'));
