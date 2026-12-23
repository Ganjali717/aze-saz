-- Names, pictures, links and sessions of the editors (C7).

-- name: Profiles :many
SELECT user_id, name, (avatar IS NOT NULL)::boolean AS has_avatar, updated_at FROM user_profiles;

-- name: SetProfileName :exec
INSERT INTO user_profiles (user_id, name, updated_at) VALUES (@user_id, @name, @at)
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name, updated_at = EXCLUDED.updated_at;

-- name: SetAvatar :exec
INSERT INTO user_profiles (user_id, avatar, updated_at) VALUES (@user_id, @avatar, @at)
ON CONFLICT (user_id) DO UPDATE SET avatar = EXCLUDED.avatar, updated_at = EXCLUDED.updated_at;

-- name: Avatar :one
SELECT avatar FROM user_profiles WHERE user_id = @user_id AND avatar IS NOT NULL;

-- name: UserSessions :many
SELECT id, token_hash, agent, created_at, last_seen_at FROM sessions WHERE user_id = @user_id ORDER BY last_seen_at DESC;

-- name: NameSession :exec
UPDATE sessions SET agent = @agent WHERE token_hash = @token_hash;

-- name: DeleteUserSession :execrows
DELETE FROM sessions WHERE id = @id AND user_id = @user_id;

-- name: DeleteOtherSessions :exec
DELETE FROM sessions WHERE user_id = @user_id AND token_hash <> @keep;

-- name: DropTeamLinks :exec
-- A new link makes the old ones of the same kind useless.
DELETE FROM team_links WHERE email = @email AND kind = @kind AND used_at IS NULL;

-- name: AddTeamLink :one
INSERT INTO team_links (token_hash, kind, email, name, role, user_id, created_at, expires_at)
VALUES (@token_hash, @kind, @email, @name, @role, sqlc.narg(user_id), @created_at, @expires_at)
RETURNING id;

-- name: TeamLink :one
SELECT * FROM team_links WHERE token_hash = @token_hash;

-- name: OpenInvites :many
SELECT id, email, name, role, created_at, expires_at FROM team_links
WHERE kind = 'invite' AND used_at IS NULL ORDER BY created_at DESC;

-- name: DeleteInvite :execrows
DELETE FROM team_links WHERE id = @id AND kind = 'invite' AND used_at IS NULL;

-- name: SetLinkSecret :exec
UPDATE team_links SET totp_secret = @totp_secret WHERE id = @id AND totp_secret IS NULL;

-- name: LinkFailed :exec
UPDATE team_links SET failures = failures + 1 WHERE id = @id;

-- name: UseLink :execrows
UPDATE team_links SET used_at = @at, totp_secret = NULL WHERE id = @id AND used_at IS NULL;
