-- name: Translations :many
SELECT lang, fields, rich, status, source_hash, actor_email, updated_at
FROM item_translations WHERE kind = @kind AND id = @id ORDER BY lang;

-- name: PutTranslation :execrows
-- No row changes when somebody saved after the state the editor started from.
INSERT INTO item_translations (kind, id, lang, fields, rich, status, source_hash, actor_email, updated_at)
VALUES (@kind, @id, @lang, @fields, @rich, @status, @source_hash, @actor_email, @updated_at)
ON CONFLICT (kind, id, lang) DO UPDATE SET fields = EXCLUDED.fields, rich = EXCLUDED.rich, status = EXCLUDED.status,
    source_hash = EXCLUDED.source_hash, actor_email = EXCLUDED.actor_email, updated_at = EXCLUDED.updated_at
WHERE item_translations.updated_at = sqlc.narg(base)::timestamptz;

-- name: ReadyTranslations :many
SELECT id, fields, rich FROM item_translations
WHERE kind = @kind AND lang = @lang AND status = 'ready' AND id = ANY (@ids::text[]);

-- name: TranslationList :many
-- Items of the kinds that are translated, those with most left to do first.
SELECT i.kind, i.id, en.status AS en, ru.status AS ru
FROM items i
LEFT JOIN item_translations en ON en.kind = i.kind AND en.id = i.id AND en.lang = 'en'
LEFT JOIN item_translations ru ON ru.kind = i.kind AND ru.id = i.id AND ru.lang = 'ru'
WHERE i.kind = ANY (@kinds::text[]) AND i.workflow <> 'archived'
  AND (@state::text = '' OR (@state = 'none' AND (en.status IS NULL OR ru.status IS NULL))
       OR (@state = 'checking' AND (en.status = 'checking' OR ru.status = 'checking')) OR (@state = 'ready' AND en.status = 'ready' AND ru.status = 'ready'))
ORDER BY (i.workflow = 'published') DESC, i.sort_key COLLATE "C", i.kind, i.id
LIMIT @lim OFFSET @off;

-- name: CountTranslations :one
-- Keep the filter equal to TranslationList.
SELECT count(*)::int
FROM items i
LEFT JOIN item_translations en ON en.kind = i.kind AND en.id = i.id AND en.lang = 'en'
LEFT JOIN item_translations ru ON ru.kind = i.kind AND ru.id = i.id AND ru.lang = 'ru'
WHERE i.kind = ANY (@kinds::text[]) AND i.workflow <> 'archived'
  AND (@state::text = '' OR (@state = 'none' AND (en.status IS NULL OR ru.status IS NULL))
       OR (@state = 'checking' AND (en.status = 'checking' OR ru.status = 'checking')) OR (@state = 'ready' AND en.status = 'ready' AND ru.status = 'ready'));

-- name: TranslationCounts :one
SELECT count(*)::int AS total,
       count(*) FILTER (WHERE en.status = 'ready')::int AS en, count(*) FILTER (WHERE ru.status = 'ready')::int AS ru
FROM items i
LEFT JOIN item_translations en ON en.kind = i.kind AND en.id = i.id AND en.lang = 'en'
LEFT JOIN item_translations ru ON ru.kind = i.kind AND ru.id = i.id AND ru.lang = 'ru'
WHERE i.kind = ANY (@kinds::text[]) AND i.workflow <> 'archived';
