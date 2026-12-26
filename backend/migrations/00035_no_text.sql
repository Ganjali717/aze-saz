-- +goose Up
-- A poem without a text is work for the editors, not a page of the site
-- (Ganjali 25.12): every public query leaves such items out. The column is
-- written with the item (store/derive); here it is filled in once.
ALTER TABLE items ADD COLUMN no_text boolean NOT NULL DEFAULT false;
UPDATE items i SET no_text = true
FROM poems p
WHERE i.kind = 'poem' AND p.id = i.id
  AND concat_ws('', p.body->>'original', p.body->>'transcription', p.body->>'normalized', p.body->>'published') !~ '[^[:space:]]'
  AND NOT EXISTS (SELECT FROM jsonb_path_query(p.body, '$.variants[*].text') AS t WHERE t #>> '{}' ~ '[^[:space:]]');

-- +goose Down
ALTER TABLE items DROP COLUMN no_text;
