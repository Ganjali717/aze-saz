-- Generic queries over the items index. Filters are "field=value" keys that
-- must all exist in item_fields (field names never contain "=", and the
-- primary key rules out duplicates, so a count equal to the number of keys
-- means every filter matched). Without filters item_fields is not read. Patterns are LIKE patterns over search_norm
-- that must all match. @bare lets items without a text in (poems; the office).
-- Ordering is (sort_key, id) in byte order (COLLATE "C").

-- name: ListItemIDs :many
SELECT i.id, i.sort_key
FROM items i
WHERE i.kind = @kind
  AND i.workflow = ANY(@workflows::text[])
  AND (NOT i.no_text OR @bare::boolean)
  AND i.search_norm LIKE ALL (@patterns::text[])
  AND (cardinality(@filter_keys::text[]) = 0 OR cardinality(@filter_keys::text[]) = (
      SELECT count(*) FROM item_fields x
      WHERE x.kind = i.kind AND x.item_id = i.id AND x.field || '=' || x.value = ANY(@filter_keys::text[])))
  AND (sqlc.arg(has_after)::boolean IS FALSE
       OR (i.sort_key, i.id) > (sqlc.arg(after_key)::text COLLATE "C", sqlc.arg(after_id)::text COLLATE "C"))
ORDER BY i.sort_key, i.id
LIMIT sqlc.narg(max_rows)::integer;

-- name: CountItems :one
SELECT count(*)::integer
FROM items i
WHERE i.kind = @kind
  AND i.workflow = ANY(@workflows::text[])
  AND (NOT i.no_text OR @bare::boolean)
  AND i.search_norm LIKE ALL (@patterns::text[])
  AND (cardinality(@filter_keys::text[]) = 0 OR cardinality(@filter_keys::text[]) = (
      SELECT count(*) FROM item_fields x
      WHERE x.kind = i.kind AND x.item_id = i.id AND x.field || '=' || x.value = ANY(@filter_keys::text[])));

-- name: CountByKind :many
SELECT kind, count(*)::integer AS n
FROM items
WHERE kind = ANY(@kinds::text[]) AND workflow = ANY(@workflows::text[]) AND (NOT no_text OR @bare::boolean)
GROUP BY kind;

-- name: FacetCounts :many
-- Value counts of one field among matching items; the caller passes every
-- filter except the facet's own, so the client can switch values.
SELECT v.value::text AS value, count(*)::integer AS n
FROM items i
JOIN item_fields v ON v.kind = i.kind AND v.item_id = i.id AND v.field = @facet
WHERE i.kind = @kind
  AND i.workflow = ANY(@workflows::text[])
  AND (NOT i.no_text OR @bare::boolean)
  AND i.search_norm LIKE ALL (@patterns::text[])
  AND (cardinality(@filter_keys::text[]) = 0 OR cardinality(@filter_keys::text[]) = (
      SELECT count(*) FROM item_fields x
      WHERE x.kind = i.kind AND x.item_id = i.id AND x.field || '=' || x.value = ANY(@filter_keys::text[])))
GROUP BY v.value
ORDER BY n DESC, v.value;

-- name: ItemIDBySlug :one
SELECT id FROM items
WHERE kind = @kind AND slug = @slug AND workflow = ANY(@workflows::text[]) AND (NOT no_text OR @bare::boolean);

-- name: VisibleItemIDs :many
-- Keeps the order of the input ids.
SELECT i.id
FROM unnest(@ids::text[]) WITH ORDINALITY AS u (id, ord)
JOIN items i ON i.kind = @kind AND i.id = u.id COLLATE "C"
WHERE i.workflow = ANY(@workflows::text[]) AND (NOT i.no_text OR @bare::boolean)
ORDER BY u.ord;

-- name: Neighbours :one
-- Previous and next visible item in list order, wrapping around.
SELECT total::integer AS total,
       coalesce(prev_id, last_id)::text AS prev_id,
       coalesce(next_id, first_id)::text AS next_id
FROM (
    SELECT slug,
           lag(id) OVER w AS prev_id,
           lead(id) OVER w AS next_id,
           first_value(id) OVER whole AS first_id,
           last_value(id) OVER whole AS last_id,
           count(*) OVER whole AS total
    FROM items
    WHERE kind = @kind AND workflow = ANY(@workflows::text[]) AND (NOT no_text OR @bare::boolean)
    WINDOW w AS (ORDER BY sort_key, id),
           whole AS (ORDER BY sort_key, id ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
) AS v
WHERE slug = @slug;

-- name: ItemIndex :many
-- The stored index of one kind, for the derive() parity check.
SELECT id, slug::text AS slug, sort_key, search_norm FROM items WHERE kind = @kind ORDER BY id;

-- name: ItemFieldRows :many
SELECT item_id, field, value FROM item_fields WHERE kind = @kind ORDER BY item_id, field, value;

-- name: CountItemFields :one
SELECT count(*)::integer FROM item_fields WHERE kind = @kind AND item_id = @item_id;

-- name: UpsertItem :exec
INSERT INTO items (kind, id, slug, workflow, source_status, rights, source_ids, editor_note, is_sample,
                   updated_at, sort_key, search_norm, unknown_fields, rich, image, no_text)
VALUES (@kind, @id, @slug, @workflow, @source_status, @rights, @source_ids, @editor_note, @is_sample,
        @updated_at, @sort_key, @search_norm, @unknown_fields, @rich, sqlc.narg(image), @no_text)
ON CONFLICT (kind, id) DO UPDATE SET
    slug = EXCLUDED.slug, workflow = EXCLUDED.workflow, source_status = EXCLUDED.source_status,
    rights = EXCLUDED.rights, source_ids = EXCLUDED.source_ids, editor_note = EXCLUDED.editor_note,
    is_sample = EXCLUDED.is_sample, updated_at = EXCLUDED.updated_at, sort_key = EXCLUDED.sort_key,
    search_norm = EXCLUDED.search_norm, unknown_fields = EXCLUDED.unknown_fields, rich = EXCLUDED.rich,
    image = EXCLUDED.image, no_text = EXCLUDED.no_text,
    rev = items.rev + 1;

-- name: LockItemRev :one
SELECT rev FROM items WHERE kind = @kind AND id = @id FOR UPDATE;

-- name: BumpItemRev :exec
UPDATE items SET rev = rev + 1 WHERE kind = @kind AND id = @id;

-- name: DeleteItemFields :exec
DELETE FROM item_fields WHERE kind = @kind AND item_id = @item_id;

-- name: InsertItemField :exec
INSERT INTO item_fields (kind, item_id, field, value)
VALUES (@kind, @item_id, @field, @value)
ON CONFLICT DO NOTHING;

-- name: DeleteItem :execrows
DELETE FROM items WHERE kind = @kind AND id = @id;

-- name: ItemSlugs :many
SELECT id, slug FROM items WHERE kind = @kind AND id = ANY(@ids::text[]);

-- name: ExistingRefs :many
SELECT i.kind, i.id
FROM items i
WHERE (i.kind || '/' || i.id) = ANY(@keys::text[]);

-- name: SlugOwners :many
SELECT id, slug::text AS slug FROM items WHERE kind = @kind AND slug = ANY(@slugs::citext[]);

-- name: ItemStates :many
-- For the research import: the stored workflow of each item and whether an
-- editor has touched it (CMS versions) or deleted it (trash).
SELECT k.kind::text AS kind, k.id::text AS id,
       i.workflow AS workflow,
       EXISTS (SELECT 1 FROM item_versions v WHERE v.kind = k.kind AND v.id = k.id) AS edited,
       EXISTS (SELECT 1 FROM trash t WHERE t.kind = k.kind AND t.id = k.id) AS trashed
FROM (SELECT a.kind, b.id
      FROM unnest(@kinds::text[]) WITH ORDINALITY AS a(kind, n)
      JOIN unnest(@ids::text[]) WITH ORDINALITY AS b(id, n) USING (n)) AS k
LEFT JOIN items i ON i.kind = k.kind AND i.id = k.id
WHERE i.id IS NOT NULL
   OR EXISTS (SELECT 1 FROM trash t WHERE t.kind = k.kind AND t.id = k.id);

-- name: SampleItems :many
-- Synthetic «Nümunə» items (seed), for `api sample purge`.
SELECT kind, id FROM items WHERE is_sample ORDER BY kind, id;

-- name: SampleMediaFiles :many
SELECT f.bucket, f.object_key FROM media_files f JOIN items i ON i.kind = 'media' AND i.id = f.media_id WHERE i.is_sample;

-- name: DeleteSampleItems :execrows
-- Typed rows, relations, files, jobs and SEO go with them (ON DELETE CASCADE).
DELETE FROM items WHERE is_sample;

-- name: DeleteSampleHistory :execrows
DELETE FROM item_versions v
USING (SELECT a.kind, b.id
       FROM unnest(@kinds::text[]) WITH ORDINALITY AS a(kind, n)
       JOIN unnest(@ids::text[]) WITH ORDINALITY AS b(id, n) USING (n)) AS k
WHERE v.kind = k.kind AND v.id = k.id;

-- name: DeleteSampleTrash :execrows
DELETE FROM trash WHERE (doc -> 'editorial' ->> 'isSample')::boolean IS TRUE;

-- name: ClearSampleFeatured :exec
UPDATE featured_slots SET
    ashiq_ids = ARRAY(SELECT x FROM unnest(ashiq_ids) AS x WHERE x <> ALL(@ids::text[])),
    hava_ids = ARRAY(SELECT x FROM unnest(hava_ids) AS x WHERE x <> ALL(@ids::text[])),
    hava_of_week_id = CASE WHEN hava_of_week_id = ANY(@ids::text[]) THEN NULL ELSE hava_of_week_id END;

-- name: CountSampleItems :one
SELECT count(*) FROM items WHERE is_sample;

-- name: SettledItems :many
-- For `api reference sync`: which of these items must not be added: stored
-- in any state, their address taken, in the trash or deleted from it.
SELECT k.id::text AS id
FROM (SELECT a.id, b.slug
      FROM unnest(@ids::text[]) WITH ORDINALITY AS a(id, n)
      JOIN unnest(@slugs::text[]) WITH ORDINALITY AS b(slug, n) USING (n)) AS k
WHERE EXISTS (SELECT 1 FROM items i WHERE i.kind = @kind AND (i.id = k.id OR lower(i.slug) = lower(k.slug)))
   OR EXISTS (SELECT 1 FROM trash t WHERE t.kind = @kind AND t.id = k.id)
   OR EXISTS (SELECT 1 FROM audit_log l WHERE l.entity_kind = @kind AND l.entity_id = k.id AND l.action = 'item_purged');
