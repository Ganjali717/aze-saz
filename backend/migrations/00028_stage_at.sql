-- +goose Up
-- When an item came to its stage (the board of the CMS: «4 gündür
-- gözləyir»). Set by a trigger, so that no way of changing the stage can
-- forget it.
ALTER TABLE items ADD COLUMN stage_at timestamptz NOT NULL DEFAULT now();
UPDATE items i SET stage_at = coalesce((SELECT max(a.at) FROM audit_log a
    WHERE a.action = 'workflow' AND a.entity_kind = i.kind AND a.entity_id = i.id), i.updated_at);
CREATE INDEX items_stage ON items (workflow, stage_at);

-- +goose StatementBegin
CREATE FUNCTION items_stage_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.stage_at := now();
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER items_stage_at BEFORE UPDATE ON items
    FOR EACH ROW WHEN (OLD.workflow IS DISTINCT FROM NEW.workflow) EXECUTE FUNCTION items_stage_at();

-- +goose Down
DROP TRIGGER items_stage_at ON items;
DROP FUNCTION items_stage_at();
ALTER TABLE items DROP COLUMN stage_at;
