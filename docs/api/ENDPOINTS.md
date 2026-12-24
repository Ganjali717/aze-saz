# Инвентарь API v1 — по прототипу v2 и ТЗ

> Базовый путь: `/api/v1`. Списки возвращают `{items, total, facets, nextCursor}` и принимают `limit` (1–100, по умолчанию 20) и непрозрачный `cursor` из `nextCursor` предыдущей страницы — keyset-пагинация, `offset` нет (решение EM). Ошибки — `{error:{code,message}}`.
> Публичное API отдаёт только `published`. Неизвестный query-параметр, повтор параметра или значение длиннее 200 символов — 400.
> Этот файл — инвентарь; контракт с типами — `docs/api/openapi.yaml`. Новые маршруты получают следующие свободные номера, чтобы ссылки на существующие (#40–43 и т.д.) не менялись.

## Итог

| Группа | Маршрутов | Этап |
|---|---|---|
| Система | 3 | M0–M1 |
| Публичное чтение | 38 (36 + `/instruments*`) | M1 |
| Медиа и файлы (стрим, скачивание) | 4 | M3.5 |
| Публичные формы | 3 | M1 (без файлов), M3.5 (с файлами) |
| Auth | 5 | M3 |
| CMS | 22 (20 + `/cms/featured` GET и PUT) | M3 |
| **MVP всего** | **75** (M1 — 41) | |
| Позже (подписка, .ics, настройки, импорт/экспорт) | 8 | после MVP |
| Не API: `/sitemap.xml`, `/robots.txt`, SPA + SEO-мета | 3 | M4 |

CMS-маршруты для контента обобщённые: `/cms/{kind}`. 7 маршрутов обслуживают 13 типов контента: ashiq, hava, poem, publication, media, notation, place, source, news, lesson, archive, page, instrument. Валидация, обязательные поля и права зависят от `kind`.

## 1. Система (3)

| # | Метод | Путь | Экран / назначение |
|---|---|---|---|
| 1 | GET | `/health` | liveness ✅ уже есть |
| 2 | GET | `/ready` | readiness (БД, диск) |
| 3 | GET | `/meta` | enum'ы с подписями (статусы источника и прав, workflow, роли, уровни мест, категории поиска), справочники `taxonomies` (poem_genre, pub_type, archive_type, news_category, media_type, lesson_category; «Digər» последним), алфавит из 32 букв, периоды, группы хав |

## 2. Публичное чтение (36)

**Главная**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 4 | GET | `/home` | только ручной выбор редакции (`featured_slots`): 3 ашуга, 6 хав, «хава недели» с окном `from`/`to`; плюс 4 издания, 3 медиа, 3 новости и счётчики разделов |

**Ашуги**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 5 | GET | `/ashiqs` | `q, role, period, place, letter, genre`; сортировка по `name` (без «Aşıq») по азербайджанскому алфавиту; фасеты с количеством, фасет `letter` — буквы для алфавитной панели; `place` со slug mahal находит и его сёла |
| 6 | GET | `/ashiqs/{slug}` | профиль: шапка, цепочка мест «kənd, rayon, mahal» (пропущенный уровень не показывается), учитель и ученики, инструменты, счётчики вкладок |
| 7 | GET | `/ashiqs/{slug}/poems` | вкладка «Şeirlər» |
| 8 | GET | `/ashiqs/{slug}/havas` | вкладка «Havalar» с **типом связи**: created / performed / attributed |
| 9 | GET | `/ashiqs/{slug}/media` | вкладка «Audio-video» |
| 10 | GET | `/ashiqs/{slug}/publications` | вкладка «Nəşrlər» |
| 11 | GET | `/ashiqs/{slug}/sources` | вкладка «Mənbələr» |
| 12 | GET | `/lineage` | граф: узлы и рёбра teacher_of / family_of со статусом связи |

**Хавы**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 13 | GET | `/havas` | `q, group, feature, performer`; фасеты |
| 14 | GET | `/havas/{slug}` | паспорт: имена, классификация, связь со школой, музыкальные данные, происхождение (факты / гипотезы / версии), связанные ашуги, prev/next |
| 15 | GET | `/havas/{slug}/recordings` | варианты исполнения (аудио и видео) с правами |
| 16 | GET | `/havas/{slug}/notations` | ноты |
| 17 | GET | `/havas/{slug}/poems` | вкладка «Söz və poetik material» |
| 18 | GET | `/havas/{slug}/publications` | вкладка «Elmi şərh» |
| 19 | GET | `/havas/{slug}/sources` | источники |

**Стихи**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 20 | GET | `/poems` | `q, genre, topic, author, hava`; фасеты |
| 21 | GET | `/poems/{slug}` | 4 текстовых слоя + варианты для параллельного сравнения, автор, хава |

**Библиотека**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 22 | GET | `/publications` | `q, type, field, rights`; фасеты |
| 23 | GET | `/publications/{slug}` | метаданные по типу (ISBN, DOI, фонд…), связи |
| 24 | GET | `/publications/export` | библиография: `format=txt` сейчас, BibTeX / RIS / CSV позже |

**Медиа и ноты**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 25 | GET | `/media` | `q, type, kind, ashiq`; фасеты |
| 26 | GET | `/media/{slug}` | метаданные, участник, права, транскрипт |
| 27 | GET | `/notations` | страница «Notlar» |

**Гёйча, архив, обучение, новости**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 28 | GET | `/places` | `level, parent`; иерархия mahal → rayon → kənd с цепочкой; данные для карты (в UI карта пока «Tezliklə») |
| 29 | GET | `/places/{slug}` | историческое и современное имя, ашуги места, источники |
| 30 | GET | `/archive` | `type` |
| 31 | GET | `/archive/{slug}` | карточка с prev/next |
| 32 | GET | `/lessons` | `category` |
| 33 | GET | `/lessons/{slug}` | шаги, видео (прогресс хранится в localStorage) |
| 34 | GET | `/news` | `category` |
| 35 | GET | `/news/{slug}` | новость, prev/next, «другие новости» |

**Общее**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 36 | GET | `/pages/{slug}` | контентные страницы: Göyçə (`goyce-umumi-melumat`, `goyce-medeni-muhit`, `goyce-asiq-meclisleri`) и Haqqında (missiya, elmi redaksiya, tərəfdaşlar, material təqdim etmək, əlaqə, hüquqi məlumatlar). «Aşıq alətləri» — не страницы, а каталог #72–73 |
| 37 | GET | `/sources/{id}` | модалка источника |
| 38 | GET | `/search` | `q` (≥ 2 букв), `type`, `limit`; группы и счётчики. Категории ТЗ v2: `ashiq, hava, sheir, kitab, meqale, muhit, yer`; `media` и `ders` — только в «Hamısı» (без `type`). məqalə = Məqalə, Konfrans materialı; kitab = все остальные типы, включая «Digər» (ни одна публикация не выпадает из категорий); mühit = страницы Göyçə. Один эндпоинт для оверлея Ctrl+K и страницы поиска; rate limit |
| 39 | GET | `/glossary` | `letter`; терминологический словарь (ТЗ §14) |
| 72 | GET | `/instruments` | каталог «Aşıq alətləri» (DECISIONS 2026-12-21 §3) |
| 73 | GET | `/instruments/{slug}` | инструмент: части (связь со схемой саза на главной), строй, изображения, источники |

## 3. Медиа и файлы (4) — с проверкой прав, M3.5

| # | Метод | Путь | Назначение |
|---|---|---|---|
| 40 | GET | `/media/{slug}/stream` | HTTP Range; `open` и `portal_only`; подписанная короткоживущая ссылка |
| 41 | GET | `/media/{slug}/download` | только `open` |
| 42 | GET | `/notations/{id}/file` | PDF или изображение нот, `Content-Disposition: attachment` |
| 43 | GET | `/publications/{slug}/file` | полный текст, только если позволяют права |

## 4. Публичные формы (3)

| # | Метод | Путь | Назначение |
|---|---|---|---|
| 44 | POST | `/submissions` | «Material təqdim et», multipart; файл попадает в карантин |
| 45 | POST | `/corrections` | «Düzəliş / mənbə təklifi»: ссылка на объект, текст, источник, e-mail |
| 46 | POST | `/contact` | форма связи |

## 5. Auth (5) — M3

| # | Метод | Путь |
|---|---|---|
| 47 | POST | `/auth/login` |
| 48 | POST | `/auth/totp` (второй фактор) |
| 49 | POST | `/auth/logout` |
| 50 | GET | `/auth/me` |
| 51 | POST | `/auth/password` (смена пароля) |

## 6. CMS (20) — M3, за Cloudflare Access и сессией

| # | Метод | Путь | Роли / назначение |
|---|---|---|---|
| 52 | GET | `/cms/dashboard` | KPI по workflow |
| 53 | GET | `/cms/{kind}` | список, фильтр по workflow, автору, «мои» |
| 54 | POST | `/cms/{kind}` | создать черновик; источник и права обязательны |
| 55 | GET | `/cms/{kind}/{id}` | |
| 56 | PUT | `/cms/{kind}/{id}` | редактирование (оптимистическая блокировка через `version`) |
| 57 | DELETE | `/cms/{kind}/{id}` | только черновик; остальное — через `archived` |
| 58 | POST | `/cms/{kind}/{id}/transition` | `{to}`; гард публикации и RBAC |
| 59 | GET | `/cms/{kind}/{id}/history` | аудит и версии объекта |
| 60 | GET | `/cms/relations` | `?ref=kind:id` |
| 61 | POST | `/cms/relations` | |
| 62 | PUT | `/cms/relations/{id}` | |
| 63 | DELETE | `/cms/relations/{id}` | |
| 64 | POST | `/cms/files` | загрузка в карантин |
| 65 | GET | `/cms/files/{id}` | статус проверки (magic bytes, ClamAV, перекодирование) |
| 66 | GET | `/cms/submissions` | `kind=material\|correction\|contact`, `status` |
| 67 | PATCH | `/cms/submissions/{id}` | статус модерации, заметка; «принять → создать черновик» |
| 68 | GET | `/cms/audit` | глобальный журнал (super_admin, science_editor) |
| 69 | GET | `/cms/users` | только super_admin |
| 70 | POST | `/cms/users` | только super_admin |
| 71 | PATCH | `/cms/users/{id}` | роль, active, сброс TOTP; только super_admin |
| 74 | GET | `/cms/featured` | выбор для главной; science_editor, super_admin |
| 75 | PUT | `/cms/featured` | порядок задаётся вручную; запись в audit |

## 7. Позже, после MVP (8)

| Метод | Путь | Зачем |
|---|---|---|
| POST | `/subscriptions` | подписка на новости (нужны double opt-in и почта) |
| GET | `/subscriptions/confirm` | подтверждение |
| POST | `/subscriptions/unsubscribe` | отписка |
| GET | `/news/{slug}/calendar.ics` | «Təqvimə əlavə et» |
| GET | `/cms/settings` | язык, SEO, аналитика |
| PUT | `/cms/settings` | |
| POST | `/cms/import` | CSV / Excel (ТЗ §12 — будущий этап) |
| GET | `/cms/export` | структурированный экспорт (ТЗ §16) |

Плюс статистика поиска для ТЗ §16: `GET /cms/stats/search`. Её можно отнести в M3, если редакции она нужна в MVP.

## Наблюдения по прототипу

1. **Вкладки профиля ашуга и паспорта хавы — отдельные под-ресурсы**, а не один большой ответ. Вкладка грузится только при открытии, а сами списки (стихи, медиа) растут без ограничений.
2. **Один `/search` на всё.** Оверлей и страница поиска различаются только `limit`.
3. **Haqqında и текстовые вкладки Göyçə — это `pages`**, отдельные эндпоинты на каждую не нужны.
4. **Скачивание вынесено из детальных эндпоинтов**, потому что на скачивании проверяются права и выдаются подписанные ссылки (SECURITY.md §4–5).
5. **Счётчики в табах** (`Şeirlər 2`, `Havalar 3`) отдаются в детальном ответе, чтобы не делать 8 запросов ради чисел.
6. **В прототипе есть «Siyahını dinlə»** (воспроизведение списка хав подряд). Это делается на клиенте по уже полученному `/havas`, отдельный эндпоинт не нужен.

## M3 — CMS and public forms

Contract: `docs/api/openapi.yaml` (tags `cms`, `forms`); plan and role matrix: `docs/em/M3-plan.md`.

- `POST /cms/login`, `POST /cms/logout`, `GET /cms/session` — session cookie (HttpOnly, SameSite=Strict) and CSRF token.
- `GET /cms/items`, `POST /cms/items/{kind}`, `GET|PUT|DELETE /cms/items/{kind}/{id}`, `POST …/workflow`, `PUT …/relations`.
- Long texts may have formatting: `fields.rich` maps the field to a ProseMirror document (allowed blocks: openapi `RichView`). The server checks it and derives the plain field from it. Public detail endpoints return `rich`, `richMedia`, `richSources`; lists only the plain text.
- Large files (over 90 MB) go in parts straight to the quarantine bucket: `POST /cms/uploads` `{name, size, modified, mediaId?}` → `{id, partSize, parts, done}`; `POST /cms/uploads/{id}/parts` `{parts: [n…]}` (up to 10) → `{urls: {n: presigned PUT URL}}`; `POST /cms/uploads/{id}/complete` → the media item, queued for scan and processing. `GET /cms/uploads` lists the editor's own unfinished ones (kept 24 hours), `DELETE /cms/uploads/{id}` cancels. Without `S3_QUARANTINE_BUCKET`: 503 `uploads_unavailable`.
- An item has `rev`, the number of its state. `PUT /cms/items/{kind}/{id}` sends the `rev` it started from; over a newer state it answers 409 `stale` and writes nothing. `relations` in the same body replaces the outgoing relations (absent = unchanged). `auto: true` marks an autosave: refused for a published item, and autosaves of one editor within 10 minutes share one version (each has its own audit entry).
- Lists of the office (`/cms/items`, `/cms/trash`, `/cms/library`, `/cms/submissions`, `/cms/translations`, `/cms/audit`, `/cms/users`, `/cms/redirects`) take `page` (from 1) and `pageSize` (1–100, 50 when absent) and answer `{items, total, page, pageSize}`; `total` follows the filter. A page after the last has no items.
- `POST /cms/bulk` takes `refs` (up to 200) or `filter` (the query of `GET /cms/items`; `library` for the media library, up to 5 000 items). For a filter the server fixes the set, changes the first 200 and names the others in `rest`.
- `GET /cms/items` filters: `kind`, `workflow`, `assignee` (id, `me`, `none`), `source` (a source status, `any`, `none`), `tag`, `q` (names, main text, slug), `sort=title` (default: newest change). The answer has `counts` per kind under the same filter; a row has `assignee`, `tags`, `filled` (percent), `missingRequired` (blocks publishing) and `missingRecommended`, `detail`.
- `POST /cms/bulk` — `{refs, action, …}`: `workflow` (`to`), `assign` (`assigneeId` or null), `tags` (`add`, `remove` or `set`), `trash`, `restore`; at most 200 items. Answers `done` (with the state before), `failed` (code, message) and `undo`.
- `POST /cms/media/drop` — a file without an item (multipart, 2 GB): the type is read from its content, a media draft is created and the file queued. 422 for a type that is not allowed.
- `GET /cms/export` — CSV of the list under the same filter; `template=1` gives the header only.
- `POST /cms/import` — CSV body (5 MB, 1000 rows): a report per row (`create`, `update`, `same`, `error`); `apply=1&from=&to=` saves that part. The stage never changes from a file.
- `GET|POST /cms/views`, `DELETE /cms/views/{id}` — the editor's own saved views.
- `GET /cms/editors` — active editors and the tags in use (any editor).
- `GET /cms/search?q=&limit=` — command palette (Ctrl K): any workflow state, Azerbaijani letters and case ignored, every word must match, an exact title first; at most 20 items. `q` of `GET /cms/items` is folded the same way.
- `GET|PUT /cms/featured`, `GET /cms/audit`, `GET /cms/users`, `PUT /cms/users/{id}`, `GET /cms/submissions`, `PUT /cms/submissions/{id}`.
- Public: `POST /submissions`, `POST /contact` (Turnstile, honeypot, rate limit, consent).

Every CMS route except the sign-in answers 401 without a session; mutating routes need `X-CSRF-Token` and an allowed `Origin`. Without a database the CMS and the forms answer 503.

## M3 extended — versions and trash

- `GET /cms/items/{kind}/{id}/preview` — the item as its public page gets it, in any state, for the editor's live preview (any CMS role). Linked items that are not public stay out. The URL works only with a CMS session.
- `PUT /cms/items/{kind}/{id}` takes `incoming` next to `relations`: the relations of other items that end at this one (the author of a poem); absent = unchanged. Every item whose relations change gets a new `rev`. A new `created`, `performed` or `attributed` relation needs `sourceId`.
- `fields.image` of an item: `{mediaId, alt, caption, focus?: {x, y}, crop?: {x, y, w, h}}`, percent of the picture; only a picture of the library. Public answers carry `image` with files, author and licence once that picture is published. `GET /cms/media/{id}/thumb?w=` — the picture in any workflow state for editors.
- Translations: `GET /cms/translations?kind=&state=none|checking|ready&offset=`, `GET /cms/items/{kind}/{id}/translations`, `PUT …/translations/{en|ru} {fields, rich, status, base}` (`ready` needs `publish`; `base` = `updatedAt` the editor started from, else 409 `stale`). Public GETs take `?lang=en|ru`: ready translations replace the Azerbaijani texts field by field and the item carries `lang`.
- Site builder (`settings`): `GET /cms/site`, `GET|PUT /cms/site/{key} {value, rev}` (draft), `POST …/publish|reset {rev}`, `POST …/versions/{n}/restore {rev}`, `DELETE …/draft`, `DELETE /cms/site/{key}` (own pages), `POST …/preview {value}` (resolved blocks), `GET /cms/site-theme` (tokens, fonts, contrast pairs). Keys: `theme`, `menu`, `footer`, `topbar`, `page:<name>`, `page:s/<slug>`. A stale `rev` answers 409. Public: `GET /site` has `pages`, `GET /site/page?key=` the blocks with their cards, `/theme.css` the published theme.
- Media library: `GET /cms/library?kind=&folder=&q=&offset=` (tiles with the state of the last upload, counts, folders), `POST /cms/folders`, `PUT|DELETE /cms/folders/{id}`, `POST /cms/library/move {ids, folderId|null}`, `GET /cms/media/{id}/usage` (as main picture, inside a text, by a relation).
- `GET /cms/titles?ref=ashiq:ashiq-x&ref=…` — names of up to 200 items.
- `GET /cms/items/{kind}/{id}/team` — comments, the hour of publishing and the other editors who have the item open (asking marks the caller as present for 45 s). `POST …/comments {body, field?, quote?, parentId?}`: «@name» in the text names a colleague by the part of the e-mail before the @; `GET /cms/mentions` lists the open comments that name the caller. `PUT /cms/comments/{id} {resolved}`, `DELETE /cms/comments/{id}` (own, or super_admin).
- `PUT /cms/items/{kind}/{id}/plan {at}` (`publish`; null cancels): an approved, complete item is published at that hour, within a minute, in the name of the editor who planned it. Losing the right to publish or moving the item drops the plan.
- `GET /cms/items/{kind}/{id}/versions` — every saved state (create, save, workflow, relations, restore), newest first. The first change of an item that existed before history adds its previous state as `baseline`.
- `GET …/versions/{n}` — version n and its difference to the current item; `POST …/versions/{n}/restore` — saves its fields and editorial envelope as a new version; workflow and relations stay (`edit` right for the kind).
- `DELETE /cms/items/{kind}/{id}` now moves a draft or archived item to the trash with every relation touching it (`trash`: super_admin, science_editor).
- `GET /cms/trash`, `POST /cms/trash/{kind}/{id}/restore` (back as a draft, relations whose other end exists; a re-used id is 422), `DELETE /cms/trash/{kind}/{id}` — removes the item and its versions for good (`delete`: super_admin only).

## M3 extended — SEO, redirects, sitemap

- Item SEO travels in the editor document: `seo: {title, description, ogImage, noindex}` on `GET|PUT /cms/items/{kind}/{id}` (not sent = unchanged, all empty = removed). It overrides the per-route head of the item's page; `noindex` also adds `<meta name="robots" content="noindex">` and drops the page from the sitemap.
- `GET|POST /cms/redirects`, `DELETE /cms/redirects/{id}` — 301 manager (`seo`: super_admin, science_editor). Site paths only; chains are flattened, loops refused, `/api`, `/assets`, `/cms` cannot be redirected. A slug change adds its redirect by itself.
- `GET /cms/sitemap`, `POST /cms/sitemap/rebuild` — URL count and build time; the sitemap is cached for 10 minutes.
- Public: `GET|HEAD` of a redirected site path answers 301 (query kept); `/api` is never redirected.

## M3 extended — site settings, dashboard

- `GET|PUT /cms/settings/site` (`settings`: super_admin) — contacts, socials (known networks, https only), announcement banner (plain text, site path or https link, info/warning, optional end time), maintenance mode with a message. Login/TOTP policy, CSP, CORS, rate limits and secrets are not settings: they stay in env and code.
- `GET /cms/dashboard` (any editor) — counts by workflow and by kind; new inbox items, trash, redirects, the last 8 audit entries and the sitemap size only for roles that may see them.
- Public `GET /site` — contacts, socials, the banner while active and not expired, maintenance, and the other public settings documents (`extra`: menu, footer, topbar, home, texts). Cached 30 s.
- Maintenance: site pages answer 503 (`Retry-After`, `X-Robots-Tag: noindex`) and the SPA shows the message; `/cms`, files and `/api` stay open.

## M3 extended — menu, footer, topbar

- `GET|PUT /cms/settings/{key}` for `menu`, `footer`, `topbar` (`settings`: super_admin). Strict JSON (unknown fields refused); labels AZ required, EN/RU optional, plain text; links are site paths or https.
- `menu.sections[]`: `{id, hidden?, label?, to?, hide?: [built-in link targets], add?: [{label, to}]}`; ids of the frontend nav model override built-in sections, other ids are custom sections (need label and link). Sections not listed keep their built-in place.
- `footer`: `{about?, columns?: [{title, links}]}` replaces the built-in about text / columns; `topbar`: `{links?}` replaces the built-in links (the editors' sign-in link always stays).
- Published to the site through `GET /site` → `extra.menu|footer|topbar`.
