-- name: AshiqWeeks :many
SELECT to_char(week, 'YYYY-MM-DD')::text AS week, ashiq_id, pinned FROM ashiq_weeks ORDER BY ashiq_weeks.week;

-- name: AshiqWeekExcluded :many
SELECT ashiq_id FROM ashiq_week_excluded ORDER BY ashiq_id;

-- name: SetAshiqWeek :exec
-- The choice of the rotation; what an editor pinned stays.
INSERT INTO ashiq_weeks (week, ashiq_id) VALUES (to_date(@week::text, 'YYYY-MM-DD'), @ashiq_id)
ON CONFLICT (week) DO UPDATE SET ashiq_id = EXCLUDED.ashiq_id WHERE NOT ashiq_weeks.pinned;

-- name: PinAshiqWeek :exec
INSERT INTO ashiq_weeks (week, ashiq_id, pinned) VALUES (to_date(@week::text, 'YYYY-MM-DD'), @ashiq_id, true)
ON CONFLICT (week) DO UPDATE SET ashiq_id = EXCLUDED.ashiq_id, pinned = true;

-- name: UnpinAshiqWeek :exec
DELETE FROM ashiq_weeks WHERE week = to_date(@week::text, 'YYYY-MM-DD') AND pinned;

-- name: ClearAshiqWeekExcluded :exec
DELETE FROM ashiq_week_excluded;

-- name: AddAshiqWeekExcluded :exec
INSERT INTO ashiq_week_excluded (ashiq_id) SELECT DISTINCT unnest(@ids::text[]);
