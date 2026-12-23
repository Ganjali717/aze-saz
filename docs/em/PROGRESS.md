# Progress (autonomous mode, EM order 2026-12-21)

Developer appends 3–5 lines after each merge. Decisions marked «[Dev, ждёт EM]» are in DECISIONS.md.

## M2.2 — главная (PR #26, merged)

- Главная из `/home`: hero (ТЗ v2), поиск + «Tez axtarış» из данных, «İrsin qatları» со счётчиками, «Saz necə qurulub?» из `/instruments/saz`, seçilmiş aşıqlar, həftənin havası, home_havas, kitabxana, media, xəbərlər, «Material təqdim et».
- Общий стандарт карточки, скелетоны, скрытие пустых слотов, ошибка с повтором; maskable-иконка 512.
- Бюджеты: initial JS 73.4 KB gz; CLS 0.0006; LCP 2.0 с (390 px, slow 4G, CPU ×4).
- [Dev, ждёт EM]: порядок блоков, панель хавы недели над сеткой из 6, точки сааза из прототипа, затемнённые бейджи, preload картинки hero.

## M2.3 — aşıqlar (PR #27, merged)

- Каталог `/ashiqlar`: AZ-порядок из API, алфавит, фасеты в URL, «Daha çox» по курсору, вид «Dövrlər». Профиль с вкладками, хавы разделены по типу связи, sticky колонка фактов. Ustad-şagird дерево, Aşıq alətləri.
- Общие блоки каталога (`features/catalog`, `Tabs`, `PageHead`); e2e главная → ашыг → хавы.
- Бюджеты: initial JS 80.3 KB gz; LCP 1.6–1.9 с (390, slow 4G, CPU ×4); CLS ≤ 0.033.
- [Dev, ждёт EM]: дерево вместо SVG-графа, «Daha çox» вместо бесконечной прокрутки, чанк `shared` + prefetch данных маршрута.

## M2.4 — havalar və şeirlər (PR #29, merged)

- `/havalar`: карточки и таблица паспортов (`?view=passport`); `/hava/:slug`: паспорт с вкладками, плеер-заглушка, prev/next. `/notlar`.
- `/seirler` с видом по темам; `/seir/:slug` со слоями текста (только существующие) и фактами. e2e главная → ашыг → хава.
- Бюджеты: initial JS 81.8 KB gz; LCP 1.7–1.8 с (390, throttled); CLS 0.
- [Dev, ждёт EM]: таблица паспортов, порядок слоёв, подписи фасетов из `limit=100`. Записана будущая задача M1.6 (импорт research).

## M2.5 — разделы (PR #30, merged)

- Kitabxana, media, rəqəmsal arxiv (списки и детали), Göyçə (6 подразделов, дерево mahal → rayon → kənd, карта «Tezliklə»), `/yer/:slug`, Tədris, Xəbərlər, Haqqında (6 страниц).
- `SimpleCatalog`, `DetailState`; prefetch всех детальных и текстовых страниц; исправлен `NamedRef` (`title`).
- Бюджеты: initial JS 83.8 KB gz; LCP 1.65–1.75 с (390, throttled); CLS 0.
- [Dev, ждёт EM]: формы təqdim / əlaqə не сделаны (стоп-условие по безопасности), сопоставление URL со slug страниц.

## M2.6 — поиск, ошибки, SEO (PR #31, merged)

- `/axtaris`: 7 категорий + media/ders, счётчики, подсветка через `lib/azNormalize.ts` (общие `testdata/az`), пусто, 429. 404 и 500 (`ErrorBoundary`).
- SEO: title, description, canonical, OG и JSON-LD (Person, MusicComposition) через `PageHead`; Go отдаёт `robots.txt` (индексация только в production) и `sitemap.xml`.
- Бюджеты: initial JS 85.5 KB gz; LCP поиска 1.8 с (390, throttled); CLS 0.
- [Dev, ждёт EM]: SEO на клиенте до M4, `X-Robots-Tag` оставлен Infra, текст подсказки поиска («nəzərə alınmır»).

## M1.5 — PostgreSQL (PR #34, merged; PR #32 closed)

- PostgreSQL 18: goose-схема `items` + `item_fields` + типизированные таблицы (CASCADE), адаптер на sqlc/pgx, общий `store/derive`. Команды `api serve | migrate up/down/status | seed`. Dev: migrate → seed → serve, `make test-pg`.
- Тесты на живом Postgres: контракт storetest, item_fields = derive, каскадное удаление, идемпотентный load, `goyce_app` без DDL, паритет API с memory. CI-задание `postgres` с `sqlc diff` (sha256-пин).
- PR #32 закрыт: GitGuardian поймал фейковые DSN в тестах. Ветка пересобрана без них в истории (#34).
- [Dev, ждёт EM]: fallback на память без `DATABASE_URL` в dev/staging, `seed` под `goyce_app`, trust-аутентификация у Postgres в CI.
- Следующее: M1.6 — импорт research-пакетов (задача EM от 2026-12-21).

## M2.7 — тексты интерфейса = прототип v2, футер (PR #39, merged)

- Шапки разделов, плейсхолдеры, подписи и карточки приведены к прототипу. Топбар, футер, подпись «Developed by Ganjali Imanov» (курсив, имя `#d9b36a`, тест контраста). Фокусная рамка только через `:focus-visible`.
- CI-тест строк прототипа: 697 строк, 360 исключений с причиной; если строка появилась в коде, тест требует удалить её исключение.
- SECURITY.md §5a — требования к формам M3. В тестах DSN только с `***`. Issue #38 — эндпоинт имён для фасетов (M4).
- Шапка будет переделана в M2.7.1 по новым указаниям EM (одна строка, оверлей поиска, бренд «Göyçə Aşıq Məktəbi»).

## M1.6 — импорт research-пакетов (PR #41, merged)

- `api import` (dev/staging) загружает пакеты как черновики: 42 ашыга, 132 места, 23 хавы, 640 публикаций, 136 источников, 27 изображений, 2 страницы Göyçə, 825 связей. `_research` → `editor_note`; кандидаты и дубликаты в базу не попадают.
- Миграция 00002: координаты и альтернативные названия мест, строй/форма/регион хав, факты и списки страниц, вид `image` и `GET /images`.
- dev/staging показывают черновики с бейджем «Yoxlanılır» (`store.WithPreview`), production — нет. Импорт запускается при старте dev-стека и дважды в CI.
- [Dev, ждёт EM]: расширения модели, URL Commons, `img-src` для Infra (правка SECURITY.md заблокирована), сохранение slug.

## M2.7.1 — шапка = прототип v2 (PR #42, merged)

- Одна строка: логотип «Göyçə Aşıq Məktəbi», 9 пунктов (у «Haqqında» без ▼), круглые кнопки «Axtarış (Ctrl+K)» и «Redaktor girişi» → `/cms/login`; ниже 1240 px — бургер. Поиск — оверлей (Ctrl+K, «/», ESC, фокус-ловушка, Hamısı + 7).
- Бренд по исправлению EM: название из ТЗ v2 — только в топбаре; тесты, что строки бренда живут только в `brand.ts`. Скриншоты в PR: прототип и портал рядом на 1440/1280/1024/390.

## M2.8 — раздел Göyçə на реальных данных (PR #43, merged)

- «Ümumi məlumat», «Aşıq məclisləri» — факты со сносками и раскрывающимися списками. «Rayonlar» — 5 районов, сёла с числом ашыгов. `/yer/{slug}` — названия, координаты, связанные ашыги. «Mədəni mühit» — 23 хавы Göyçə. «Tarixi fotoşəkillər» — галерея Commons с автором и лицензией.

## M3 — вход, CMS, формы (PR —, в работе)

- **Бэкенд:**
  - argon2id + обязательный TOTP, сессии на сервере, CSRF, блокировка по аккаунту и IP, `api user create|set-password|reset-totp|list`;
  - CMS API: список всех статусов, элемент, сохранение, workflow, связи, featured, аудит с diff, пользователи, входящие;
  - формы `POST /submissions` и `/contact`.
- **Фронтенд:**
  - `/cms` по прототипу (отдельный lazy-чанк): вход, «Materiallar» с KPI и workflow, редактор, «Moderasiya», «Audit tarixçəsi», «İstifadəçilər», «Ayarlar»;
  - формы «Material təqdim et» и «Əlaqə» с Turnstile.
- **Тесты безопасности в CI:**
  - вход без TOTP, повтор кода, брутфорс → 429;
  - матрица роль × маршрут (401/403);
  - CSRF и Origin;
  - черновики не видны на production-конфиге;
  - формы: Turnstile, honeypot, согласие, лимиты, rate limit;
  - в логах нет секретов;
  - PG-тесты полного пути и журнала только на дописывание.
- **Windows:** `scripts/dev-env.ps1` и CI-джоба на `windows-latest`.

## M3 — вход, CMS, формы (PR #46, merged; #45 закрыт)

- Слито в main `50208ab`. #45 закрыт: GitGuardian нашёл тестовые литералы. История пересобрана, тесты сами генерируют пароли.
- Чистый clone → `dev-env` → `docker compose up` проверен после мержа: API, сайт, CMS (401 без сессии), форма «Əlaqə» → 202.

## M3.5 — медиа-пайплайн (PR #47, merged `15a45a2`)

- SeaweedFS в dev, S3-клиент с контрактным тестом (CI `s3-contract`), карантин → magic bytes → ffmpeg (AAC + пики, HLS 480/720, AVIF/WebP) → бакет по правам. Подпись `goyce-media-v1` по тест-векторам Worker'а, presign 5 мин для restricted из CMS.
- Плееры: аудио с волной (слайдер, стрелки), видео HLS (нативно или hls.js light). Атрибуция (лицензия, автор, источник) в карточке медиа.
- Демо: 3 файла Commons со свободной лицензией + синтетические «Nümunə» для 12 seed-материалов, через тот же пайплайн при старте dev-стека.

## M4 — per-route head (PR #48, merged `4367a4e`)

- `WEB_DIR`: API отдаёт собранный SPA. Для каждого маршрута свои `<title>`, description, Open Graph, canonical и `noindex` (поиск, CMS). Чанк маршрута, его импорты и CSS — modulepreload из `.vite/manifest.json`.
- Preload героя только на `/`. Неизвестный slug → настоящий 404. `.vite/` и dotfiles не отдаются.
- Заголовки разделов берутся из `dist/head.json` (Vite пишет его из `az.ts`), строки UI не дублируются в Go.

## M2.9 — адаптивность + e2e на продакшен-пути (PR #49, merged `decc437`)

- 320–3840 px, zoom 200/400 %, касания ≥44 px, фильтры в drawer, таблицы, safe areas, CMS, печать; субсеты шрифтов для азербайджанского.
- CI `e2e`: API отдаёт dist → Playwright на всех ширинах + axe + Lighthouse mobile. Порог performance 0.9 не менялся.
- Найдено и исправлено прогоном:
  - CSS входа подключался второй раз после CSS страницы (каскад);
  - кольца героя вынесены из ссылки, попиксельно без изменений;
  - gzip в `internal/web`;
  - `content-visibility: auto` для блоков главной ниже первого экрана;
  - `Route.Fonts` — preload шрифтов заголовка героя только на `/`.
- Lighthouse локально (3 прогона): главная 97–98, список ашыгов 89/90/95 (медиана 90, впритык), профиль 94–95, хава 94–96; accessibility 100; CLS 0. Playwright 366/366.

## Решения EM 2026-12-22 (PR #51, merged `0494e42`)

- `docker compose up` = продакшен-путь на :8080, Vite — профиль `dev`. README «Demo on Windows».
- Seed-ашыги → «Nümunə aşıq 1…9»; тест: ни одна запись `isSample` не связана с реальным ашыгом.

## A1 — версии и корзина (PR #52, merged `4ff831e`)

- Версии с diff к текущему и восстановлением; корзина с восстановлением связей; удаление навсегда — только super_admin.

## A2 — SEO, 301, sitemap (PR #53, merged `c1655cb`)

- SEO-поля материала (title, description, og-image, noindex) с превью сниппета; редирект при смене slug; менеджер 301; пересборка sitemap.

## A3 — настройки сайта и дашборд (PR #54, merged `27958ea`)

- Контакты, соцсети, баннер-объявление, режим обслуживания (503 для страниц, CMS открыта); дашборд «Panel» — стартовая страница CMS.

## A4 — меню, мега-меню, футер, топбар (PR #55, merged `07713d8`)

- Редактор «Menyu, futer, topbar»: порядок, скрытие, переименование AZ/EN/RU, ссылки мега-меню, свои разделы; колонки футера; ссылки топбара.

## M4.1 — экономия памяти (PR #56, merged `5581134`)

Замеры локально (`docker stats`, MiB; песочница 2 vCPU). В CI джоба `memory` повторяет их после прогрева и после 10 минут k6.

| сервис | бюджет idle / пик | idle | пик: перекодирование 720p, 2 мин | пик: k6, 20 VU | после k6 |
|---|---|---|---|---|---|
| api (Go + сайт) | 120 / 300 | 14–96 | 52 | 27 | 21 |
| postgres | 256 / 400 | 56 | 56 | 96 | 93 ¹ |
| s3 (SeaweedFS) | 150 / 250 | 63–110 | 115 | 112 | 110 |
| media-worker | 0 / 600 | 1 ² | 188 | 53–67 | 1 |
| **весь стек** | ≤ 700 idle | 233–285 | | | |

¹ `shared_buffers` заполняется и так остаётся. Поэтому в CI idle меряется после прогрева, как в задании.
² В простое в контейнере только shell: Go-воркер `--drain` запускается, пока есть задачи, и завершается вместе с ffmpeg.

- Браузер: 50 переходов внутри SPA с открытием аудио- и HLS-плеера → рост JS heap +0,8…+1,7 MB (порог 20 MB; Playwright `e2e/memory.pw.ts`, в CI).
- Сделано:
  - образ API собирается заранее, `go build` больше не идёт в контейнере;
  - `GOMEMLIMIT` 250 MiB;
  - пул pgx 10 (уже был);
  - потоковая загрузка (уже была);
  - волна аудио через временный файл, а не 57 MB в RAM;
  - ffmpeg `-threads 2`, отдельный контейнер `media-worker`, ровно одна задача, очередь в Postgres;
  - `media demo/ingest` только ставят в очередь;
  - лимиты кэшей (redirects ≤ 5000);
  - Postgres с настройками из задания;
  - `mem_limit`/`cpus`/healthcheck/`restart` у всех сервисов;
  - ClamAV — профиль `scan`;
  - TanStack `gcTime` 5 мин;
  - `content-visibility` у карточек длинных списков.
- k6, 200 VU × 1 мин, локально (2 vCPU, k6 на той же машине):
  - без кэша — p95 7 с;
  - LRU-микрокэш (30 с, ≤ 512 записей / 8 MB) для публичного API и страниц сайта — p95 3,3 с;
  - плюс объединение одновременных промахов по одному ключу — **p95 191 мс, 978 req/s, 0 ошибок**.
- Первый CI-прогон джобы `memory` поймал:
  - api 153 MiB и воркер 159 MiB в простое: файлы демо писались в контейнере API, воркер был резидентным;
  - p95 10,8 с на 200 VU.

  Оба исправлены (демо и воркер → контейнер `media-worker` в режиме drain; микрокэш; api `cpus: 2`).

CI-джоба `memory` (свежая база, после прогрева и опустошения очереди демо-медиа), MiB:

| сервис | бюджет idle / пик | idle | пик k6 10 мин (20 VU) | после |
|---|---|---|---|---|
| api | 120 / 300 | 11 | 15 | 13 |
| postgres | 256 / 400 | 58 | 75 | 73 |
| s3 | 150 / 250 | 51 | 52 | 51 |
| media-worker | 0 / 600 | 1,5 | 68 | 1,5 |
| стек | ≤ 700 idle | 122 | | |

200 VU × 1 мин: p95 17 мс, 0 ошибок.

## CI — экономия (PR #58, merged `da771b2`)

- На каждом PR — лёгкий набор: Playwright 375/1024/1440 вместо всех ширин, без memory, Lighthouse и Windows. PR только с docs/*.md запускает только Security.
- Тяжёлые проверки — по метке `full`, раз в сутки и вручную. Кэш браузеров Playwright.
## Решения EM по M4.1 (PR #59, merged `b4d8a14`)

- Микрокэш: сброс публичных кэшей и sitemap после каждого успешного изменения в CMS; не кэшируются сессия, Set-Cookie, private, черновики, restricted, /api/v1/cms/*; ключ — путь, query, gzip и язык. Тесты на каждое правило и интеграционный тест сброса.
- В DECISIONS записаны: 503 + Retry-After, отказ от виртуализации, ClamAV в prod — вариант (б).

## Windows: порт 5432 и CRLF (PR #61, слит 9d67ff4)

- Postgres не публикуется на хосте по умолчанию; доступ — профиль `db` (socat) на `127.0.0.1:${PG_HOST_PORT:-15432}`; `scripts/test-pg.sh` ходит через него.
- `.gitattributes`: `*.sh` и Dockerfile — LF, `*.ps1` — CRLF.
- Windows-джоба CI клонирует с `core.autocrlf=true`, проверяет отсутствие `\r` в `.sh`/Dockerfile и `docker compose config` для всех профилей. Запускается на PR со скриптами/compose/Docker и на `full`.

## Windows: создание админа, api на 127.0.0.1 (PR #62, слит 226e4cc)

Замечания утреннего запуска на Windows: (1) CRLF и (2) порт 5432 закрыты в #61, (3) и (4) — здесь.
- `api user …` работает прямо в контейнере: `docker compose exec api api user create …`. `config.FromLookup` собирает `DATABASE_URL`/`MIGRATE_DATABASE_URL` из `DB_HOST` + `DB_APP_PASSWORD`/`DB_MIGRATOR_PASSWORD` (пароль экранируется; явные DSN важнее). `scripts/user.sh` удалён, `api-run.sh` больше не собирает DSN.
- Исправлено: при вводе пароля через pipe второй ввод («Repeat password») терялся, потому что каждое чтение создавало новый буфер stdin.
- api публикуется только на `127.0.0.1:8080`.
- CI `compose-admin` (на каждый PR с кодом): `docker compose up --wait api`, затем `scripts/ci-admin-e2e.sh`. Скрипт создаёт админа через `docker compose exec -T` со случайным паролем, проверяет `otpauth://`, `user list` и отказ на дубликат, а также привязку к 127.0.0.1. Локально проходит.

## Каркас CMS (замечание Ganjali по скриншоту /cms) — PR #63, слит 4dd2655

- `/cms/*` вынесен из публичного `Layout`: на этих страницах нет шапки, топбара, мега-меню и футера сайта (vitest и Playwright это проверяют).
- Верхняя полоса 52 px: знак и «Redaksiya», поиск Ctrl+K (разделы и материалы), «Sayta keç ↗» в новой вкладке, язык, меню пользователя (e-mail, роль, «Çıxış»). Заголовок страницы (h1) — название раздела.
- Сайдбар сворачивается до иконок (выбор хранится в localStorage), на ширине до 1024 px выезжает и закрывается при переходе или по Esc.
- Типографика: база 14.5 px, таблицы 14 px, подписи от 12 px, h1 26 px. Контент до 1440 px по центру. Таблицы по ширине содержимого, числа по правому краю, «—» приглушено. Ячейки «Növlər üzrə statuslar» ведут на отфильтрованный список.
- i18n: подписи полей (`cms.f.*`, раньше показывались сырые имена вроде `image`), типы связей (`cms.relt.*`), `cms.kind.image` = Şəkil, «Media fayl», «Baş administrator», «Redaksiya mərhələsi» вместо «Workflow». Аудит-действия везде показываются словами.
- Тест: в az-локали CMS нет английских строк; у каждого поля API есть подпись.
- Playwright `cms-shell.pw.ts` на 1440 и 1920 и drawer на 800: полоса 48–56 px, h1 24–28 px, нет текста мельче 12 px, контент ≤1440 px, сворачивание сохраняется, Ctrl+K работает.
- Скриншоты: `docs/screens/cms-*-{1440,1920}.webp`; ссылки на них в MORNING.md.

## п.0 compose-admin по путям — PR #65, слит 1ee7bde

## п.3a prod-образ multi-arch без Node — PR #66, слит d7100fc

- `docker/prod.Dockerfile`, `.dockerignore`, `scripts/check-prod-image.sh`. В `api-run.sh` для `APP_ENV=production` нет seed и импорта.
- CI: `image` (amd64 и arm64 нативно; сборка, проверка, smoke) и `image-manifest` (только main и расписание, ghcr.io).
- Локально (amd64): образ собирается, проверка пройдена, smoke без БД — 88 MiB RSS, `<title>` отдаётся.
- Дальше п.3b: пререндер публичных страниц и JSON-LD из БД.
- Первый push из main прошёл: `ghcr.io/ganjali717/aze-saz:main` и `:sha-d7100fc6086b` (amd64 + arm64); arm64 собран на `ubuntu-24.04-arm` нативно.

## Полный CI (репо публичный) + образы api/worker — PR #68, слит dd6a254

- Решение «бесплатный лимит» отменено. Полный CI возвращён; `security.yml` на месте.
- Образы: `api` (distroless, 31–33 MiB, `api start`/`api health`) и `worker` (ffmpeg, ~750–790 MiB). Матрица target × arch на нативных раннерах. Push из main и `v*`, затем мульти-арх-теги.
- `scripts/ci-full.sh` — локальный инструмент. Первый прогон (4f5235b): lf, go, web, e2e (370 passed) и image прошли.
  - Lighthouse упал по performance 52–77 при пороге 0.9: CPU песочницы медленнее раннера GitHub (benchmarkIndex 560–1070). Сам порог не менялся.
  - Стадия stack упала, потому что я параллельно запустил compose из другого worktree (у compose один project name). На CI это проверяется джобами `full`.
- `scripts/merge-green.sh` — мерж только при зелёном GitHub CI.
## Тестовые пользователи для локальной разработки — PR #69, слит ad280b8

- Миграция 00008 (`users.is_demo`); `cms.EnsureDemoUser` / `DemoTOTPCode` / `SetDemoLogin`; `api dev users|totp|creds`; генерация в `dev-env.sh/.ps1`; вызов из `api-run.sh`; бейдж «Demo» в CMS.
- Тесты:
  - вход demo отклоняется без development и проходит в development;
  - неверный код не принимается;
  - код не выдаётся для реального аккаунта, реальный аккаунт не перезаписывается;
  - `api dev …` отказывает в staging и production.
- compose-admin на поднятом стеке проверяет: 4 тестовых пользователя есть; `api dev totp` выдаёт 6 цифр; для реального аккаунта код не выдаётся; `api dev creds` указывает на `.env`.
- Флейки: `e2e/memory.pw.ts` иногда не видит запрос `audio.m4a`: плеер не успевает загрузить аудио до замера. Один раз упал на #69 и прошёл на повторе. Исправить ожиданием запроса — [Dev, следующий шаг].

## YouTube-медиа + CSP страниц — PR #72, слит c7ca74f

- Backend:
  - `media.ParseYouTube` и `media.OEmbed` (защита от SSRF, тесты);
  - `cms.normYouTube` при сохранении медиа (тесты прав, полей, недоступных видео);
  - `CheckYouTube` раз в сутки и `youtubeBroken` в дашборде;
  - публичный API скрывает YouTube у не-open и недоступных видео.
- Frontend: `YouTubePlayer` (iframe только по клику), `YouTubeSource` в редакторе CMS, список битых видео на дашборде, тесты.
- `web.CSP` + `WithCSP` на страницах сайта; Playwright `csp.pw.ts`. Локально прошли memory, responsive, axe и cms-shell на 1440 (118 тестов).
- Дальше: схема ключей хранилища R2 (вторая часть задачи EM).

## I3: ClamAV scan-dir (fail-closed) + повторы push в GHCR — PR #74, слит b63cc17 (push из main прошёл на обеих архитектурах)

- `media.ScanDir` (контракт в DECISIONS); `ErrScanPending` → статус `scanning`, файл в карантине, повтор через 10 мин; clamd недоступен или ответил ошибкой → тоже fail-closed; PDF сканируется до записи в хранилище.
- CMS: подписи статусов задачи («Yoxlanılır…» и др.; раньше показывался сырой `status`).
- CI: push через `buildx --push` + 3 попытки, manifest — 3 попытки, smoke — 1 повтор только для сетевых ошибок.
- Упавший на main `image (worker, arm64)` перезапущен (attempt 2) — снова «unknown blob», значит это не разовый сбой; исправление в этом PR, проверка — на main после мержа.

## Аудит (приоритет №1, EM 22.12) — идёт

- Базовая линия: 86 ответов API на сиде и 108 скриншотов маршрутов на 375/1024/1440; повторный прогон даёт то же самое, кроме /seirler (A-002).
- #76 (слит 99ca9c9): инструменты базовой линии и исправление A-001 «Hava::» с регрессионным тестом.
- Go-анализаторы прогнаны, вердикты — в `docs/quality/AUDIT.md`: critical и high не найдено.
- Дальше: A-002, TS-анализаторы, ручной проход, отчёт.
- #78 (A-002, высота плейсхолдеров карточек; детерминированные скриншоты, BASELINE.md), #79 (A-003, вложенная ссылка в `<summary>`; axe на всех разделах CMS), #80 (A-004, двойной клик в редакторе), #81 (A-005..A-007, дубли, пустые названия и slug при импорте research).
- A-008 (high, Infra): CSP из Caddy перекрывает CSP приложения, и YouTube в prod будет заблокирован. Нужно решение EM/Infra (см. AUDIT.md).
- Осталось в аудите: ASVS V5/V7/V10/V12; сценарии CMS («назад», обновление, медленная сеть, ошибки API); вёрстка 320/375 на всех маршрутах; REPORT.md.
- После аудита: этап L10N (EN/RU полностью, EM 22.12), затем шапка «Naxış/Gecə» и остальная очередь.

## Аудит завершён (22.12) — #76–#88

- Найдено 13 багов (high 2, medium 6, low 5); исправлено 12 и прикладная часть A-008. Остаток: строка CSP в Caddy (Infra), субтитры (задача после L10N), 34 возможных дубля → список на дашборде вместе с инструментом слияния. Итог — `docs/quality/REPORT.md`.
- Следующий этап: L10N (полные EN/RU; глоссарий ждёт подтверждения Ganjali).

## CI: лимиты времени и ffmpeg — PR #92, слит f384218

## L10N — начат

- Черновик глоссария: `frontend/src/i18n/glossary.ts` (единственный источник терминов; формы по Intl.PluralRules, в RU 1/2–4/5+) и `docs/i18n/glossary.md` (вопросы Ganjali — в MORNING).
- Дальше:
  - механика: `t()` с подстановками `{g:term}` и ICU-плюралами; даты и числа по локали;
  - маршруты `/az` `/en` `/ru`, hreflang, canonical, sitemap по языкам;
  - поля CMS на трёх языках с пометкой «Original in Azerbaijani»;
  - тест полноты ключей, псевдолокализация, скриншоты на трёх языках.

## 22.12 вечер — staging-данные, импорт, дизайн-аудит
- Staging: #98 (бакеты из env, fail-fast), #100 (YouTube в PostgreSQL), #101 (медиа-манифест), #102 (bad_origin), #105 (импорт не трогает правки людей), #106 (`api reference sync`).
- Дизайн-аудит: #108 (контраст во всех состояниях, D-003, D-004), #110 (D-002, отступы и sticky).
- Дальше по аудиту:
  - проверки обрезанного текста, «вдов» и пропорций изображений;
  - матрица состояний компонентов в `docs/quality/design/`;
  - пустые состояния страниц-заглушек;
  - сравнение с прототипом на 1440 и 375;
  - контраст в CMS.

## 23.12 — `api media research` через Commons API (ветка media/01-research-commons-api)
- Адреса из API Commons, PNG-рендер вместо SVG, сводка mirrored / skipped (причина) / failed, понятная ошибка без ffmpeg.
- Миграция 00012 (адрес нашего бакета) и PG-тест, в том числе откат при уже зеркалированной картинке.
- Новая CI-джоба `e2e-import` (`scripts/e2e-import.sh`): импорт манифеста в PostgreSQL → 11 карточек на /media и запись на /hava/goycegulu.
- П.2 очереди EM (ветка media/03-youtube-poster): обложки YouTube зеркалит воркер, `ytimg` убран из CSP. e2e на импортированных данных: 0 запросов к YouTube до клика, после клика iframe без нарушений CSP. `frame-src youtube-nocookie` в CSP был и раньше (#72).
