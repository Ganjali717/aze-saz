-- Media files and processing jobs (M3.5).

-- name: DeleteMediaFiles :exec
DELETE FROM media_files WHERE media_id = @media_id;

-- name: InsertMediaFile :exec
INSERT INTO media_files (media_id, role, variant, bucket, object_key, mime, bytes, width, height, duration_sec, peaks)
VALUES (@media_id, @role, @variant, @bucket, @object_key, @mime, @bytes, @width, @height, @duration_sec, @peaks);

-- name: MediaFilesOf :many
SELECT media_id, role, variant, bucket, object_key, mime, bytes, width, height, duration_sec, peaks
FROM media_files WHERE media_id = ANY(@ids::text[])
ORDER BY media_id, role, variant;

-- name: UpsertMediaJob :exec
INSERT INTO media_jobs (media_id, status, error, quarantine, original_name, updated_at)
VALUES (@media_id, @status, @error, @quarantine, @original_name, now())
ON CONFLICT (media_id) DO UPDATE SET
    status = EXCLUDED.status, error = EXCLUDED.error,
    quarantine = COALESCE(EXCLUDED.quarantine, media_jobs.quarantine),
    original_name = COALESCE(EXCLUDED.original_name, media_jobs.original_name),
    updated_at = now();

-- name: SetMediaScan :exec
UPDATE media_jobs SET scan = @scan WHERE media_id = @media_id;

-- name: QueueFilelessJob :execrows
-- A job without an upload (YouTube cover). It clears the file name a former
-- upload left, and never replaces a job that still waits or runs.
INSERT INTO media_jobs (media_id, status, updated_at) VALUES (@media_id, 'queued', now())
ON CONFLICT (media_id) DO UPDATE SET
    status = 'queued', error = NULL, quarantine = NULL, original_name = NULL, updated_at = now()
WHERE media_jobs.status NOT IN ('queued', 'processing', 'scanning');

-- name: MediaJob :one
SELECT media_id, status, error, quarantine, original_name, updated_at, scan FROM media_jobs WHERE media_id = @media_id;

-- name: ClaimQueuedJob :one
-- Takes the oldest queued job, or a job waiting for the virus scan for 10
-- minutes (retry); SKIP LOCKED lets several workers run.
UPDATE media_jobs SET status = 'processing', updated_at = now()
WHERE media_id = (
    SELECT media_id FROM media_jobs
    WHERE status = 'queued' OR (status = 'scanning' AND updated_at < now() - interval '10 minutes')
    ORDER BY updated_at FOR UPDATE SKIP LOCKED LIMIT 1
)
RETURNING media_id, quarantine, original_name;

-- name: ResetStaleJobs :execrows
-- Jobs left "processing" by a stopped server go back to the queue.
UPDATE media_jobs SET status = 'queued', updated_at = now()
WHERE status = 'processing' AND updated_at < @before;

-- name: QueueRightsJobs :execrows
-- Items whose stored files do not fit their rights: a copy for visitors in a
-- bucket the rights do not allow, or an original without the web versions
-- they do allow. For one item, or for all with an empty id.
-- A failed job is tried again after the item was edited; a copy that must
-- go, every ten minutes until it is gone.
-- A PDF gets a picture of its first page; one that could not be drawn is
-- tried again only after the item was changed.
WITH item AS (
    SELECT i.id, i.updated_at, CASE i.rights WHEN 'open' THEN @public::text WHEN 'portal_only' THEN @protected::text ELSE '' END AS web
    FROM items i WHERE i.kind = 'media' AND (@id::text = '' OR i.id = @id)
), unfit AS (
    SELECT item.id, item.updated_at,
        EXISTS (SELECT 1 FROM media_files f WHERE f.media_id = item.id AND f.bucket IN (@public, @protected) AND f.bucket <> item.web) AS stale,
        item.web <> ''
            AND EXISTS (SELECT 1 FROM media_files f WHERE f.media_id = item.id AND f.role = 'original')
            AND NOT EXISTS (SELECT 1 FROM media_files f WHERE f.media_id = item.id AND f.bucket = item.web AND NOT (f.role = 'poster' AND f.variant <> '')) AS missing,
        EXISTS (SELECT 1 FROM media_files f WHERE f.media_id = item.id AND f.role = 'original' AND f.mime = 'application/pdf') AS pdf
    FROM item
)
INSERT INTO media_jobs (media_id, status, updated_at)
SELECT u.id, 'queued', now() FROM unfit u LEFT JOIN media_jobs j ON j.media_id = u.id
WHERE (u.stale OR u.missing)
  AND (j.media_id IS NULL OR (j.status = 'ready' AND (u.stale OR NOT u.pdf OR u.updated_at > j.updated_at))
       OR (j.status = 'failed' AND (u.updated_at > j.updated_at OR (u.stale AND j.updated_at < now() - interval '10 minutes'))))
ON CONFLICT (media_id) DO UPDATE SET status = 'queued', error = NULL, quarantine = NULL, updated_at = now()
WHERE media_jobs.status NOT IN ('queued', 'processing', 'scanning');

-- name: MediaKeysInUse :many
SELECT DISTINCT object_key FROM media_files WHERE bucket = @bucket AND object_key = ANY(@keys::text[]) AND media_id <> @except_id;

-- name: FollowPublicationRights :many
-- The PDF of a publication has the publication's rights, unless the archive
-- published it as a record of its own. For one publication, or for all with
-- an empty id. Returns what was changed.
WITH changed AS (
    SELECT m.id, m.rights AS was, p.rights AS now
    FROM publications x
    JOIN items p ON p.kind = 'publication' AND p.id = x.id
    JOIN items m ON m.kind = 'media' AND m.id = x.pdf_media_id
    WHERE (@publication::text = '' OR x.id = @publication) AND m.workflow <> 'published' AND m.rights <> p.rights
    FOR UPDATE OF m
)
UPDATE items i SET rights = c.now, rev = i.rev + 1, updated_at = now()
FROM changed c WHERE i.kind = 'media' AND i.id = c.id
RETURNING i.id, c.was::text AS was, c.now::text AS became;
