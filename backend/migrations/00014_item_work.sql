-- +goose Up
-- Editorial work on an item (CMS list, C2): who is responsible and the
-- editors' own tags. Not part of the content: the public API never sends
-- it, and an import does not touch it.
CREATE TABLE item_work (
    kind        text COLLATE "C" NOT NULL,
    id          text COLLATE "C" NOT NULL,
    assignee_id uuid REFERENCES users (id) ON DELETE SET NULL,
    tags        text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 20),
    PRIMARY KEY (kind, id),
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);
CREATE INDEX item_work_assignee ON item_work (assignee_id) WHERE assignee_id IS NOT NULL;

-- search.Fold in SQL for texts that have no folded column (the CMS list
-- searches bodies too): case and Azerbaijani letters do not matter.
CREATE FUNCTION az_fold(t text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
'SELECT lower(translate(t, ''İIıƏəÖöÜüŞşÇçĞğ'', ''iiieeoouussccgg''))';

-- +goose Down
DROP FUNCTION az_fold(text);
DROP TABLE item_work;
