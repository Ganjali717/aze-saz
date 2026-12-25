-- Two-factor set-up at the first sign-in, and recovery codes.

-- name: DropEnrolments :exec
DELETE FROM totp_enrolments WHERE user_id = @user_id;

-- name: AddEnrolment :exec
INSERT INTO totp_enrolments (token_hash, user_id, totp_secret, created_at, expires_at)
VALUES (@token_hash, @user_id, @totp_secret, @created_at, @expires_at);

-- name: Enrolment :one
SELECT * FROM totp_enrolments WHERE token_hash = @token_hash;

-- name: EnrolmentFailed :exec
UPDATE totp_enrolments SET failures = failures + 1 WHERE token_hash = @token_hash;

-- name: TakeEnrolment :one
DELETE FROM totp_enrolments WHERE token_hash = @token_hash RETURNING user_id, totp_secret;

-- name: DeleteExpiredEnrolments :exec
DELETE FROM totp_enrolments WHERE expires_at < @now;

-- name: ConfirmTOTP :execrows
-- Only an account without an authenticator gets one this way.
UPDATE users SET totp_secret = @totp_secret, totp_last_step = @step, last_login_at = @at,
       failed_logins = 0, first_failure = NULL, locked_until = NULL
WHERE id = @id AND totp_secret IS NULL AND active;

-- name: DropRecoveryCodes :exec
DELETE FROM recovery_codes WHERE user_id = @user_id;

-- name: AddRecoveryCodes :exec
INSERT INTO recovery_codes (user_id, code_hash) SELECT @user_id, unnest(@hashes::bytea[]);

-- name: UseRecoveryCode :execrows
UPDATE recovery_codes SET used_at = @at WHERE user_id = @user_id AND code_hash = @code_hash AND used_at IS NULL;

-- name: RecoveryCodesLeft :one
SELECT count(*) FROM recovery_codes WHERE user_id = @user_id AND used_at IS NULL;
