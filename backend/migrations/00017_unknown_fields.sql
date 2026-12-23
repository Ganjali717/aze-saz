-- +goose Up
-- Dates the editors looked for and could not find («naməlum»): the field
-- stays empty, but it counts as filled in (EM 23.12). Allowed names per
-- kind: cms.UnknownFields.
ALTER TABLE items ADD COLUMN unknown_fields text[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE items DROP COLUMN unknown_fields;
