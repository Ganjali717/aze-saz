# Göyçə Aşıq Məktəbi Portalı — Архитектура v0.1

> Рабочее название проекта. Код и пакеты называются `goyce-portal`; видимое имя бренда хранится в одном конфиге фронтенда, чтобы его можно было поменять одной правкой.
> Источники: `docs/spec/TZ-v1.0.docx` (ТЗ), `docs/design/prototype-v2.html` (утверждённый макет).

## 1. Принципы

1. **API-first, модульный монолит.** Один бинарник Go отдаёт REST API `/api/v1`, `sitemap.xml` и собранный SPA. Микросервисы не нужны.
2. **Гексагональная структура.** `domain` (модель и правила) → `service` (use-cases, workflow, права) → `ports` (интерфейсы хранилища, поиска, файлов) → `adapters`. Домен не знает про HTTP и БД.
3. **БД — PostgreSQL 18 (ADR-0002).** Все обращения идут через интерфейсы `store`. В M1 пишем адаптер `memory` с сидом из прототипа и контрактные тесты стора, в M1.5 — адаптер `postgres` (pgx/v5, sqlc, goose), тесты те же.
4. **Ничего не выдумываем.** Неизвестное поле — `null`, UI показывает «Məlumat yoxdur — elmi redaksiya ilə doldurulacaq» (ТЗ §20.4).
5. **Факт ≠ устная традиция.** У каждой сущности и связи есть `sourceStatus` (ТЗ §14).
6. **i18n с первого дня.** Основной язык AZ; EN/RU — тот же код, позже добавляется только контент.

## 2. Компоненты

```
             ┌──────────── браузер ─────────────┐
             │ React SPA (Vite, TS, Router)     │
             └──────────────┬───────────────────┘
                            │ HTTPS (Caddy, TLS)
┌───────────────────────────▼────────────────────────────────┐
│ goyce-api (Go)                                             │
│  httpapi: public API · CMS API · auth · SEO meta/sitemap   │
│  service: catalog · search · workflow · rights · audit     │
│  ports:   Store · SearchIndex · FileStore · Sessions       │
│  adapters: memory (M1) │ postgres (M1.5) │ files: local│r2 │
└───────┬──────────────────────────┬─────────────────────────┘
        │                          │
   PostgreSQL 18 (ADR-0002)  Cloudflare R2 (§8): goyce-masters (оригиналы),
   + карантин на VPS         goyce-public → cdn., goyce-protected → Worker media.
```

## 3. Структура репозитория

```
goyce-portal/
  AGENTS.md            роли, границы папок, ветки, формат отчёта
  backend/                                       — Developer
    cmd/api/main.go
    internal/
      config/            env-конфиг
      domain/            сущности, enum-статусы, ошибки
      service/           catalog, search, workflow, rights, audit, submissions
      store/             интерфейсы (ports)
      store/memory/      in-memory адаптер
      store/storetest/   контрактные тесты стора, общие для memory и postgres
      store/postgres/    (позже)
      seed/              сид из прототипа: JSON + go:embed
      search/            AZ-текст (NFC, регистр, алфавит, slug, Fold) и сервис поиска
      files/             FileStore (local сейчас, S3 потом)
      auth/              пароли (bcrypt), сессии, роли
      httpapi/           router.go, middleware.go, respond.go + файл на ресурс (ashiq.go, hava.go, …)
      seo/               мета-теги для маршрутов, sitemap.xml, JSON-LD
    migrations/0001_init.sql   черновик схемы под Postgres
  frontend/src/                                  — Developer
    app/                 App.tsx, routes.tsx, providers.tsx
    features/<домен>/    api.ts, hooks, components
    components/ui/, components/layout/
    pages/               тонкие страницы, только сборка из features
    api/                 общий HTTP-клиент
    lib/                 azNormalize.ts и др.
    i18n/                az.ts (основной), en.ts, ru.ts
    styles/              tokens.css (:root), fonts.css, global.css
    config/brand.ts      имя бренда и siteUrl
  testdata/az/         общие тест-векторы AZ-текста для Go и фронта
  assets/              saz.webp (из прототипа; во фронте через alias @assets)
  scripts/             dev-api.sh, dev-web.sh — запуск для разработки
  docker-compose.yml   только для локальной разработки (api + web), `make dev`
  infra/                                         — Infra
                       прод: docker-compose, Caddyfile, скрипты сервера, бэкапы
  docs/
    ARCHITECTURE.md, SECURITY.md, adr/
    api/                 ENDPOINTS.md (инвентарь API), openapi.yaml (контракт, обновляется в PR с эндпоинтами)
    agents/              DEVELOPER.md, INFRA.md — брифы агентов
    spec/                TZ-v1.0.docx, TZ-v1.0.txt
    design/              prototype-v2.html
    infra/               PLAN.md и runbook — Infra
  .github/             workflows/ (ci, security — Developer; deploy* — Infra),
                       dependabot.yml, CODEOWNERS, pull_request_template.md
  Makefile, .nvmrc, .editorconfig, .env.example
```

Два compose-файла с разными задачами: корневой `docker-compose.yml` поднимает окружение разработчика (Go с перезапуском, Vite dev server), прод-стек описывает Infra в `infra/` (§11).

## 4. Модель данных

Общий «конверт» у всех контентных сущностей (`Editorial`):

| Поле | Значения |
|---|---|
| `workflow` | `draft` → `in_edit` → `in_review` → `approved` → `published`; плюс `archived` |
| `sourceStatus` | `confirmed` · `checking` · `oral` · `disputed` |
| `rights` | `open` · `portal_only` · `abstract_open` (метаданные и xülasə публичны, полный текст — нет) · `restricted` · `pending` · `unknown` · `biblio_only` |
| `isSample` | `true` у данных-образцов из прототипа: в UI бейдж «Nümunə» |
| `sourceIds[]`, `editorNote`, `createdBy`, `updatedBy`, `updatedAt` | |

Сущности (ТЗ §13, ТЗ v2): `Ashiq` (`displayName` «Aşıq X», `name` «X», `sortKey`, `letter`), `Hava`, `Poem` (включая дастаны: `isEpic`, `chapters`), `Publication` (метаданные по типу в `meta`), `MediaAsset` (ключи объектов в R2 — только во внутренней модели, §8), `Notation`, `Place` (иерархия `parentId` + `level`: `mahal` → `rayon` → `kend`; уровень может отсутствовать, цепочка его пропускает; историческое и современное имя, `mapX/mapY` для схемы), `Instrument` (каталог «Aşıq alətləri»: части, строй, изображения), `Page` (`section`: `goyce`, `haqqinda`), `GlossaryTerm`, `Source`, `News`, `Lesson`, `ArchiveItem`, `User`, `AuditEntry`, `Submission`, `FeaturedSlots` (ручной выбор для главной).

**Справочники** вместо зашитых enum'ов: `taxonomies(kind, slug, label{az,en,ru}, order, isOther)` для `poem_genre`, `pub_type`, `archive_type`, `news_category`, `media_type`, `lesson_category`. В каждом есть «Digər» (`isOther=true`, всегда последним). `/meta` отдаёт их клиенту.

Тексты стихов хранятся в четырёх слоях: `original`, `transcription`, `normalized`, `published`, плюс `variants[]` по источникам (ТЗ §6).

**Связи** — одна типизированная таблица `relations(from_kind, from_id, to_kind, to_id, type, source_id, status, note)`:

| type | от → к |
|---|---|
| `teacher_of`, `family_of` | ashiq → ashiq |
| `created` / `performed` / `attributed` | ashiq → hava (три **разных** отношения, ТЗ §4.2) |
| `author_of` | ashiq → poem |
| `sung_to` | poem → hava |
| `participant` | ashiq → media |
| `recording_of` | media → hava (вариант исполнения) |
| `about` | publication → ashiq/hava/poem |
| `located_in` | ashiq/archive → place |
| `plays` | ashiq → instrument |
| `played_on` | hava/media → instrument («ifa edildiyi alət») |

Связь со статусом `oral` в графе рисуется пунктиром (как в прототипе).

## 5. Workflow и права

| Роль | Создать/править | → `in_review` | → `approved` / `published` | Медиа-метаданные | Пользователи/настройки |
|---|---|---|---|---|---|
| super_admin | ✓ | ✓ | ✓ | ✓ | ✓ |
| science_editor | ✓ | ✓ | ✓ | ✓ | — |
| content_editor | ✓ | ✓ | — | — | — |
| media_archivist | только media/archive | ✓ | — | ✓ | — |
| expert | только предложения правок | — | — | — | — |

**Гарды публикации (на сервере, ТЗ §20.7):** в `published` нельзя перевести, если нет `sourceIds` или `rights` равен `unknown`/`pending`. Для медиа ещё нужен файл `web`. Каждый переход пишется в append-only `audit`.

Публичный API отдаёт только `published`. Публичные заявки (`Submission`) никогда не публикуются автоматически.

## 6. API (v1, черновик)

Публичная часть: `GET /home`, `/ashiqs`, `/ashiqs/{slug}` (с раскрытыми связями), `/lineage`, `/havas`, `/havas/{slug}`, `/poems`, `/poems/{slug}`, `/publications`, `/publications/{slug}`, `/media`, `/media/{slug}`, `/media/{slug}/stream` и `/media/{slug}/download` (проверка прав, ответ — подписанный URL Worker'а, не байты, §8), `/places`, `/news`, `/news/{slug}`, `/lessons`, `/archive`, `/search?q=&type=`, `/meta` (enum'ы и подписи); `POST /submissions`, `POST /corrections`, `POST /contact`.

Авторизация: `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`.

CMS (нужна сессия и роль): `GET/POST /cms/{kind}`, `GET/PUT /cms/{kind}/{id}`, `POST /cms/{kind}/{id}/transition`, `GET/POST /cms/relations`, `GET /cms/audit`, `GET/PATCH /cms/submissions`, `GET/POST /cms/users` (только super_admin), `POST /cms/files` (загрузка с проверкой MIME, размера и расширения).

Публичная часть M1 — 41 маршрут; полный инвентарь — `docs/api/ENDPOINTS.md`, контракт с типами — `docs/api/openapi.yaml` (тест сверяет его с роутером и с реальными ответами).

Списки возвращают `{ items, total, facets, nextCursor }` и принимают `limit` и непрозрачный `cursor`: keyset-пагинация по `(sort_key, id)`, без `offset`. Фасет не учитывает собственный фильтр. Ошибки — `{ error: { code, message } }`. Публичные GET отдают `ETag` и `Cache-Control: public, max-age=60, stale-while-revalidate=300`, ошибки — `no-store`. Неизвестный или повторённый query-параметр — 400. У каждого запроса `X-Request-ID`, он же в логах.

## 7. Поиск и азербайджанский текст

**Правила текста** — одна реализация в `backend/internal/search`, общие тест-векторы с фронтом в `testdata/az/*.json`:
- Unicode NFC на входе (API, CMS, поиск, сид);
- регистр по азербайджанским правилам: i ↔ İ, ı ↔ I (`x/text/cases` + `language.Azerbaijani`; на фронте `toLocaleUpperCase('az')`, `<html lang="az">`);
- порядок — таблица алфавита из 32 букв `A B C Ç D E Ə F G Ğ H X I İ J K Q L M N O Ö P R S Ş T U Ü V Y Z`, не locale и не collation БД; ключ сортировки `sortKey` вычисляется в Go (в M1.5 хранится колонкой);
- ашуги сортируются и группируются по букве `name`, без титула «Aşıq»;
- нормализация для поиска (`Fold`): нижний регистр, `ə→e, ı→i, ö→o, ü→u, ş→s, ç→c, ğ→g`; поиск идёт и по `altNames`;
- slug — та же транслитерация, всё, кроме `[a-z0-9]`, — дефис.

**Глобальный поиск** (`/search`, ТЗ v2): категории `ashiq`, `hava`, `sheir`, `kitab`, `meqale`, `muhit`, `yer`; `media` и `ders` — только в «Hamısı». məqalə = Məqalə, Konfrans materialı; kitab = все остальные типы публикаций (Kitab, Monoqrafiya, Dissertasiya, Arxiv mənbəsi, Biblioqrafik qeyd, «Digər» и будущие), так что ни одна публикация не выпадает из категорий; mühit = страницы `section=goyce`. Внутри группы: точное совпадение названия, затем начало названия, затем начало слова, затем остальное. Второй слой rate limit (после Cloudflare) — на сервере.

В Postgres (M1.5) — колонка `search_norm` с GIN-индексом `gin_trgm_ops`; значение вычисляет Go при записи (ADR-0002). При росте архива — Meilisearch за тем же портом.

## 8. Медиа

**Почему не с VPS.** Раздача видео и больших файлов с сервера через CDN Cloudflare на тарифе Free нарушает их Service-Specific Terms (CDN). Поэтому медиафайлы хранятся и раздаются из Cloudflare R2, а VPS держит только БД, карантин и временные файлы перекодирования.

**Хранилище** (SECURITY.md ред. 2 §4):

| Бакет | Что лежит | Как отдаётся |
|---|---|---|
| `goyce-masters` | архивные оригиналы (ТЗ §8) | наружу никогда; бэкап в B2 (Infra) |
| `goyce-public` | веб-версии с `rights=open` | `cdn.goycheashig.az` из кэша на краю, без токена |
| `goyce-protected` | веб-версии с `rights=portal_only` | Worker на `media.goycheashig.az`, только с HMAC-токеном от API |

`restricted` публичных копий не имеет: редактор получает presigned URL R2 на 5 минут из CMS API после входа и RBAC, мимо CDN и VPS; каждая выдача пишется в аудит. Смена `rights` — перенос объекта между бакетами и purge старого URL. Ключи объектов — хэш содержимого. Для staging — отдельные бакеты. Порт `FileStore` в Go: реализация `local` (разработка) и `r2` (S3 API).

**Подпись для `portal_only`** — контракт `goyce-media-v1` в `docs/infra/media-url-signing.md`: токен в **пути**, не в query (`/v1/<depth>/<exp>/<rights>/<sig>/<key>`), чтобы относительные пути HLS-плейлистов наследовали подпись; срок ≤ 15 минут; Worker отклоняет `rights` ≠ `portal_only`. Go-реализация проходит общий тест-вектор `infra/cloudflare/worker/test/vectors/media-url-v1.json` (M3.5).

Права решает только Go API: `open` — ссылка на `cdn.`; `portal_only` — подписанный путь на `media.`, без скачивания; `abstract_open`, `restricted`, `pending`, `unknown`, `biblio_only` — публичной ссылки на файл нет. PDF при скачивании — `Content-Disposition: attachment`. Ссылки на `goyce-masters` в публичный API не попадают. Права, при которых файл отдаётся, — явный allow-list в коде (`open`, `portal_only`), всё прочее запрещено по умолчанию.

**Логи.** api не пишет в логи подписанные и presigned URL: обёртка slog (`httpapi.WithRedaction`) маскирует сегмент подписи `goyce-media-v1` и значения всех `X-Amz-*` в сообщении и во всех атрибутах, включая ошибки.

**Загрузка и обработка (этап M3.5).** Пайплайн: карантин на VPS → проверки → перекодирование → R2.

- Проверки: allowlist типов, magic bytes (а не расширение), лимиты размера, `qpdf --check` для PDF; ClamAV по требованию — только для файлов, которые хранятся без перекодирования (PDF, документы, архивные оригиналы). Карантин — отдельный том `QUARANTINE_DIR`.
- Перекодирование — фоновая очередь, `nice`, одна задача за раз:
  - аудио — AAC 128k в `.m4a` с `faststart`, плюс `peaks.json` для waveform;
  - видео — HLS 480p и 720p, сегменты по 6 с;
  - изображения — AVIF и WebP 320/640/1280 px, EXIF удаляется.
- После успешной обработки оригинал уходит в `goyce-masters`, веб-версии — в `goyce-public` или `goyce-protected` по `rights` (для `restricted` веб-версий нет), временные файлы удаляются.

До M3.5 используется локальный `FileStore` и демо-плеер.

## 9. SEO

SPA сам по себе SEO не даёт, поэтому Go при отдаче `index.html` подставляет `<title>`, `meta description`, OG-теги и JSON-LD (`Person`, `MusicComposition`, `CreativeWork`, `Book`/`ScholarlyArticle`) по маршруту. Плюс `sitemap.xml` и `robots.txt`. Маршруты — чистые URL (`/ashiq/{slug}`, `/hava/goyce-gulu`), без hash-роутинга.

## 10. Безопасность

HTTPS через Caddy. Пароли — bcrypt. Сессия в HttpOnly + Secure + SameSite=Strict cookie, плюс заголовок `X-Requested-With` для мутаций. Rate-limit на логин и публичные формы, CSP. TOTP для admin — фаза 5. Входные данные валидируются на сервере.

## 11. Развёртывание (позже)

Одна VM: `docker compose` с сервисами `caddy`, `api`, `postgres`, `worker` (перекодирование); медиа — в Cloudflare R2 (§8). Детали — в `docs/infra/PLAN.md`. Бэкапы через restic: БД (pg_dump ежедневно) и медиа уходят на внешнее хранилище; восстановление документировано и проверено (ТЗ §20.9). CI: lint, тесты, сборка образа.

## 12. Открытые вопросы

- Хостинг: нужно ли размещать данные в Азербайджане (требования владельца или госструктуры)?
- Окончательное имя бренда (домен решён: goycheashig.az, staging — staging.goycheashig.az).
- Объём медиаархива (влияет на хранилище и CDN).
- Нужна ли публичная регистрация пользователей в v1 (по ТЗ — нет).

## 13. Производительность

- **Frontend:** разбиение кода по маршрутам, CMS — отдельный бандл, `hls.js` подгружается лениво. Бюджет: initial JS ≤ 180 KB gzip. Lighthouse CI (mobile): LCP < 2.5 с, CLS < 0.1, INP < 200 мс.
- **API:** `ETag` и `Cache-Control` на публичных GET (край Cloudflare кэширует их, правила — у Infra); p95 < 100 мс на origin; keyset-пагинация для списков.
- **Нагрузка:** перед запуском k6-тест на staging (200 VU, Infra I5), p95 — в мониторинге.
