-- name: SiteDocs :many
SELECT d.key, (d.draft IS NOT NULL)::bool AS has_draft, d.published, d.actor_email, d.updated_at, v.value AS live
FROM site_docs d LEFT JOIN site_versions v ON v.key = d.key AND v.n = d.published
ORDER BY d.key;

-- name: SiteDoc :one
SELECT d.key, d.draft, d.rev, d.published, d.actor_email, d.updated_at, v.value AS live
FROM site_docs d LEFT JOIN site_versions v ON v.key = d.key AND v.n = d.published
WHERE d.key = @key;

-- name: SiteVersions :many
SELECT n, note, actor_email, published_at FROM site_versions WHERE key = @key ORDER BY n DESC LIMIT 100;

-- name: SiteVersion :one
SELECT value FROM site_versions WHERE key = @key AND n = @n;

-- name: PutSiteDraft :one
-- No row: somebody saved after the state the editor started from.
INSERT INTO site_docs (key, draft, rev, actor_email, updated_at) VALUES (@key, @draft, 1, @actor_email, @updated_at)
ON CONFLICT (key) DO UPDATE SET draft = EXCLUDED.draft, rev = site_docs.rev + 1, actor_email = EXCLUDED.actor_email, updated_at = EXCLUDED.updated_at
WHERE site_docs.rev = @base::bigint
RETURNING rev;

-- name: LockSiteDoc :one
SELECT rev FROM site_docs WHERE key = @key FOR UPDATE;

-- name: AddSiteVersion :one
INSERT INTO site_versions (key, n, value, note, actor_email, published_at)
SELECT @key, coalesce(max(n), 0) + 1, @value, @note, @actor_email, @published_at FROM site_versions WHERE key = @key
RETURNING n;

-- name: PublishSiteDoc :exec
UPDATE site_docs SET draft = NULL, published = sqlc.narg(published), rev = rev + 1, actor_email = @actor_email, updated_at = @updated_at WHERE key = @key;

-- name: DropSiteDraft :exec
UPDATE site_docs SET draft = NULL, rev = rev + 1, actor_email = @actor_email, updated_at = @updated_at WHERE key = @key;

-- name: DeleteSiteDoc :execrows
DELETE FROM site_docs WHERE key = @key;
