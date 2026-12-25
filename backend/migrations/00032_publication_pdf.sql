-- +goose Up
-- The PDF of a publication (Ganjali 25.12): a document of the media library.
-- One PDF belongs to one publication, whose rights it follows.
ALTER TABLE publications ADD COLUMN pdf_media_id text COLLATE "C";
CREATE UNIQUE INDEX publications_pdf ON publications (pdf_media_id) WHERE pdf_media_id IS NOT NULL;
-- «Kitablar» and «Məqalələr»: the types under one word (derive.PublicationGroup).
INSERT INTO item_fields (kind, item_id, field, value)
SELECT 'publication', p.id, 'group', CASE
    WHEN p.pub_type IN ('kitab', 'monoqrafiya') THEN 'kitablar'
    WHEN p.pub_type IN ('meqale', 'konfrans-materiali') THEN 'meqaleler' END
FROM publications p WHERE p.pub_type IN ('kitab', 'monoqrafiya', 'meqale', 'konfrans-materiali')
ON CONFLICT DO NOTHING;

-- +goose Down
DELETE FROM item_fields WHERE kind = 'publication' AND field = 'group';
DROP INDEX publications_pdf;
ALTER TABLE publications DROP COLUMN pdf_media_id;
