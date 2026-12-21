-- Media pipeline (M3.5): attribution of media items, the files the pipeline
-- produced for them and the processing queue.

-- +goose Up
ALTER TABLE media_assets
    ADD COLUMN license     text,  -- e.g. "CC BY-SA 3.0", "PD"
    ADD COLUMN license_url text,
    ADD COLUMN author      text,
    ADD COLUMN source_url  text;  -- the file page the material came from

CREATE TABLE media_files (
    media_id     text COLLATE "C" NOT NULL REFERENCES media_assets (id) ON DELETE CASCADE,
    role         text NOT NULL CHECK (role IN ('original', 'audio', 'hls', 'poster', 'image')),
    variant      text NOT NULL DEFAULT '' CHECK (length(variant) <= 32),
    bucket       text NOT NULL CHECK (bucket IN ('goyce-public', 'goyce-protected', 'goyce-masters')),
    object_key   text NOT NULL CHECK (object_key ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}(/[A-Za-z0-9][A-Za-z0-9._-]{0,127})*$'),
    mime         text NOT NULL,
    bytes        bigint NOT NULL DEFAULT 0,
    width        integer,
    height       integer,
    duration_sec real,
    peaks        jsonb,   -- waveform of the audio version: [0..1]
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (media_id, role, variant)
);

CREATE TABLE media_jobs (
    media_id      text COLLATE "C" PRIMARY KEY REFERENCES media_assets (id) ON DELETE CASCADE,
    status        text NOT NULL CHECK (status IN ('queued', 'processing', 'ready', 'failed')),
    error         text,
    quarantine    text,    -- server-generated file name in QUARANTINE_DIR
    original_name text,    -- as uploaded, metadata only
    updated_at    timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE media_jobs;
DROP TABLE media_files;
ALTER TABLE media_assets DROP COLUMN source_url, DROP COLUMN author, DROP COLUMN license_url, DROP COLUMN license;
