-- name: Comments :many
SELECT id, parent_id, author_id, author_email, field, quote, body, resolved_at, resolved_by, created_at
FROM item_comments WHERE kind = @kind AND item_id = @item_id
ORDER BY created_at, id;

-- name: AddComment :one
INSERT INTO item_comments (kind, item_id, parent_id, author_id, author_email, field, quote, body, mentions, created_at)
VALUES (@kind, @item_id, @parent_id, @author_id, @author_email, @field, @quote, @body, @mentions::uuid[], @created_at)
RETURNING id;

-- name: Comment :one
SELECT kind, item_id, parent_id, author_id FROM item_comments WHERE id = @id;

-- name: ResolveComment :exec
UPDATE item_comments SET resolved_at = @resolved_at, resolved_by = @resolved_by WHERE id = @id;

-- name: DeleteComment :exec
DELETE FROM item_comments WHERE id = @id;

-- name: Mentions :many
-- Open comments that name the editor, newest first.
SELECT c.id, c.kind, c.item_id, c.author_email, c.field, c.quote, c.body, c.created_at
FROM item_comments c
LEFT JOIN item_comments p ON p.id = c.parent_id
WHERE @user_id::uuid = ANY (c.mentions) AND c.resolved_at IS NULL AND p.resolved_at IS NULL
ORDER BY c.created_at DESC LIMIT 50;

-- name: Plan :one
SELECT p.publish_at, p.user_id, u.email FROM item_plans p JOIN users u ON u.id = p.user_id
WHERE p.kind = @kind AND p.id = @id;

-- name: PutPlan :exec
INSERT INTO item_plans (kind, id, publish_at, user_id) VALUES (@kind, @id, @publish_at, @user_id)
ON CONFLICT (kind, id) DO UPDATE SET publish_at = EXCLUDED.publish_at, user_id = EXCLUDED.user_id;

-- name: DropPlan :exec
DELETE FROM item_plans WHERE kind = @kind AND id = @id;

-- name: DuePlans :many
SELECT kind, id, publish_at, user_id FROM item_plans WHERE publish_at <= @now ORDER BY publish_at LIMIT 100;

-- name: OpenComments :many
-- Open threads per item, for the cards of the board.
SELECT kind, item_id, count(*)::int AS n FROM item_comments
WHERE parent_id IS NULL AND resolved_at IS NULL
  AND (kind, item_id) IN (SELECT unnest(@kinds::text[]), unnest(@ids::text[]))
GROUP BY kind, item_id;
