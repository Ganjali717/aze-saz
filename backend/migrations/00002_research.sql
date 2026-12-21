-- Fields for the research packages (M1.6, EM 2026-12-21):
--  * places: alternative names and Wikidata coordinates (shown as text on /yer);
--  * havas: saz tuning (kök), verse form and region of the Göyçə havas;
--  * pages: facts with their own sources and named lists (Göyçə pages);
--  * images: a new kind for licensed Commons/Wikipedia pictures. Only the
--    reference (file, author, licence, page) is stored; files are not copied
--    until the media pipeline (M3.5).
-- The sample page "page-goyce-meclis" is renamed "page-asiq-meclisleri" in the
-- seed, the id the research package uses; the old sample row is removed here
-- (the next `api seed` writes it again under the new id, same slug).

-- +goose Up
DELETE FROM items WHERE kind = 'page' AND id = 'page-goyce-meclis';

ALTER TABLE items DROP CONSTRAINT items_kind_check;
ALTER TABLE items ADD CONSTRAINT items_kind_check CHECK (kind IN (
    'ashiq', 'hava', 'poem', 'publication', 'media', 'notation', 'place',
    'source', 'news', 'lesson', 'archive', 'page', 'instrument', 'glossary', 'image'));

ALTER TABLE places
    ADD COLUMN alt_names text[] NOT NULL DEFAULT '{}',
    ADD COLUMN lat       double precision CHECK (lat BETWEEN -90 AND 90),
    ADD COLUMN lon       double precision CHECK (lon BETWEEN -180 AND 180);

ALTER TABLE havas
    ADD COLUMN tuning    text,
    ADD COLUMN poem_form text,
    ADD COLUMN region    text;

ALTER TABLE pages
    ADD COLUMN facts jsonb NOT NULL DEFAULT '[]',
    ADD COLUMN lists jsonb NOT NULL DEFAULT '[]';

CREATE TABLE images (
    kind     text COLLATE "C" NOT NULL DEFAULT 'image' CHECK (kind = 'image'),
    id       text COLLATE "C" PRIMARY KEY,
    title    text NOT NULL,
    file     text NOT NULL,
    url      text NOT NULL CHECK (url LIKE 'https://upload.wikimedia.org/%'),
    page_url text,
    author   text,
    licenses text[] NOT NULL DEFAULT '{}',
    taken    text,
    subject  text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE images;
DELETE FROM items WHERE kind = 'image';
ALTER TABLE pages DROP COLUMN lists, DROP COLUMN facts;
ALTER TABLE havas DROP COLUMN region, DROP COLUMN poem_form, DROP COLUMN tuning;
ALTER TABLE places DROP COLUMN lon, DROP COLUMN lat, DROP COLUMN alt_names;
ALTER TABLE items DROP CONSTRAINT items_kind_check;
ALTER TABLE items ADD CONSTRAINT items_kind_check CHECK (kind IN (
    'ashiq', 'hava', 'poem', 'publication', 'media', 'notation', 'place',
    'source', 'news', 'lesson', 'archive', 'page', 'instrument', 'glossary'));
