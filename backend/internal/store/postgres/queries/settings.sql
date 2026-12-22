-- Site settings and CMS dashboard counts (M3 extended).

-- name: GetSetting :one
SELECT value, updated_at, actor_email FROM site_settings WHERE key = @key;

-- name: PutSetting :exec
INSERT INTO site_settings (key, value, updated_at, actor_email)
VALUES (@key, @value, @updated_at, @actor_email)
ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at,
    actor_email = excluded.actor_email;

-- name: WorkflowCounts :many
SELECT kind, workflow, count(*)::int AS n FROM items GROUP BY kind, workflow;
