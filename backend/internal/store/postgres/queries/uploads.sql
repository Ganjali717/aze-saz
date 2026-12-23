-- Uploads in parts (C5).

-- name: InsertUpload :one
INSERT INTO media_uploads (user_id, media_id, name, size, modified_at, object_key, upload_id, created_at)
VALUES (@user_id, @media_id, @name, @size, @modified_at, @object_key, @upload_id, @created_at)
RETURNING id;

-- name: GetUpload :one
SELECT * FROM media_uploads WHERE id = @id AND user_id = @user_id;

-- name: ListUploads :many
SELECT * FROM media_uploads WHERE user_id = @user_id ORDER BY created_at;

-- name: StaleUploads :many
SELECT * FROM media_uploads WHERE created_at < @before ORDER BY created_at LIMIT 50;

-- name: SetUploadMedia :exec
UPDATE media_uploads SET media_id = @media_id WHERE id = @id;

-- name: DeleteUpload :exec
DELETE FROM media_uploads WHERE id = @id;
