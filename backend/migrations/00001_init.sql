-- Initial schema of the portal (ADR-0002, ARCHITECTURE §4).
--
-- Every content item has one row in `items`: the editorial envelope plus the
-- derived sort key and search text (computed in Go, package store/derive).
-- Typed data lives in one table per kind; `item_fields` holds the derived
-- filter values. Both reference `items` with ON DELETE CASCADE, so deleting an
-- item removes everything derived from it in the same statement.
--
-- Ordering columns use COLLATE "C": the Go sort key and ids compare byte-wise,
-- and the database must order them exactly the same way.

-- +goose Up
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE items (
    kind          text COLLATE "C" NOT NULL CHECK (kind IN (
                      'ashiq', 'hava', 'poem', 'publication', 'media', 'notation', 'place',
                      'source', 'news', 'lesson', 'archive', 'page', 'instrument', 'glossary')),
    id            text COLLATE "C" NOT NULL CHECK (id <> ''),
    slug          citext NOT NULL CHECK (slug <> ''),
    workflow      text NOT NULL CHECK (workflow IN ('draft', 'in_edit', 'in_review', 'approved', 'published', 'archived')),
    source_status text NOT NULL CHECK (source_status IN ('confirmed', 'checking', 'oral', 'disputed')),
    rights        text NOT NULL CHECK (rights IN (
                      'open', 'portal_only', 'abstract_open', 'restricted', 'pending', 'unknown', 'biblio_only')),
    source_ids    text[] NOT NULL DEFAULT '{}',
    editor_note   text,
    is_sample     boolean NOT NULL DEFAULT false,
    updated_at    timestamptz NOT NULL,
    sort_key      text COLLATE "C" NOT NULL,
    search_norm   text NOT NULL,
    PRIMARY KEY (kind, id),
    UNIQUE (kind, slug)
);
CREATE INDEX items_list ON items (kind, workflow, sort_key, id);
CREATE INDEX items_search ON items USING gin (search_norm gin_trgm_ops);

CREATE TABLE item_fields (
    kind    text COLLATE "C" NOT NULL,
    item_id text COLLATE "C" NOT NULL,
    field   text COLLATE "C" NOT NULL,
    value   text COLLATE "C" NOT NULL,
    PRIMARY KEY (kind, field, value, item_id),
    FOREIGN KEY (kind, item_id) REFERENCES items (kind, id) ON DELETE CASCADE
);
CREATE INDEX item_fields_item ON item_fields (kind, item_id);

CREATE TABLE places (
    kind            text COLLATE "C" NOT NULL DEFAULT 'place' CHECK (kind = 'place'),
    id              text COLLATE "C" PRIMARY KEY,
    name            text NOT NULL,
    historical_name text,
    modern_name     text,
    level           text NOT NULL CHECK (level IN ('mahal', 'rayon', 'kend')),
    parent_id       text COLLATE "C",
    map_x           double precision,
    map_y           double precision,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE ashiqs (
    kind         text COLLATE "C" NOT NULL DEFAULT 'ashiq' CHECK (kind = 'ashiq'),
    id           text COLLATE "C" PRIMARY KEY,
    display_name text NOT NULL,
    name         text NOT NULL,
    letter       text NOT NULL,
    alt_names    text[] NOT NULL DEFAULT '{}',
    role         text NOT NULL CHECK (role IN ('ustad', 'senetkar', 'ifaci')),
    period       text NOT NULL,
    place_id     text COLLATE "C",
    genres       text[] NOT NULL DEFAULT '{}',
    glyph        text NOT NULL,
    birth_year   integer,
    death_year   integer,
    bio          text,
    portrait     text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE havas (
    kind         text COLLATE "C" NOT NULL DEFAULT 'hava' CHECK (kind = 'hava'),
    id           text COLLATE "C" PRIMARY KEY,
    name         text NOT NULL,
    alt_names    text[] NOT NULL DEFAULT '{}',
    hava_group   text NOT NULL,
    features     text[] NOT NULL DEFAULT '{}',
    duration_sec integer,
    mode         text,
    meter        text,
    origin       text,
    description  text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE poems (
    kind     text COLLATE "C" NOT NULL DEFAULT 'poem' CHECK (kind = 'poem'),
    id       text COLLATE "C" PRIMARY KEY,
    title    text NOT NULL,
    genre    text NOT NULL,
    topic    text,
    is_epic  boolean NOT NULL DEFAULT false,
    chapters text[] NOT NULL DEFAULT '{}',
    body     jsonb NOT NULL, -- four text layers and variants (domain.PoemText)
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE publications (
    kind      text COLLATE "C" NOT NULL DEFAULT 'publication' CHECK (kind = 'publication'),
    id        text COLLATE "C" PRIMARY KEY,
    title     text NOT NULL,
    pub_type  text NOT NULL,
    authors   text[] NOT NULL DEFAULT '{}',
    year      integer,
    field     text,
    abstract  text,
    meta      jsonb NOT NULL DEFAULT '{}',
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE media_assets (
    kind         text COLLATE "C" NOT NULL DEFAULT 'media' CHECK (kind = 'media'),
    id           text COLLATE "C" PRIMARY KEY,
    title        text NOT NULL,
    media_type   text NOT NULL,
    media_kind   text NOT NULL CHECK (media_kind IN ('audio', 'video', 'image')),
    duration_sec integer,
    recorded_at  text,
    transcript   text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE notations (
    kind    text COLLATE "C" NOT NULL DEFAULT 'notation' CHECK (kind = 'notation'),
    id      text COLLATE "C" PRIMARY KEY,
    title   text NOT NULL,
    hava_id text COLLATE "C" NOT NULL,
    note    text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE archive_items (
    kind         text COLLATE "C" NOT NULL DEFAULT 'archive' CHECK (kind = 'archive'),
    id           text COLLATE "C" PRIMARY KEY,
    title        text NOT NULL,
    archive_type text NOT NULL,
    glyph        text NOT NULL,
    description  text,
    item_date    text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE lessons (
    kind     text COLLATE "C" NOT NULL DEFAULT 'lesson' CHECK (kind = 'lesson'),
    id       text COLLATE "C" PRIMARY KEY,
    title    text NOT NULL,
    category text NOT NULL,
    level    text NOT NULL,
    steps    text[] NOT NULL DEFAULT '{}',
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE news (
    kind      text COLLATE "C" NOT NULL DEFAULT 'news' CHECK (kind = 'news'),
    id        text COLLATE "C" PRIMARY KEY,
    title     text NOT NULL,
    category  text NOT NULL,
    news_date text,
    lead      text NOT NULL,
    body      text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE pages (
    kind       text COLLATE "C" NOT NULL DEFAULT 'page' CHECK (kind = 'page'),
    id         text COLLATE "C" PRIMARY KEY,
    section    text NOT NULL CHECK (section IN ('goyce', 'haqqinda')),
    title      text NOT NULL,
    page_order integer NOT NULL,
    lead       text,
    body       text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE sources (
    kind        text COLLATE "C" NOT NULL DEFAULT 'source' CHECK (kind = 'source'),
    id          text COLLATE "C" PRIMARY KEY,
    title       text NOT NULL,
    source_type text,
    citation    text,
    url         text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE glossary_terms (
    kind       text COLLATE "C" NOT NULL DEFAULT 'glossary' CHECK (kind = 'glossary'),
    id         text COLLATE "C" PRIMARY KEY,
    term       text NOT NULL,
    definition text,
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

CREATE TABLE instruments (
    kind        text COLLATE "C" NOT NULL DEFAULT 'instrument' CHECK (kind = 'instrument'),
    id          text COLLATE "C" PRIMARY KEY,
    name        text NOT NULL,
    alt_names   text[] NOT NULL DEFAULT '{}',
    tradition   text,
    num_strings integer,
    num_frets   integer,
    parts       jsonb NOT NULL DEFAULT '[]', -- []domain.InstrumentPart
    images      text[] NOT NULL DEFAULT '{}',
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);

-- Typed links between items (ARCHITECTURE §4). `position` keeps insertion
-- order, which the store returns.
CREATE TABLE relations (
    id        text COLLATE "C" PRIMARY KEY,
    position  bigint GENERATED ALWAYS AS IDENTITY,
    type      text NOT NULL CHECK (type IN (
                  'teacher_of', 'family_of', 'created', 'performed', 'attributed', 'author_of', 'sung_to',
                  'participant', 'recording_of', 'about', 'located_in', 'plays', 'played_on')),
    from_kind text COLLATE "C" NOT NULL,
    from_id   text COLLATE "C" NOT NULL,
    to_kind   text COLLATE "C" NOT NULL,
    to_id     text COLLATE "C" NOT NULL,
    source_id text COLLATE "C",
    status    text NOT NULL CHECK (status IN ('confirmed', 'checking', 'oral', 'disputed')),
    note      text,
    FOREIGN KEY (from_kind, from_id) REFERENCES items (kind, id) ON DELETE CASCADE,
    FOREIGN KEY (to_kind, to_id) REFERENCES items (kind, id) ON DELETE CASCADE
);
CREATE INDEX relations_from ON relations (from_kind, from_id, type);
CREATE INDEX relations_to ON relations (to_kind, to_id, type);

-- Editable reference lists; exactly one "Digər" (is_other) per list.
CREATE TABLE taxonomies (
    kind       text COLLATE "C" NOT NULL CHECK (kind IN (
                   'poem_genre', 'pub_type', 'archive_type', 'news_category', 'media_type', 'lesson_category')),
    slug       text COLLATE "C" NOT NULL,
    label_az   text NOT NULL,
    label_en   text,
    label_ru   text,
    term_order integer NOT NULL,
    is_other   boolean NOT NULL DEFAULT false,
    PRIMARY KEY (kind, slug)
);
CREATE UNIQUE INDEX taxonomies_one_other ON taxonomies (kind) WHERE is_other;

-- The editors' home page selection (DECISIONS: featured_slots).
CREATE TABLE featured_slots (
    name              text PRIMARY KEY CHECK (name = 'home'),
    ashiq_ids         text[] NOT NULL DEFAULT '{}',
    hava_ids          text[] NOT NULL DEFAULT '{}',
    hava_of_week_id   text,
    hava_of_week_from text,
    hava_of_week_to   text
);

-- +goose Down
DROP TABLE featured_slots;
DROP TABLE taxonomies;
DROP TABLE relations;
DROP TABLE instruments;
DROP TABLE glossary_terms;
DROP TABLE sources;
DROP TABLE pages;
DROP TABLE news;
DROP TABLE lessons;
DROP TABLE archive_items;
DROP TABLE notations;
DROP TABLE media_assets;
DROP TABLE publications;
DROP TABLE poems;
DROP TABLE havas;
DROP TABLE ashiqs;
DROP TABLE places;
DROP TABLE item_fields;
DROP TABLE items;
