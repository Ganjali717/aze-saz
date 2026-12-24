-- name: Relations :many
-- Empty from/to kind and an empty type list match anything; the ids are all
-- of one kind.
SELECT id, type, from_kind, from_id, to_kind, to_id, source_id, status, note, page, years
FROM relations
WHERE (@from_kind::text = '' OR (from_kind = @from_kind AND from_id = ANY(@from_ids::text[])))
  AND (@to_kind::text = '' OR (to_kind = @to_kind AND to_id = ANY(@to_ids::text[])))
  AND (cardinality(@types::text[]) = 0 OR type = ANY(@types::text[]))
ORDER BY position;

-- name: UpsertRelation :exec
INSERT INTO relations (id, type, from_kind, from_id, to_kind, to_id, source_id, status, note, page, years)
VALUES (@id, @type, @from_kind, @from_id, @to_kind, @to_id, @source_id, @status, @note, @page, @years)
ON CONFLICT (id) DO UPDATE SET
    type = EXCLUDED.type, from_kind = EXCLUDED.from_kind, from_id = EXCLUDED.from_id,
    to_kind = EXCLUDED.to_kind, to_id = EXCLUDED.to_id, source_id = EXCLUDED.source_id,
    status = EXCLUDED.status, note = EXCLUDED.note, page = EXCLUDED.page, years = EXCLUDED.years;

-- name: Taxonomies :many
SELECT kind, slug, label_az, label_en, label_ru, term_order, is_other
FROM taxonomies WHERE kind = @kind
ORDER BY is_other, term_order, slug;

-- name: UpsertTaxonomy :exec
INSERT INTO taxonomies (kind, slug, label_az, label_en, label_ru, term_order, is_other)
VALUES (@kind, @slug, @label_az, @label_en, @label_ru, @term_order, @is_other)
ON CONFLICT (kind, slug) DO UPDATE SET
    label_az = EXCLUDED.label_az, label_en = EXCLUDED.label_en, label_ru = EXCLUDED.label_ru,
    term_order = EXCLUDED.term_order, is_other = EXCLUDED.is_other;

-- name: Featured :one
SELECT ashiq_ids, hava_ids, hava_of_week_id, hava_of_week_from, hava_of_week_to
FROM featured_slots WHERE name = 'home';

-- name: UpsertFeatured :exec
INSERT INTO featured_slots (name, ashiq_ids, hava_ids, hava_of_week_id, hava_of_week_from, hava_of_week_to)
VALUES ('home', @ashiq_ids, @hava_ids, @hava_of_week_id, @hava_of_week_from, @hava_of_week_to)
ON CONFLICT (name) DO UPDATE SET
    ashiq_ids = EXCLUDED.ashiq_ids, hava_ids = EXCLUDED.hava_ids, hava_of_week_id = EXCLUDED.hava_of_week_id,
    hava_of_week_from = EXCLUDED.hava_of_week_from, hava_of_week_to = EXCLUDED.hava_of_week_to;

-- name: InsertTaxonomyIfMissing :execrows
-- Reference sync: adds a missing term; never renames, reorders or deletes
-- (editors own the labels once they exist).
INSERT INTO taxonomies (kind, slug, label_az, label_en, label_ru, term_order, is_other)
VALUES (@kind, @slug, @label_az, @label_en, @label_ru, @term_order, @is_other)
ON CONFLICT DO NOTHING;
