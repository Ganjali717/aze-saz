-- +goose Up
-- The builder of the lineage (EM 24.12): where a link stands in its source
-- and when it was, links of people who sang together, and the drafts of
-- editors beside the live links.
ALTER TABLE relations ADD COLUMN page text, ADD COLUMN years text;
ALTER TABLE relations DROP CONSTRAINT relations_type_check;
ALTER TABLE relations ADD CONSTRAINT relations_type_check CHECK (type IN (
    'teacher_of', 'family_of', 'peer_of', 'created', 'performed', 'attributed', 'author_of', 'sung_to',
    'participant', 'recording_of', 'about', 'located_in', 'plays', 'played_on'));

CREATE TABLE lineage_drafts (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    state       text NOT NULL CHECK (state IN ('new', 'changed', 'removed', 'suggested', 'rejected')),
    -- The live link it changes or removes. No foreign key: the link may go
    -- on another way, then the draft is a new one.
    relation_id text COLLATE "C" UNIQUE,
    type        text NOT NULL CHECK (type IN ('teacher_of', 'family_of', 'peer_of')),
    from_id     text COLLATE "C" NOT NULL REFERENCES ashiqs (id) ON DELETE CASCADE,
    to_id       text COLLATE "C" NOT NULL REFERENCES ashiqs (id) ON DELETE CASCADE,
    source_id   text COLLATE "C",
    page        text,
    status      text NOT NULL CHECK (status IN ('confirmed', 'checking', 'oral', 'disputed')),
    note        text,
    years       text,
    snippet     text NOT NULL DEFAULT '',
    actor_email text NOT NULL,
    updated_at  timestamptz NOT NULL,
    UNIQUE (type, from_id, to_id)
);

-- Rows editors have fixed: the draft ones and those the site draws.
CREATE TABLE lineage_pins (
    ashiq_id text COLLATE "C" NOT NULL REFERENCES ashiqs (id) ON DELETE CASCADE,
    live     boolean NOT NULL,
    row      double precision NOT NULL,
    PRIMARY KEY (live, ashiq_id)
);

CREATE TABLE lineage_versions (
    n            integer PRIMARY KEY,
    state        jsonb NOT NULL,
    actor_email  text NOT NULL,
    published_at timestamptz NOT NULL
);

-- +goose Down
DROP TABLE lineage_versions;
DROP TABLE lineage_pins;
DROP TABLE lineage_drafts;
DELETE FROM relations WHERE type = 'peer_of';
ALTER TABLE relations DROP CONSTRAINT relations_type_check;
ALTER TABLE relations ADD CONSTRAINT relations_type_check CHECK (type IN (
    'teacher_of', 'family_of', 'created', 'performed', 'attributed', 'author_of', 'sung_to',
    'participant', 'recording_of', 'about', 'located_in', 'plays', 'played_on'));
ALTER TABLE relations DROP COLUMN page, DROP COLUMN years;
