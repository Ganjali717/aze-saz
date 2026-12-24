-- CMS versions and trash (M3 extended).

-- name: AddVersion :one
INSERT INTO item_versions (kind, id, n, action, actor_email, saved_at, doc)
SELECT @kind, @id, coalesce(max(n), 0) + 1, @action, @actor_email, @saved_at, @doc
FROM item_versions WHERE kind = @kind AND id = @id
RETURNING n;

-- name: AmendVersion :execrows
-- An autosave continues the version of the autosave before it.
UPDATE item_versions v SET doc = @doc
WHERE v.kind = @kind AND v.id = @id AND v.action = @action AND v.actor_email = @actor_email AND v.saved_at > @since
  AND v.n = (SELECT max(m.n) FROM item_versions m WHERE m.kind = @kind AND m.id = @id);

-- name: ListVersions :many
SELECT n, action, actor_email, saved_at FROM item_versions
WHERE kind = @kind AND id = @id ORDER BY n DESC LIMIT 200;

-- name: GetVersion :one
SELECT n, action, actor_email, saved_at, doc FROM item_versions
WHERE kind = @kind AND id = @id AND n = @n;

-- name: DeleteVersions :exec
DELETE FROM item_versions WHERE kind = @kind AND id = @id;

-- name: PutTrash :exec
INSERT INTO trash (kind, id, title, actor_email, deleted_at, doc)
VALUES (@kind, @id, @title, @actor_email, @deleted_at, @doc)
ON CONFLICT (kind, id) DO UPDATE SET title = excluded.title, actor_email = excluded.actor_email,
    deleted_at = excluded.deleted_at, doc = excluded.doc;

-- name: ListTrash :many
SELECT kind, id, title, actor_email, deleted_at FROM trash ORDER BY deleted_at DESC, kind, id LIMIT @lim OFFSET @off;

-- name: CountTrash :one
SELECT count(*)::int FROM trash;

-- name: OldTrash :many
SELECT kind, id, title, actor_email, deleted_at FROM trash WHERE deleted_at <= @before ORDER BY deleted_at LIMIT 500;

-- name: GetTrash :one
SELECT kind, id, title, actor_email, deleted_at, doc FROM trash WHERE kind = @kind AND id = @id;

-- name: RemoveTrash :execrows
DELETE FROM trash WHERE kind = @kind AND id = @id;
