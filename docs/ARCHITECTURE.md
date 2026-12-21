# Göyçə Aşıq Məktəbi Portalı — Архитектура v0.1

> Рабочее название проекта. Код и пакеты называются `goyce-portal`; видимое имя бренда хранится в одном конфиге фронтенда, чтобы его можно было поменять одной правкой.
> Источники: `docs/spec/TZ-v1.0.docx` (ТЗ), `docs/design/prototype-v2.html` (утверждённый макет).

## 1. Принципы

1. **API-first, модульный монолит.** Один бинарник Go отдаёт REST API `/api/v1`, `sitemap.xml` и собранный SPA. Микросервисы не нужны.
2. **Гексагональная структура.** `domain` (модель и правила) → `service` (use-cases, workflow, права) → `ports` (интерфейсы хранилища, поиска, файлов) → `adapters`. Домен не знает про HTTP и БД.
3. **БД пока не выбрана.** Все обращения идут через интерфейсы `store`. Сейчас пишем адаптер `memory` с сидом из прототипа. Рекомендация — PostgreSQL 16 (ADR-0002). Схему SQL ведём как черновик в `backend/migrations/`.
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
│  adapters: memory (сейчас) │ postgres (потом) │ s3/minio   │
└───────┬──────────────────────────┬─────────────────────────┘
        │                          │
   PostgreSQL (ADR-0002)     S3-совместимое хранилище: оригинал + веб-копия
                             (ffmpeg-воркер — фаза 3)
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
      store/postgres/    (позже)
      seed/              сид из прототипа: JSON + go:embed
      search/            нормализация AZ, ранжирование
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
| `rights` | `open` · `portal_only` · `restricted` · `pending` · `unknown` · `biblio_only` |
| `sourceIds[]`, `editorNote`, `createdBy`, `updatedBy`, `updatedAt` | |

Сущности (ТЗ §13): `Ashiq`, `Hava`, `Poem` (включая дастаны: `isEpic`, `chapters`), `Publication` (метаданные по типу в `meta`), `MediaAsset` (`original` — только во внутреннем доступе, `web` — для проигрывания), `Notation`, `Place` (историческое и современное имя, координаты опционально, `mapX/mapY` для схемы), `Source`, `News`, `Lesson`, `ArchiveItem`, `User`, `AuditEntry`, `Submission`.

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

Публичная часть: `GET /home`, `/ashiqs`, `/ashiqs/{slug}` (с раскрытыми связями), `/lineage`, `/havas`, `/havas/{slug}`, `/poems`, `/poems/{slug}`, `/publications`, `/publications/{slug}`, `/media`, `/media/{slug}`, `/media/{slug}/stream` (Range, проверка прав), `/places`, `/news`, `/news/{slug}`, `/lessons`, `/archive`, `/search?q=&type=`, `/meta` (enum'ы и подписи); `POST /submissions`, `POST /corrections`, `POST /contact`.

Авторизация: `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`.

CMS (нужна сессия и роль): `GET/POST /cms/{kind}`, `GET/PUT /cms/{kind}/{id}`, `POST /cms/{kind}/{id}/transition`, `GET/POST /cms/relations`, `GET /cms/audit`, `GET/PATCH /cms/submissions`, `GET/POST /cms/users` (только super_admin), `POST /cms/files` (загрузка с проверкой MIME, размера и расширения).

Списки возвращают `{ items, total, facets }` и принимают `limit`/`offset`. Ошибки — `{ error: { code, message } }`.

## 7. Поиск

v1 — сервис `search` поверх порта `SearchIndex`. Нормализация AZ: `ə→e, ı→i, İ→i, ö→o, ü→u, ş→s, ç→c, ğ→g`, нижний регистр, плюс альтернативные написания из `altNames`. В Postgres это колонка `search_norm` + `pg_trgm` + FTS. При росте архива — Meilisearch за тем же портом.

## 8. Медиа

Хранилище S3-совместимое (MinIO на той же VM или R2/Hetzner Object Storage). Оригинал лежит отдельно от веб-копии (ТЗ §8): аудио — AAC/MP3, видео — MP4/H.264. Стриминг идёт через API с поддержкой HTTP Range и проверкой прав: `restricted` — только CMS, `portal_only` — без кнопки скачивания и без прямой ссылки. До фазы 3 используется локальный `FileStore` и демо-плеер.

## 9. SEO

SPA сам по себе SEO не даёт, поэтому Go при отдаче `index.html` подставляет `<title>`, `meta description`, OG-теги и JSON-LD (`Person`, `MusicComposition`, `CreativeWork`, `Book`/`ScholarlyArticle`) по маршруту. Плюс `sitemap.xml` и `robots.txt`. Маршруты — чистые URL (`/ashiq/{slug}`, `/hava/goyce-gulu`), без hash-роутинга.

## 10. Безопасность

HTTPS через Caddy. Пароли — bcrypt. Сессия в HttpOnly + Secure + SameSite=Strict cookie, плюс заголовок `X-Requested-With` для мутаций. Rate-limit на логин и публичные формы, CSP. TOTP для admin — фаза 5. Входные данные валидируются на сервере.

## 11. Развёртывание (позже)

Одна VM: `docker compose` с сервисами `caddy`, `api`, `postgres`, `minio`, `worker`. Бэкапы через restic: БД (pg_dump ежедневно) и медиа уходят на внешнее хранилище; восстановление документировано и проверено (ТЗ §20.9). CI: lint, тесты, сборка образа.

## 12. Открытые вопросы

- Выбор БД (ADR-0002) — по умолчанию Postgres.
- Хостинг: нужно ли размещать данные в Азербайджане (требования владельца или госструктуры)?
- Окончательное имя и домен.
- Объём медиаархива (влияет на хранилище и CDN).
- Нужна ли публичная регистрация пользователей в v1 (по ТЗ — нет).
