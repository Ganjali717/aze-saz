-- name: LibraryItems :many
SELECT m.id, m.title, m.media_kind AS kind, m.duration_sec, (m.youtube IS NOT NULL)::bool AS youtube, i.workflow, i.rights, i.updated_at, f.folder_id,
       coalesce(j.status, '')::text AS status, coalesce(j.error, '')::text AS error, coalesce(j.scan, '')::text AS scan
FROM media_assets m
JOIN items i ON i.kind = 'media' AND i.id = m.id
LEFT JOIN media_in_folder f ON f.media_id = m.id
LEFT JOIN media_jobs j ON j.media_id = m.id
WHERE (@kind::text = '' OR m.media_kind = @kind)
  AND (sqlc.narg(folder)::uuid IS NULL OR f.folder_id = sqlc.narg(folder))
  AND (cardinality(@patterns::text[]) = 0 OR i.search_norm LIKE ALL (@patterns::text[]))
ORDER BY i.updated_at DESC, m.id
LIMIT @lim OFFSET @off;

-- name: CountLibrary :one
-- Keep the filter equal to LibraryItems.
SELECT count(*)::int
FROM media_assets m
JOIN items i ON i.kind = 'media' AND i.id = m.id
LEFT JOIN media_in_folder f ON f.media_id = m.id
WHERE (@kind::text = '' OR m.media_kind = @kind)
  AND (sqlc.narg(folder)::uuid IS NULL OR f.folder_id = sqlc.narg(folder))
  AND (cardinality(@patterns::text[]) = 0 OR i.search_norm LIKE ALL (@patterns::text[]));

-- name: LibraryKinds :many
SELECT media_kind::text AS kind, count(*)::int AS n FROM media_assets GROUP BY media_kind;

-- name: Folders :many
SELECT f.id, f.name, count(m.media_id)::int AS n
FROM media_folders f LEFT JOIN media_in_folder m ON m.folder_id = f.id
GROUP BY f.id ORDER BY az_fold(f.name), f.id;

-- name: AddFolder :one
INSERT INTO media_folders (name) VALUES (@name) RETURNING id;

-- name: RenameFolder :execrows
UPDATE media_folders SET name = @name WHERE id = @id;

-- name: DeleteFolder :execrows
DELETE FROM media_folders WHERE id = @id;

-- name: PutInFolder :exec
INSERT INTO media_in_folder (media_id, folder_id) SELECT id, @folder_id FROM media_assets WHERE id = ANY (@ids::text[])
ON CONFLICT (media_id) DO UPDATE SET folder_id = EXCLUDED.folder_id;

-- name: TakeFromFolder :exec
DELETE FROM media_in_folder WHERE media_id = ANY (@ids::text[]);

-- name: MediaUsage :many
-- Where a media item is shown: as the main picture, inside a text, or tied
-- by a relation.
SELECT kind, id, 'image'::text AS how FROM items WHERE image->>'mediaId' = @id::text
UNION
SELECT kind, id, 'text' FROM items WHERE rich::text LIKE '%"id": "' || replace(replace(@id::text, '\', '\\'), '_', '\_') || '"%'
UNION
SELECT from_kind, from_id, 'relation' FROM relations WHERE to_kind = 'media' AND to_id = @id
UNION
SELECT to_kind, to_id, 'relation' FROM relations WHERE from_kind = 'media' AND from_id = @id
ORDER BY 1, 2, 3
LIMIT 200;
