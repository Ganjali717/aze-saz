-- Editors, sessions, throttle, audit and submissions (M3).

-- name: CreateUser :one
INSERT INTO users (email, password_hash, totp_secret, role)
VALUES (@email, @password_hash, @totp_secret, @role)
RETURNING id;

-- name: UserByEmail :one
SELECT id, email, password_hash, totp_secret, totp_last_step, role, active,
       failed_logins, first_failure, locked_until, created_at, last_login_at, is_demo
FROM users WHERE email = @email;

-- name: UserByID :one
SELECT id, email, password_hash, totp_secret, totp_last_step, role, active,
       failed_logins, first_failure, locked_until, created_at, last_login_at, is_demo
FROM users WHERE id = @id;

-- name: ListUsers :many
SELECT id, email, role, active, locked_until, created_at, last_login_at, is_demo, (totp_secret IS NULL)::boolean AS totp_pending,
       COALESCE((SELECT a.action = 'letter_unverified' FROM audit_log a
                 WHERE a.entity_kind = 'user' AND a.entity_id = users.id::text AND a.action IN ('letter_sent', 'letter_unverified')
                 ORDER BY a.id DESC LIMIT 1), false)::boolean AS mail_unverified
FROM users ORDER BY email;

-- name: UpsertDemoUser :one
-- Local test users: created once, password and TOTP follow .env. A real
-- account with the same e-mail is never touched (is_demo stays false).
INSERT INTO users (email, password_hash, totp_secret, role, is_demo)
VALUES (@email, @password_hash, @totp_secret, @role, true)
ON CONFLICT (email) DO UPDATE
SET password_hash = EXCLUDED.password_hash, totp_secret = EXCLUDED.totp_secret,
    role = EXCLUDED.role, active = true, failed_logins = 0, locked_until = NULL
WHERE users.is_demo
RETURNING id, (xmax = 0) AS created;

-- name: CountUsers :one
SELECT count(*) FROM users;

-- name: UpdateUserRole :execrows
UPDATE users SET role = @role, active = @active WHERE id = @id;

-- name: SetUserPassword :execrows
UPDATE users SET password_hash = @password_hash, failed_logins = 0, first_failure = NULL, locked_until = NULL
WHERE email = @email;

-- name: SetUserTOTP :one
-- NULL: to be set up at the next sign-in. The count of failures goes too:
-- a person locked out by codes of the old secret must get in with the new.
UPDATE users SET totp_secret = @totp_secret, totp_last_step = 0,
       failed_logins = 0, first_failure = NULL, locked_until = NULL
WHERE email = @email RETURNING id;

-- name: RecordLoginFailure :exec
UPDATE users SET failed_logins = @failed_logins, first_failure = @first_failure, locked_until = @locked_until
WHERE id = @id;

-- name: RecordLoginSuccess :execrows
-- A step is spent once, also by two requests at the same moment; 0 leaves it.
UPDATE users SET failed_logins = 0, first_failure = NULL, locked_until = NULL,
       totp_last_step = GREATEST(totp_last_step, @totp_last_step), last_login_at = @at
WHERE id = @id AND (@totp_last_step::bigint = 0 OR totp_last_step < @totp_last_step);

-- name: CreateSession :exec
INSERT INTO sessions (token_hash, user_id, csrf_token, created_at, last_seen_at, expires_at)
VALUES (@token_hash, @user_id, @csrf_token, @created_at, @last_seen_at, @expires_at);

-- name: SessionByToken :one
SELECT s.token_hash, s.user_id, s.csrf_token, s.created_at, s.last_seen_at, s.expires_at,
       u.email, u.role, (u.active AND u.totp_secret IS NOT NULL)::boolean AS active
FROM sessions s JOIN users u ON u.id = s.user_id
WHERE s.token_hash = @token_hash;

-- name: TouchSession :exec
UPDATE sessions SET last_seen_at = @last_seen_at WHERE token_hash = @token_hash;

-- name: DeleteSession :exec
DELETE FROM sessions WHERE token_hash = @token_hash;

-- name: DeleteUserSessions :exec
DELETE FROM sessions WHERE user_id = @user_id;

-- name: DeleteExpiredSessions :execrows
DELETE FROM sessions WHERE expires_at < @now OR last_seen_at < @idle_before;

-- name: ThrottleByIP :one
SELECT ip_key, failures, first_failure, locked_until FROM login_throttle WHERE ip_key = @ip_key;

-- name: UpsertThrottle :exec
INSERT INTO login_throttle (ip_key, failures, first_failure, locked_until)
VALUES (@ip_key, @failures, @first_failure, @locked_until)
ON CONFLICT (ip_key) DO UPDATE SET
    failures = EXCLUDED.failures, first_failure = EXCLUDED.first_failure, locked_until = EXCLUDED.locked_until;

-- name: ClearThrottle :exec
DELETE FROM login_throttle WHERE ip_key = @ip_key;

-- name: InsertAudit :exec
INSERT INTO audit_log (actor_id, actor_email, action, entity_kind, entity_id, ip_key, diff)
VALUES (@actor_id, @actor_email, @action, @entity_kind, @entity_id, @ip_key, @diff);

-- name: ListAudit :many
SELECT id, at, actor_email, action, entity_kind, entity_id, diff
FROM audit_log
WHERE (@entity_kind::text = '' OR (entity_kind = @entity_kind AND entity_id = @entity_id::text))
  AND (@actor::text = '' OR actor_email = @actor)
  AND (@group_name::text = '' OR action LIKE ANY(@patterns::text[]))
  AND (sqlc.narg(since)::timestamptz IS NULL OR at >= sqlc.narg(since))
ORDER BY id DESC
LIMIT @lim OFFSET @off;

-- name: CountAudit :one
-- Keep the filter equal to ListAudit.
SELECT count(*)::int FROM audit_log
WHERE (@entity_kind::text = '' OR (entity_kind = @entity_kind AND entity_id = @entity_id::text))
  AND (@actor::text = '' OR actor_email = @actor)
  AND (@group_name::text = '' OR action LIKE ANY(@patterns::text[]))
  AND (sqlc.narg(since)::timestamptz IS NULL OR at >= sqlc.narg(since));

-- name: InsertSubmission :one
INSERT INTO submissions (form, name, email, subject, material_type, message, consent)
VALUES (@form, @name, @email, @subject, @material_type, @message, @consent)
RETURNING id;

-- name: ListSubmissions :many
SELECT id, form, name, email, subject, material_type, message, status, created_at, updated_at, draft_kind, draft_id
FROM submissions
WHERE (@form::text = '' OR form = @form) AND (@status::text = '' OR status = @status)
ORDER BY created_at DESC, id
LIMIT @lim OFFSET @off;

-- name: CountSubmissions :one
SELECT count(*)::int FROM submissions
WHERE (@form::text = '' OR form = @form) AND (@status::text = '' OR status = @status);

-- name: SetSubmissionStatus :execrows
UPDATE submissions SET status = @status, updated_at = now() WHERE id = @id;

-- name: SubmissionByID :one
SELECT id, form, name, email, subject, material_type, message, status, created_at, updated_at, draft_kind, draft_id
FROM submissions WHERE id = @id;

-- name: SetSubmissionDraft :execrows
UPDATE submissions SET draft_kind = @kind, draft_id = @draft_id, status = 'qebul', updated_at = now() WHERE id = @id;

-- name: AddSubmissionFile :exec
INSERT INTO submission_files (submission_id, media_id, name) VALUES (@submission_id, @media_id, @name);

-- name: SubmissionFiles :many
SELECT f.submission_id, f.media_id, f.name, m.media_kind, COALESCE(j.status, '')::text AS status, COALESCE(j.scan, '')::text AS scan
FROM submission_files f
JOIN media_assets m ON m.id = f.media_id
LEFT JOIN media_jobs j ON j.media_id = f.media_id
WHERE f.submission_id = ANY(@ids::uuid[])
ORDER BY f.name;

-- name: DeleteOldSubmissions :execrows
DELETE FROM submissions WHERE created_at < @before;

-- name: DeleteRelation :execrows
DELETE FROM relations WHERE id = @id;

-- name: CMSItems :many
-- The CMS list, every workflow state, newest change first or by title. Every
-- pattern (one per word of the folded query) must match the names, the main
-- text or the slug. Keep the filter equal to CMSItemCounts.
SELECT i.kind, i.id, i.slug, i.workflow, i.source_status, i.rights, i.is_sample, i.updated_at, i.stage_at, i.sort_key,
       w.assignee_id, u.email AS assignee_email, coalesce(w.tags, '{}')::text[] AS tags
FROM items i
LEFT JOIN item_work w ON w.kind = i.kind AND w.id = i.id
LEFT JOIN users u ON u.id = w.assignee_id
WHERE (@workflow::text = '' OR i.workflow = @workflow)
  AND (@assignee::text = '' OR (@assignee = 'none' AND w.assignee_id IS NULL) OR w.assignee_id::text = @assignee)
  AND (@source::text = '' OR (@source = 'none' AND i.source_ids = '{}') OR (@source = 'any' AND i.source_ids <> '{}') OR i.source_status = @source)
  AND (@tag::text = '' OR @tag = ANY (w.tags))
  AND (i.no_text OR NOT @no_text::boolean)
  AND (sqlc.narg(stage_before)::timestamptz IS NULL OR i.stage_at < sqlc.narg(stage_before))
  AND (cardinality(@patterns::text[]) = 0 OR i.slug::text LIKE ALL (@patterns::text[]) OR i.search_norm || ' ' || az_fold(coalesce(
      CASE i.kind
        WHEN 'ashiq' THEN (SELECT x.bio FROM ashiqs x WHERE x.id = i.id)
        WHEN 'hava' THEN (SELECT concat_ws(' ', x.origin, x.description) FROM havas x WHERE x.id = i.id)
        WHEN 'poem' THEN (SELECT concat_ws(' ', x.body->>'original', x.body->>'transcription', x.body->>'normalized', x.body->>'published') FROM poems x WHERE x.id = i.id)
        WHEN 'publication' THEN (SELECT x.abstract FROM publications x WHERE x.id = i.id)
        WHEN 'media' THEN (SELECT concat_ws(' ', x.author, x.transcript) FROM media_assets x WHERE x.id = i.id)
        WHEN 'news' THEN (SELECT x.body FROM news x WHERE x.id = i.id)
        WHEN 'page' THEN (SELECT x.body FROM pages x WHERE x.id = i.id)
        WHEN 'source' THEN (SELECT x.citation FROM sources x WHERE x.id = i.id)
      END, '')) LIKE ALL (@patterns::text[]))
  AND (@kind::text = '' OR i.kind = @kind)
  AND i.kind = ANY (@kinds::text[])
  AND (@after_id::text = ''
       OR (@by_title::boolean AND (i.sort_key, i.kind, i.id) > (@after_key::text, @after_kind::text, @after_id))
       OR (NOT @by_title AND (i.updated_at < @after_at::timestamptz
           OR (i.updated_at = @after_at AND (i.sort_key, i.kind, i.id) > (@after_key, @after_kind, @after_id)))))
ORDER BY CASE WHEN @by_title THEN NULL ELSE i.updated_at END DESC, i.sort_key, i.kind, i.id
LIMIT @lim OFFSET @off;

-- name: PublishedSince :one
SELECT count(*)::int FROM items WHERE workflow = 'published' AND stage_at >= @since;

-- name: CMSItemCounts :many
-- How many items of each kind match the same filter (the tabs of the list).
SELECT i.kind, count(*)::int AS n
FROM items i
LEFT JOIN item_work w ON w.kind = i.kind AND w.id = i.id
WHERE (@workflow::text = '' OR i.workflow = @workflow)
  AND (@assignee::text = '' OR (@assignee = 'none' AND w.assignee_id IS NULL) OR w.assignee_id::text = @assignee)
  AND (@source::text = '' OR (@source = 'none' AND i.source_ids = '{}') OR (@source = 'any' AND i.source_ids <> '{}') OR i.source_status = @source)
  AND (@tag::text = '' OR @tag = ANY (w.tags))
  AND (i.no_text OR NOT @no_text::boolean)
  AND (sqlc.narg(stage_before)::timestamptz IS NULL OR i.stage_at < sqlc.narg(stage_before))
  AND (cardinality(@patterns::text[]) = 0 OR i.slug::text LIKE ALL (@patterns::text[]) OR i.search_norm || ' ' || az_fold(coalesce(
      CASE i.kind
        WHEN 'ashiq' THEN (SELECT x.bio FROM ashiqs x WHERE x.id = i.id)
        WHEN 'hava' THEN (SELECT concat_ws(' ', x.origin, x.description) FROM havas x WHERE x.id = i.id)
        WHEN 'poem' THEN (SELECT concat_ws(' ', x.body->>'original', x.body->>'transcription', x.body->>'normalized', x.body->>'published') FROM poems x WHERE x.id = i.id)
        WHEN 'publication' THEN (SELECT x.abstract FROM publications x WHERE x.id = i.id)
        WHEN 'media' THEN (SELECT concat_ws(' ', x.author, x.transcript) FROM media_assets x WHERE x.id = i.id)
        WHEN 'news' THEN (SELECT x.body FROM news x WHERE x.id = i.id)
        WHEN 'page' THEN (SELECT x.body FROM pages x WHERE x.id = i.id)
        WHEN 'source' THEN (SELECT x.citation FROM sources x WHERE x.id = i.id)
      END, '')) LIKE ALL (@patterns::text[]))
  AND i.kind = ANY (@kinds::text[])
GROUP BY i.kind;

-- name: PoemAuthors :many
SELECT r.to_id AS poem_id, a.name
FROM relations r JOIN ashiqs a ON r.from_kind = 'ashiq' AND a.id = r.from_id
WHERE r.type = 'author_of' AND r.to_kind = 'poem' AND r.to_id = ANY (@ids::text[])
ORDER BY r.position;

-- name: MediaWithFile :many
SELECT DISTINCT media_id FROM media_files WHERE media_id = ANY (@ids::text[]);

-- name: FailedMediaJobs :many
SELECT media_id, coalesce(error, '')::text AS error FROM media_jobs WHERE status = 'failed' AND media_id = ANY (@ids::text[]);

-- name: ItemWork :one
SELECT w.assignee_id, u.email AS assignee_email, w.tags
FROM item_work w LEFT JOIN users u ON u.id = w.assignee_id
WHERE w.kind = @kind AND w.id = @id;

-- name: PutItemWork :exec
INSERT INTO item_work (kind, id, assignee_id, tags) VALUES (@kind, @id, @assignee_id, @tags)
ON CONFLICT (kind, id) DO UPDATE SET assignee_id = EXCLUDED.assignee_id, tags = EXCLUDED.tags;

-- name: ItemTags :many
SELECT DISTINCT unnest(tags)::text AS tag FROM item_work ORDER BY 1 LIMIT 500;

-- name: CMSSearch :many
-- Candidates of the command palette. The title comes first in search_norm
-- (store/derive), so a match at its start, with or without the word «aşıq»,
-- goes before a match in the rest; short texts go first. cms.RankHits puts
-- them in the final order by title.
SELECT kind, id, slug, workflow, source_status, rights, is_sample, updated_at
FROM items
WHERE kind = ANY (@kinds::text[])
  AND (search_norm LIKE ALL (@patterns::text[]) OR slug::text LIKE ALL (@patterns::text[]))
ORDER BY NOT (starts_with(search_norm, @q::text) OR starts_with(search_norm, 'asiq ' || @q::text)),
    length(search_norm), sort_key, id
LIMIT @lim;

-- name: SetWorkflow :execrows
UPDATE items SET workflow = @workflow, updated_at = @updated_at, rev = rev + 1 WHERE kind = @kind AND id = @id;

-- name: Views :many
SELECT id, name, query FROM cms_views WHERE user_id = @user_id ORDER BY created_at, name;

-- name: AddView :one
INSERT INTO cms_views (user_id, name, query) VALUES (@user_id, @name, @query) RETURNING id;

-- name: DeleteView :execrows
DELETE FROM cms_views WHERE id = @id AND user_id = @user_id;
