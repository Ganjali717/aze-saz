-- +goose Up
-- Folders of the media library: only a way to find things, no rights and no
-- address on the site depend on them. An item is in one folder or in none.
CREATE TABLE media_folders (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 60),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE media_in_folder (
    media_id  text COLLATE "C" PRIMARY KEY REFERENCES media_assets (id) ON DELETE CASCADE,
    folder_id uuid NOT NULL REFERENCES media_folders (id) ON DELETE CASCADE
);
CREATE INDEX media_in_folder_folder ON media_in_folder (folder_id);

-- +goose Down
DROP TABLE media_in_folder;
DROP TABLE media_folders;
