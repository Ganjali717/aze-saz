-- +goose Up
-- «Həftənin aşığı» (Ganjali 25.12): who is shown in which week (its Monday in
-- Baku). A row is written when the week begins, or by an editor (pinned), so
-- the ashiq does not change within the week when the list of ashiqs does.
CREATE TABLE ashiq_weeks (
    week      date PRIMARY KEY CHECK (extract(isodow FROM week) = 1),
    ashiq_id  text NOT NULL,
    pinned    boolean NOT NULL DEFAULT false
);
-- The ashiqs the editors took out of the rotation.
CREATE TABLE ashiq_week_excluded (
    ashiq_id text PRIMARY KEY
);

-- +goose Down
DROP TABLE ashiq_week_excluded;
DROP TABLE ashiq_weeks;
