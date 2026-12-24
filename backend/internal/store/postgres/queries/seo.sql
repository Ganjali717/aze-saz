-- SEO overrides and redirects (M3 extended).

-- name: GetSEO :one
SELECT title, description, og_image, noindex FROM item_seo WHERE kind = @kind AND id = @id;

-- name: PutSEO :exec
INSERT INTO item_seo (kind, id, title, description, og_image, noindex)
VALUES (@kind, @id, @title, @description, @og_image, @noindex)
ON CONFLICT (kind, id) DO UPDATE SET title = excluded.title, description = excluded.description,
    og_image = excluded.og_image, noindex = excluded.noindex;

-- name: DeleteSEO :exec
DELETE FROM item_seo WHERE kind = @kind AND id = @id;

-- name: ListSEO :many
SELECT s.kind, s.id, i.slug::text AS slug, s.title, s.description, s.og_image, s.noindex
FROM item_seo s JOIN items i ON i.kind = s.kind AND i.id = s.id;

-- name: ListRedirects :many
SELECT id, from_path, to_path, note, actor_email, created_at FROM redirects ORDER BY from_path;

-- name: RedirectPage :many
SELECT id, from_path, to_path, note, actor_email, created_at FROM redirects ORDER BY from_path LIMIT @lim OFFSET @off;

-- name: CountRedirects :one
SELECT count(*)::int FROM redirects;

-- name: AddRedirect :one
INSERT INTO redirects (from_path, to_path, note, actor_email, created_at)
VALUES (@from_path, @to_path, @note, @actor_email, @created_at)
ON CONFLICT (from_path) DO UPDATE SET to_path = excluded.to_path, note = excluded.note,
    actor_email = excluded.actor_email, created_at = excluded.created_at
RETURNING id;

-- name: DeleteRedirect :execrows
DELETE FROM redirects WHERE id = @id;
