-- +goose Up
-- Comments of the editors on an item: never public. field and quote name
-- the place in the item; the text itself stays clean of marks.
CREATE TABLE item_comments (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind         text COLLATE "C" NOT NULL,
    item_id      text COLLATE "C" NOT NULL,
    parent_id    uuid REFERENCES item_comments (id) ON DELETE CASCADE, -- a reply
    author_id    uuid REFERENCES users (id) ON DELETE SET NULL,
    author_email text NOT NULL,
    field        text NOT NULL DEFAULT '' CHECK (length(field) <= 60),
    quote        text NOT NULL DEFAULT '' CHECK (length(quote) <= 300),
    body         text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    mentions     uuid[] NOT NULL DEFAULT '{}',
    resolved_at  timestamptz,
    resolved_by  text NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (kind, item_id) REFERENCES items (kind, id) ON DELETE CASCADE
);
CREATE INDEX item_comments_item ON item_comments (kind, item_id, created_at);
CREATE INDEX item_comments_mentions ON item_comments USING gin (mentions) WHERE resolved_at IS NULL;

-- An approved item that goes out by itself. The move is made in the name of
-- the editor who planned it, with the rights they have at that moment.
CREATE TABLE item_plans (
    kind       text COLLATE "C" NOT NULL,
    id         text COLLATE "C" NOT NULL,
    publish_at timestamptz NOT NULL,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (kind, id),
    FOREIGN KEY (kind, id) REFERENCES items (kind, id) ON DELETE CASCADE
);
CREATE INDEX item_plans_due ON item_plans (publish_at);

-- +goose Down
DROP TABLE item_plans;
DROP TABLE item_comments;
