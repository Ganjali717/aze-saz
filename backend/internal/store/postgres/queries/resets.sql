-- Links for a forgotten password.

-- name: CountResets :one
SELECT count(*) FROM password_resets WHERE user_id = @user_id AND created_at > @since;

-- name: CloseResets :exec
UPDATE password_resets SET closed_at = @at WHERE user_id = @user_id AND closed_at IS NULL;

-- name: AddReset :exec
INSERT INTO password_resets (token_hash, user_id, created_at, expires_at)
VALUES (@token_hash, @user_id, @created_at, @expires_at);

-- name: PasswordReset :one
SELECT * FROM password_resets WHERE token_hash = @token_hash;

-- name: ResetFailed :exec
UPDATE password_resets SET failures = failures + 1 WHERE token_hash = @token_hash;

-- name: TakeReset :one
UPDATE password_resets SET closed_at = @at WHERE token_hash = @token_hash AND closed_at IS NULL RETURNING user_id;

-- name: SetPasswordByID :execrows
UPDATE users SET password_hash = @password_hash, failed_logins = 0, first_failure = NULL, locked_until = NULL
WHERE id = @id AND active;

-- name: DeleteOldResets :exec
DELETE FROM password_resets WHERE expires_at < @before;
