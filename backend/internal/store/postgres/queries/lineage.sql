-- name: LineageAshiqs :many
SELECT a.id, i.slug, a.display_name, a.glyph, a.period, coalesce(p.name, '')::text AS place, a.birth_year, a.death_year, i.workflow,
       coalesce(a.bio, '')::text AS bio, i.source_ids
FROM ashiqs a JOIN items i ON i.kind = 'ashiq' AND i.id = a.id
LEFT JOIN places p ON p.id = a.place_id
ORDER BY i.sort_key, a.id;

-- name: LineageDrafts :many
-- A draft over a link that is no longer there is a new one, or nothing.
SELECT d.id, CASE WHEN d.state = 'changed' AND r.id IS NULL THEN 'new' ELSE d.state END::text AS state,
       coalesce(r.id, '')::text AS relation_id, d.type, d.from_id, d.to_id, d.source_id, d.page, d.status, d.note, d.years, d.snippet, d.actor_email
FROM lineage_drafts d LEFT JOIN relations r ON r.id = d.relation_id
WHERE NOT (d.state = 'removed' AND r.id IS NULL)
ORDER BY d.updated_at, d.id;

-- name: ClearLineageDrafts :exec
-- Another draft for the same ends or the same live link makes room.
DELETE FROM lineage_drafts
WHERE id::text <> @id::text AND ((type = @type AND from_id = @from_id AND to_id = @to_id) OR relation_id = sqlc.narg(relation_id));

-- name: AddLineageDraft :one
INSERT INTO lineage_drafts (state, relation_id, type, from_id, to_id, source_id, page, status, note, years, snippet, actor_email, updated_at)
VALUES (@state, @relation_id, @type, @from_id, @to_id, @source_id, @page, @status, @note, @years, @snippet, @actor_email, @updated_at)
RETURNING id;

-- name: SetLineageDraft :execrows
UPDATE lineage_drafts SET state = @state, relation_id = @relation_id, type = @type, from_id = @from_id, to_id = @to_id, source_id = @source_id,
    page = @page, status = @status, note = @note, years = @years, snippet = @snippet, actor_email = @actor_email, updated_at = @updated_at
WHERE id = @id;

-- name: DropLineageDraft :execrows
DELETE FROM lineage_drafts WHERE id = @id;

-- name: LineagePins :many
SELECT ashiq_id, row FROM lineage_pins WHERE live = @live;

-- name: ClearLineagePins :exec
DELETE FROM lineage_pins WHERE live = @live;

-- name: AddLineagePin :exec
INSERT INTO lineage_pins (ashiq_id, live, row) VALUES (@ashiq_id, @live, @row);

-- name: AddLineageVersion :one
INSERT INTO lineage_versions (n, state, actor_email, published_at)
SELECT coalesce(max(n), 0) + 1, @state, @actor_email, @published_at FROM lineage_versions
RETURNING n;

-- name: LineageVersions :many
SELECT n, jsonb_array_length(state->'links')::int AS links, actor_email, published_at FROM lineage_versions ORDER BY n DESC LIMIT 50;

-- name: LineageVersion :one
SELECT state FROM lineage_versions WHERE n = @n;
