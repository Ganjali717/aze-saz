-- Typed reads and writes, one pair per content kind. Reads join the items
-- envelope; callers restore the order of ids.

-- name: GetPlaces :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN places t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'place' AND i.id = ANY(@ids::text[]);

-- name: PlaceTree :many
SELECT i.id, i.slug::text AS slug, t.name, t.level, t.parent_id
FROM items i JOIN places t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'place' AND i.workflow = ANY(@workflows::text[]);

-- name: UpsertPlace :exec
INSERT INTO places (id, name, historical_name, modern_name, level, parent_id, map_x, map_y, alt_names, lat, lon)
VALUES (@id, @name, @historical_name, @modern_name, @level, @parent_id, @map_x, @map_y, @alt_names, @lat, @lon)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    alt_names = EXCLUDED.alt_names,
    lat = EXCLUDED.lat,
    lon = EXCLUDED.lon,
    historical_name = EXCLUDED.historical_name,
    modern_name = EXCLUDED.modern_name,
    level = EXCLUDED.level,
    parent_id = EXCLUDED.parent_id,
    map_x = EXCLUDED.map_x,
    map_y = EXCLUDED.map_y;

-- name: GetAshiqs :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN ashiqs t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'ashiq' AND i.id = ANY(@ids::text[]);

-- name: UpsertAshiq :exec
INSERT INTO ashiqs (id, display_name, name, letter, alt_names, role, period, place_id, genres, glyph, birth_year, death_year, bio, portrait)
VALUES (@id, @display_name, @name, @letter, @alt_names, @role, @period, @place_id, @genres, @glyph, @birth_year, @death_year, @bio, @portrait)
ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    name = EXCLUDED.name,
    letter = EXCLUDED.letter,
    alt_names = EXCLUDED.alt_names,
    role = EXCLUDED.role,
    period = EXCLUDED.period,
    place_id = EXCLUDED.place_id,
    genres = EXCLUDED.genres,
    glyph = EXCLUDED.glyph,
    birth_year = EXCLUDED.birth_year,
    death_year = EXCLUDED.death_year,
    bio = EXCLUDED.bio,
    portrait = EXCLUDED.portrait;

-- name: GetHavas :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN havas t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'hava' AND i.id = ANY(@ids::text[]);

-- name: UpsertHava :exec
INSERT INTO havas (id, name, alt_names, hava_group, features, duration_sec, mode, meter, origin, description, tuning, poem_form, region)
VALUES (@id, @name, @alt_names, @hava_group, @features, @duration_sec, @mode, @meter, @origin, @description, @tuning, @poem_form, @region)
ON CONFLICT (id) DO UPDATE SET
    tuning = EXCLUDED.tuning,
    poem_form = EXCLUDED.poem_form,
    region = EXCLUDED.region,
    name = EXCLUDED.name,
    alt_names = EXCLUDED.alt_names,
    hava_group = EXCLUDED.hava_group,
    features = EXCLUDED.features,
    duration_sec = EXCLUDED.duration_sec,
    mode = EXCLUDED.mode,
    meter = EXCLUDED.meter,
    origin = EXCLUDED.origin,
    description = EXCLUDED.description;

-- name: GetPoems :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN poems t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'poem' AND i.id = ANY(@ids::text[]);

-- name: UpsertPoem :exec
INSERT INTO poems (id, title, genre, topic, is_epic, chapters, body)
VALUES (@id, @title, @genre, @topic, @is_epic, @chapters, @body)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    genre = EXCLUDED.genre,
    topic = EXCLUDED.topic,
    is_epic = EXCLUDED.is_epic,
    chapters = EXCLUDED.chapters,
    body = EXCLUDED.body;

-- name: GetPublications :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN publications t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'publication' AND i.id = ANY(@ids::text[]);

-- name: UpsertPublication :exec
INSERT INTO publications (id, title, pub_type, authors, year, field, abstract, meta, pdf_media_id)
VALUES (@id, @title, @pub_type, @authors, @year, @field, @abstract, @meta, @pdf_media_id)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    pub_type = EXCLUDED.pub_type,
    authors = EXCLUDED.authors,
    year = EXCLUDED.year,
    field = EXCLUDED.field,
    abstract = EXCLUDED.abstract,
    pdf_media_id = EXCLUDED.pdf_media_id,
    meta = EXCLUDED.meta;

-- name: GetMediaAssets :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN media_assets t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'media' AND i.id = ANY(@ids::text[]);

-- name: UpsertMediaAsset :exec
INSERT INTO media_assets (id, title, media_type, media_kind, duration_sec, recorded_at, transcript, license, license_url, author, source_url, youtube)
VALUES (@id, @title, @media_type, @media_kind, @duration_sec, @recorded_at, @transcript, @license, @license_url, @author, @source_url, @youtube)
ON CONFLICT (id) DO UPDATE SET
    youtube = EXCLUDED.youtube,
    license = EXCLUDED.license,
    license_url = EXCLUDED.license_url,
    author = EXCLUDED.author,
    source_url = EXCLUDED.source_url,
    title = EXCLUDED.title,
    media_type = EXCLUDED.media_type,
    media_kind = EXCLUDED.media_kind,
    duration_sec = EXCLUDED.duration_sec,
    recorded_at = EXCLUDED.recorded_at,
    transcript = EXCLUDED.transcript;

-- name: MediaByYouTube :many
SELECT id, (youtube ->> 'id')::text AS youtube_id FROM media_assets WHERE youtube ->> 'id' = ANY(@youtube_ids::text[]);

-- name: GetNotations :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN notations t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'notation' AND i.id = ANY(@ids::text[]);

-- name: UpsertNotation :exec
INSERT INTO notations (id, title, hava_id, note)
VALUES (@id, @title, @hava_id, @note)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    hava_id = EXCLUDED.hava_id,
    note = EXCLUDED.note;

-- name: GetArchiveItems :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN archive_items t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'archive' AND i.id = ANY(@ids::text[]);

-- name: UpsertArchiveItem :exec
INSERT INTO archive_items (id, title, archive_type, glyph, description, item_date)
VALUES (@id, @title, @archive_type, @glyph, @description, @item_date)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    archive_type = EXCLUDED.archive_type,
    glyph = EXCLUDED.glyph,
    description = EXCLUDED.description,
    item_date = EXCLUDED.item_date;

-- name: GetLessons :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN lessons t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'lesson' AND i.id = ANY(@ids::text[]);

-- name: UpsertLesson :exec
INSERT INTO lessons (id, title, category, level, steps)
VALUES (@id, @title, @category, @level, @steps)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    category = EXCLUDED.category,
    level = EXCLUDED.level,
    steps = EXCLUDED.steps;

-- name: GetNews :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN news t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'news' AND i.id = ANY(@ids::text[]);

-- name: UpsertNews :exec
INSERT INTO news (id, title, category, news_date, lead, body)
VALUES (@id, @title, @category, @news_date, @lead, @body)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    category = EXCLUDED.category,
    news_date = EXCLUDED.news_date,
    lead = EXCLUDED.lead,
    body = EXCLUDED.body;

-- name: GetPages :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN pages t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'page' AND i.id = ANY(@ids::text[]);

-- name: UpsertPage :exec
INSERT INTO pages (id, section, title, page_order, lead, body, facts, lists)
VALUES (@id, @section, @title, @page_order, @lead, @body, @facts, @lists)
ON CONFLICT (id) DO UPDATE SET
    facts = EXCLUDED.facts,
    lists = EXCLUDED.lists,
    section = EXCLUDED.section,
    title = EXCLUDED.title,
    page_order = EXCLUDED.page_order,
    lead = EXCLUDED.lead,
    body = EXCLUDED.body;

-- name: GetSources :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN sources t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'source' AND i.id = ANY(@ids::text[]);

-- name: UpsertSource :exec
INSERT INTO sources (id, title, source_type, citation, url)
VALUES (@id, @title, @source_type, @citation, @url)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    source_type = EXCLUDED.source_type,
    citation = EXCLUDED.citation,
    url = EXCLUDED.url;

-- name: GetGlossaryTerms :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN glossary_terms t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'glossary' AND i.id = ANY(@ids::text[]);

-- name: UpsertGlossaryTerm :exec
INSERT INTO glossary_terms (id, term, definition)
VALUES (@id, @term, @definition)
ON CONFLICT (id) DO UPDATE SET
    term = EXCLUDED.term,
    definition = EXCLUDED.definition;

-- name: GetInstruments :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN instruments t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'instrument' AND i.id = ANY(@ids::text[]);

-- name: UpsertInstrument :exec
INSERT INTO instruments (id, name, alt_names, summary, description, history, tradition, num_strings, num_frets, parts, images)
VALUES (@id, @name, @alt_names, @summary, @description, @history, @tradition, @num_strings, @num_frets, @parts, @images)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    alt_names = EXCLUDED.alt_names,
    summary = EXCLUDED.summary,
    description = EXCLUDED.description,
    history = EXCLUDED.history,
    tradition = EXCLUDED.tradition,
    num_strings = EXCLUDED.num_strings,
    num_frets = EXCLUDED.num_frets,
    parts = EXCLUDED.parts,
    images = EXCLUDED.images;

-- name: GetImages :many
SELECT sqlc.embed(i), sqlc.embed(t)
FROM items i JOIN images t ON t.kind = i.kind AND t.id = i.id
WHERE i.kind = 'image' AND i.id = ANY(@ids::text[]);

-- name: UpsertImage :exec
INSERT INTO images (id, title, file, url, page_url, author, licenses, taken, subject)
VALUES (@id, @title, @file, @url, @page_url, @author, @licenses, @taken, @subject)
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    file = EXCLUDED.file,
    url = EXCLUDED.url,
    page_url = EXCLUDED.page_url,
    author = EXCLUDED.author,
    licenses = EXCLUDED.licenses,
    taken = EXCLUDED.taken,
    subject = EXCLUDED.subject;

-- name: HavaNames :many
SELECT id, name, alt_names FROM havas ORDER BY id;
