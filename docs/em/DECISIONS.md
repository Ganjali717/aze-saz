# Журнал решений EM

> Решения, принятые в чате с EM, фиксируются здесь, чтобы ни одно не потерялось при пересылке.
> При расхождении с брифами агентов приоритет у этого журнала, затем у SECURITY.md, ARCHITECTURE.md и ADR.
> Новые записи добавляются сверху.

## 2026-12-21 — ответы заказчика по ТЗ v2 (`docs/spec/TZ-v2-updates.*`)

**Для Developer, этап M1:**

1. **Полная поддержка азербайджанского (критично):**
   - Регистр по азербайджанским правилам: i ↔ İ, ı ↔ I.
     - Go: `golang.org/x/text/cases` с `language.Azerbaijani`. **Зависимость `golang.org/x/text` разрешена.**
     - JS: `toLocaleUpperCase('az')` и `toLocaleLowerCase('az')`.
     - `<html lang="az">` обязателен: от него зависит CSS `text-transform: uppercase`.
   - Unicode NFC на входе: API, CMS, поиск, сид.
   - Сортировка и алфавитная панель — по таблице алфавита из 32 букв: A B C Ç D E Ə F G Ğ H X I İ J K Q L M N O Ö P R S Ş T U Ü V Y Z. I и İ — разные буквы. Пример в ТЗ v2 (Alı → Bilal → Vəli → Ələsgər) ошибочен; правильно: Alı → Bilal → Ələsgər → Vəli.
   - Slug'и: транслитерация ə→e, ı→i, ö→o, ü→u, ş→s, ç→c, ğ→g, нижний регистр по AZ-правилам.
   - Общие тест-векторы для Go и фронта лежат в `testdata/az/*.json`: регистр, сортировка, нормализация, slug. Обязательные кейсы:
     - «Ələsgər» < «Vəli»;
     - «İsmayıl» и «Ismayil» — на разные буквы алфавита;
     - uppercase «ensiklopediya» → «ENSİKLOPEDİYA».
2. **«Saz gölü»** (ТЗ v2 §2) — не реализуем. Вероятно, опечатка; ждём пояснения заказчика.
3. **«Aşıq alətləri» — каталог, новая сущность `Instrument`** (`kind=instrument`).
   - Поля: `name`, `altNames`, `region`/`tradition` (свободное поле, его заполняет редакция: саз есть не только в Азербайджане), `strings`, `frets`, `parts` (связь со схемой саза на главной), `images`, аудиопример (media), `sources`.
   - Связи: ashiq—instrument; hava/media—instrument («ifa edildiyi alət»).
   - Публичные маршруты: `GET /instruments`, `GET /instruments/{slug}`.
   - Подраздел меню «Aşıq alətləri» — в Aşıqlar.
   - Сид: 2–3 карточки-заглушки с `isSample`, без фактов.
4. **Маппинг kitab / məqalə подтверждён:**
   - kitab = Kitab, Monoqrafiya, Dissertasiya, Arxiv mənbəsi, Biblioqrafik qeyd;
   - məqalə = Məqalə, Konfrans materialı.
5. **Главная — только ручной выбор редакции.**
   - `featured_slots`: `featured_ashiqs` (по умолчанию 3), `home_havas` (по умолчанию 6), `hava_of_week` (одна хава, опционально с `from`/`to`). Порядок задаётся вручную.
   - `/home` отдаёт только выбранное, неопубликованное отфильтровывается.
   - CMS: `GET /cms/featured` и `PUT /cms/featured`, только для `science_editor` и `super_admin`, с записью в audit.
   - В M1 `/home` читает featured из сида; CMS-часть — M3.
6. **География:**
   - корневой `mahal` «Göyçə» (`isSample=false`);
   - сёла «Kənd A–F» прямо под ним (`isSample=true`), уровня `rayon` пока нет;
   - цепочка корректно пропускает отсутствующий уровень («Kənd A, Göyçə»);
   - реальные районы и сёла даст Ganjali.
7. **`lesson_category`** — в `taxonomies` с «Digər», как остальные справочники.

**Счёт маршрутов:**

| Набор | Расчёт | Итого |
|---|---|---|
| M1 | 39 + 2 (`/instruments`, `/instruments/{slug}`) | **41** |
| MVP | 71 + 2 (`/instruments*`) + 2 (`GET`/`PUT /cms/featured`) | **75** |

ENDPOINTS.md и openapi обновляются под эти цифры.

## 2026-12-21 — SECURITY.md ред. 2

В репозиторий положена ред. 2 (этот же PR). Изменения:
- бакеты R2 по правам: public / protected; presigned URL для restricted;
- ClamAV — только для файлов, которые хранятся без перекодирования;
- карантин — отдельный том `QUARANTINE_DIR`;
- repository secrets и ротация ключа деплоя и токенов purge раз в 6 месяцев;
- SSH только через Tailscale.

## 2026-12-21 — бренд и футер (PR #15)

- **Логотип:** в шапке знак A «Saz və göl» (`frontend/src/assets/brand/logo-mark.svg`); favicon и иконка приложения — знак C «Səkkizguşə» (`frontend/public/favicon.svg`). Исходники трёх вариантов лежат на холсте дизайна у Ganjali.
- **Имя:** «Göyçə Aşıq Mühiti», подзаголовок «Mədəni irs portalı», полное название «Göyçə Aşıq Mühiti — Mədəni İrs Portalı». Брать только из `brand.ts`. Старые «Məktəbi» и «SÖZ · SAZ · YADDAŞ» удалить.
- **Подпись автора в футере:** нижняя полоса, мелким приглушённым текстом «Hazırladı: G. İmanov», из `brand.credit`. Без эмодзи.
- **M2:** apple-touch (180) и manifest-иконки (192/512) генерировать из SVG в build-скрипте.

## 2026-12-21 — приёмка M1 (PR #16)

Принято. Отклонения от архитектуры одобрены:
- `go 1.26.0` + `toolchain go1.26.12`;
- у `/ashiqs` убран `sort`;
- `has` → `feature`;
- новые маршруты под номерами #72–75.

Решения по вопросам Developer:
1. Связи из сида — статус `checking`; длительности демо — `null`; «Folklor» не переносим; «Tarixi fotoşəkillər» → архив `foto-arxiv` — **принято**.
2. **Публикация с типом «Digər» относится к категории поиска `kitab`.** Ни одна запись не должна выпадать из всех категорий.
3. **`restricted`:** метаданные видны в каталоге (исследователь должен знать, что материал существует), ссылки на файл нет. То же для `pending` и `unknown`. Список прав, при которых файл отдаётся, задаётся явно (allow-list), а не через исключения.
4. В M1.5 `sortKey` у Place хранится колонкой, как у остальных сущностей.
5. **Новое правило:** api не пишет в логи подписанные или presigned URL медиа. Маскировать сегмент подписи и query `X-Amz-*`. Нужен тест.

## 2026-12-21 — медиа: токен, квота Worker, presign (PR #14 и доработка)

- **Подпись в пути:** `/v1/<depth>/<exp>/<rights>/<sig>/<key>`. Префикс, на который действует подпись, считается из нормализованного ключа. Worker отклоняет `%`, `\`, `//`, `.` и `..`. Общий набор — 9 векторов атак.
- **Zero Trust team name:** `goycheashig`.
- **R2:** рекомендация EM — без jurisdiction, location hint EEUR. Решение за Ganjali; бакеты до его ответа не создаём.
- **HLS:** сегменты **10 с** для всех роликов. Аудио отдаётся одним AAC-файлом с Range, без HLS. Открытое видео идёт только через `cdn.*`.
- **WAF-правило №4:** на `media.*` пропускаются только пути `/v1/…` без query.
- **Presign-режим (запасной, без Workers Paid):** переключается **только вручную по runbook**, без автопереключения. Алерты на 70% и 90% квоты.
  - Сейчас реализуется только presign для одиночных файлов (аудио, PDF).
  - Перезапись HLS-плейлистов в api проектируется в runbook, а код пишется, только если использование квоты регулярно превышает 50%.
  - Токен presign: только чтение, отдельный на каждый бакет.
- **Превью и постеры:**
  - у `portal_only` они `open`, в низком разрешении (≤640), в `goyce-public`;
  - у `restricted` **публичных превью нет** (SECURITY: у restricted нет публичной копии);
  - редакция может закрыть превью конкретной записи флагом.

## 2026-12-21 — приёмка M2.1 (PR #22) и решения для M2.1.1

- **Шрифт:** Inter (не Plus Jakarta Sans: в Jakarta нет кириллицы). Подмножества latin + latin-ext + cyrillic через `unicode-range`. CI проверяет у каждого начертания 14 букв AZ и полный русский алфавит (А–Я, а–я, Ё, ё).
- **Python в CI** закреплён явно: `actions/setup-python`, 3.13.18. fonttools и brotli ставятся с хэшами.
- **Языки:** переключатель EN|RU скрыт флагом `features.languages` (`frontend/src/config/features.ts`); показывается только AZ, пока нет переводов.
- **Иконки:** `@resvg/resvg-js` как devDependency, только в сборке. PNG (apple-touch 180, 192, 512) и `manifest.webmanifest` генерируются из `public/favicon.svg` при сборке и в git не попадают.
- **Контраст:** мелкий текст на тёмном фоне (подпись автора, правовые ссылки) и `--muted` на светлом фоне не ниже WCAG AA (4.5:1). Проверяется тестом.
- Поиск в шапке: 7 категорий ТЗ, `media` и `ders` — только на `/axtaris`. `/havalar?view=passport` — в M2.4. Двухстрочная шапка и декоративный знак без `aria-label` — приняты.
- **sqlc без официальных контрольных сумм** — принято, пин по первому скачиванию (TOFU):
  - версия: 1.31.1;
  - URL: `https://github.com/sqlc-dev/sqlc/releases/download/v1.31.1/sqlc_1.31.1_linux_amd64.tar.gz`;
  - sha256: `497ae4fcdfa64c5b0c311ffe4c2bd991e43991e82e5367792ed78bc2dca27354` (повторно проверен 2026-12-21).

## 2026-12-21 — приёмка M2.1.1 (PR #25)

- **Dependabot и мажорные версии:** `ignore` с `version-update:semver-major` отключает только version updates. Security-PR приходят и на мажорную версию, если это минимальная версия с исправлением. Условие: в настройках репозитория включены Dependabot security updates (проверяет Ganjali).
- **Maskable-иконка:** `icon-maskable-512.png` из знака C. Фон `#8f2d2a` на всю площадь, значимая часть в центральных 80% (safe zone). В manifest — отдельная запись `purpose: "maskable"`, не `"any maskable"`. Покрыто тестом.
- `--muted` темнее прототипа и иконки в PR #25 — приняты.

## 2026-12-21 — M2.2 главная (решения Developer)

- **[Dev, ждёт EM]** Порядок блоков как в прототипе: hero → поиск с «Tez axtarış» → «İrsin qatları» (счётчики из `/home.counts`) → «Saz necə qurulub?» → seçilmiş aşıqlar (3) → həftənin havası + home_havas (6) → kitabxana → media → xəbərlər → призыв «Material təqdim et». В прототипе вместо блока из 3 ашыгов была одна карточка «Seçilmiş aşıq»; сделано по ТЗ M2.2 (featured_ashiqs = 3).
- **[Dev, ждёт EM]** Хава недели показывается отдельной панелью над сеткой home_havas, сетка выводит все 6 записей слота как есть, даже если хава недели в нём тоже есть: это выбор редакции, фронт его не фильтрует.
- **[Dev, ждёт EM]** «Saz necə qurulub?»: названия и описания частей берутся из `GET /instruments/saz`; координаты точек на `assets/saz.webp` — разметка этой картинки из прототипа, константа во фронте. Нет частей → блок скрыт.
- **[Dev, ждёт EM]** «Tez axtarış» строится только из данных: хава недели и подписи из `/meta` (Qoşma, Ustad, Müsahibə, Monoqrafiya). Придуманных имён нет.
- **[Dev, ждёт EM]** «Toxun və dinlə» и плеер — заглушки до M3.5: сааз ведёт на паспорт хавы недели, кнопка ▶ неактивна с подписью «Səsyazma tezliklə».
- **[Dev, ждёт EM]** Стандарт карточки на главной: два описательных тега по типу записи + статус источника + «Nümunə». Ашыг: dövr · kənd, rayon, mahal. Хава: qrup · материалы. Публикация: tip · il. Медиа: tip · audio/video. Новость: kateqoriya · tarix. Неизвестное значение показывается как «… məlum deyil». Права (rights) — в подвале карточек публикаций и медиа.
- **[Dev, ждёт EM]** Цвета текста бейджей `ok` и `warn` затемнены (`#335a42`, `#7d581d`): с цветами прототипа на своём фоне не было 4.5:1. Покрыто тестом контраста.
- **[Dev, ждёт EM]** LCP: для hero добавлен `assets/saz-940.webp` (232×940, 28 KB, уменьшенная копия `saz.webp`) и `<link rel=preload>` в `index.html`. Пока `index.html` общий для всех маршрутов, preload грузится на любой странице; в M4 Go-сервер рендерит head по маршруту и оставит preload только на «/».
- **[Dev, ждёт EM]** `#main` имеет `min-height: 100vh`, чтобы футер не прыгал, пока грузится lazy-чанк страницы (было CLS 0.17).

## 2026-12-21 — M2.3 aşıqlar (решения Developer)

- **[Dev, ждёт EM]** Фильтры списков хранятся в URL; по одному значению на параметр, как принимает API. Значения с нулём попаданий видны, но неактивны. Порядок списка — только порядок API (AZ без «Aşıq»), фронт не пересортировывает.
- **[Dev, ждёт EM]** Пагинация списков — кнопка «Daha çox göstər» по `nextCursor`, по 24 записи. Бесконечную прокрутку не делал: с клавиатуры кнопка доступнее.
- **[Dev, ждёт EM]** `/ashiqlar?view=period` группирует уже загруженные записи по периодам в порядке `/meta.periods`. Группы строятся по подгруженным страницам: если записей больше 24, следующие придут по «Daha çox».
- **[Dev, ждёт EM]** «Ustad-şagird əlaqələri» (`/ashiqlar/ustad-sagird`) — вложенный список «ustad → şagird» из `/lineage` (только `teacher_of`), у каждого ребра его статус. SVG-граф из прототипа не делал: список доступен с клавиатуры и скринридера. Цикл в данных обрезается.
- **[Dev, ждёт EM]** Профиль: вкладки Bioqrafiya / Havalar / Şeirlər / Media / Nəşrlər / Mənbələr (`?tab=`), счётчики берутся из `counts`. Хавы разделены на «Yaratdığı», «İfa etdiyi» и «Ona aid edilən». Правая колонка sticky на desktop; на узком экране она идёт над вкладками.
- **[Dev, ждёт EM]** Ошибка 404 от API показывается как страница 404 и не повторяется (у остальных ошибок один повтор).
- **[Dev, ждёт EM]** Производительность:
  - общий код страниц (карточки, бейджи, списки, `lib`) собран в один чанк `shared`, он грузится вместе с entry;
  - основной запрос страницы стартует вместе с её lazy-чанком (`app/prefetch.ts`);
  - LCP на телефоне было 2.8–3.1 с, стало 1.6–1.9 с; initial JS 80.3 KB gz.
- Dev-зависимостей не добавлял. Тестовые хелперы: `src/test/mockApi.ts`, `src/test/fixtures.ts`.

## 2026-12-21 — M2.4 havalar və şeirlər (решения Developer)

- **[Dev, ждёт EM]** `/havalar?view=passport` — таблица паспортов: hava · qrup · materiallar · aşıqlar · status. Сортировка как в API, фильтры те же, что у карточек.
- **[Dev, ждёт EM]** Паспорт хавы (`/hava/:slug`):
  - плеер-заглушка в шапке;
  - вкладки Pasport / İfalar / Not yazıları / Şeirlər / Nəşrlər / Mənbələr (`?tab=not` совпадает со ссылкой с главной);
  - навигация «əvvəlki / növbəti» берётся из `prev`/`next`;
  - lad, ölçü, mənşə со значением null показываются как «Məlum deyil»;
  - связи с ашыгами разделены: yaradıcısı / ifaçıları / aid edildiyi.
- **[Dev, ждёт EM]** Текст стиха — вкладки только для существующих слоёв, порядок: nəşr mətni → orijinal → transkripsiya → müasir yazı → variantlar (с `sourceId`). Слоёв нет → «Mətn mənbə ilə yoxlandıqdan sonra əlavə ediləcək». В сиде текстов нет, сами тексты не придумываем.
- **[Dev, ждёт EM]** `/seirler?view=topic` группирует записи по теме в порядке фасета `topic`. Подписи фасетов author / performer / hava берутся из `/ashiqs?limit=100` и `/havas?limit=100` (каталоги маленькие). Когда записей станет больше 100, нужен эндпоинт имён.
- **[Dev, ждёт EM]** У нот (`/notlar`) нет файла до M3.5, рядом с записью стоит пометка «Not faylı tezliklə».
- **Принято к сведению (EM, 2026-12-21):** после M1.5 отдельной задачей идёт M1.6 — импорт research-пакетов (`api import research/wiki-goyce-ashiqs/data`):
  - только development и staging;
  - workflow=draft;
  - поля `_research` кладутся в `editor_note` как JSON;
  - идемпотентный upsert по id, связи — через `Relation.Valid()`;
  - кандидатов из `ashiq-candidates.json` автоматически не создаём.

## 2026-12-21 — M2.5 разделы (решения Developer)

- **[Dev, ждёт EM]** Короткие URL «Haqqında» и «Göyçə» сопоставлены со slug страниц из сида (`features/about/pages.ts`), например `/haqqinda/redaksiya` → `/pages/elmi-redaksiya`, `/goyce/umumi` → `/pages/goyce-umumi-melumat`.
- **[Dev, ждёт EM]** Разделы «Göyçə»:
  - ümumi, mədəni mühit и məclislər — текстовые страницы;
  - rayonlar — дерево mahal → rayon → kənd по `parentId` (в сиде районов пока нет, сёла висят прямо под mahal);
  - interaktiv xəritə — пункт меню виден, контент — «Tezliklə»;
  - tarixi fotoşəkillər — архив с `type=foto-arxiv`.
- **[Dev, ждёт EM]** Формы «Material təqdim et» и «Əlaqə» не сделаны: публичная форма затрагивает безопасность (rate-limit, антиспам, хранение персональных данных), а это стоп-условие. На страницах показан текст из `/pages` и пометка «Onlayn forma növbəti mərhələdə açılacaq». Нужно решение EM и Security по форме и её API.
- **[Dev, ждёт EM]** Карточки публикаций и медиа не дают ссылку на файл. Плеер и файлы — в M3.5, по allow-list прав.
- **[Dev, ждёт EM]** Найдено при работе: фронт ошибочно ждал `NamedRef.name`, по контракту там `title` (`/instruments` в профиле, prev/next). Фронт исправлен, контракт не менялся.
- **[Dev, ждёт EM]** Данные страниц `/goyce/*` и `/haqqinda/*` теперь тоже загружаются заранее (prefetch): LCP `/goyce/rayonlar` было 2.9 с, стало 1.7 с.

## 2026-12-21 — M2.6 поиск, ошибки, SEO (решения Developer)

- **[Dev, ждёт EM]** `/axtaris`:
  - один запрос «Hamısı» (5 результатов на категорию) даёт и группы, и счётчики фасетов;
  - фильтр — 7 категорий ТЗ (`type`); media и ders видны только в «Hamısı», потому что API не фильтрует по ним (enum `/search`);
  - «Hamısına bax (N)» переключает на категорию (20 результатов);
  - подсветка совпадения делается через `lib/azNormalize.ts` — те же правила свёртки, что в Go, проверены на общих `testdata/az` (case, fold);
  - запрос короче 2 символов — подсказка; ответ 429 — понятное сообщение;
  - страница поиска `noindex`.
- **[Dev, ждёт EM]** Подсказка под поиском исправлена по смыслу: «ə/e, ö/o, ş/s fərqi nəzərə alınm**ı**r» (разница игнорируется). В прототипе было «alınır».
- **[Dev, ждёт EM]** 404 — маршрут `*` и любой 404 от API на детальных страницах. 500 — `ErrorBoundary` вокруг страницы: ошибки рендера и сбой загрузки lazy-чанка после деплоя. В консоль пишутся только имя и текст ошибки, без URL и данных. Обе страницы `noindex`.
- **[Dev, ждёт EM]** SEO на клиенте (`lib/head.ts`, через `PageHead`):
  - `<title>` в формате «Страница — brand.name», description, canonical на `brand.siteUrl`, OG (site_name, locale az_AZ, image `/icon-512.png`);
  - JSON-LD: Person у ашыга, MusicComposition у хавы; composer — только при связи `created`, неизвестные даты не выводятся;
  - в M4 Go-сервер будет вставлять те же теги в `index.html` по маршруту (ARCHITECTURE §9), клиентский код останется для SPA-навигации.
- **[Dev, ждёт EM]** `robots.txt` и `sitemap.xml` отдаёт Go (`internal/httpapi/seo.go`, вне `/api/v1` и OpenAPI):
  - production — индексировать, `Sitemap: {BASE_URL}/sitemap.xml`;
  - staging и development — `Disallow: /`;
  - sitemap содержит разделы и все опубликованные записи, адреса абсолютные на `BASE_URL`; карта и `/redaksiya` в него не входят;
  - таблицы путей в `service/sitemap.go` дублируют `paths.ts` и `features/about/pages.ts`, синхронность проверяет тест на ключевые URL;
  - заголовок `X-Robots-Tag` для staging не ставил: это заголовки, решение за Infra/EM.
- **[Dev, ждёт EM]** Вне EM-списка: Vite dev-прокси пропускает `/robots.txt` и `/sitemap.xml` к API.

## 2026-12-21 — M1.5 PostgreSQL (решения Developer)

- Сделано по плану M1.5 и ответам EM:
  - схема `items` + `item_fields` + типизированные таблицы, FK ON DELETE CASCADE, `COLLATE "C"`;
  - `item_fields` переписываются в той же транзакции, что и запись;
  - `api migrate up|down|status` под ролью `goyce_migrator` (`MIGRATE_DATABASE_URL`), `api seed` и API под `goyce_app` (`DATABASE_URL`);
  - sqlc 1.31.1 с sha256 и `sqlc diff` в CI;
  - Postgres в CI — service-контейнер Docker, без testcontainers;
  - storetest проходит на обоих адаптерах.
- **[Dev, ждёт EM]** Выбор хранилища в `serve`:
  - задан `DATABASE_URL` → PostgreSQL;
  - не задан → сид в памяти (только development и staging), так `make dev-local` работает без Docker;
  - production без `DATABASE_URL` — ошибка конфигурации на старте.
- **[Dev, ждёт EM]** `api seed` работает под `goyce_app` (ему хватает DML) и только в development и staging. Upsert идемпотентен; записи, которых нет в сиде, не удаляются.
- **[Dev, ждёт EM]** DSN не попадают в логи:
  - `Config.String()` печатает только set/unset;
  - ошибки подключения содержат user@host/db без пароля;
  - `WithRedaction` маскирует пароль в `postgres://user:***@` и `password=***`;
  - всё покрыто тестами.
- **[Dev, ждёт EM]** CI-задание `postgres`:
  - контейнер с `POSTGRES_HOST_AUTH_METHOD=trust` (одноразовый, localhost), пароли ролей генерируются на каждый запуск и маскируются;
  - роли создаёт тот же `scripts/postgres-init/01-roles.sh`, что и в dev;
  - шаг падает, если какой-то тест Postgres пропущен.
- **[Dev, ждёт EM]** Помимо требований, добавлен тест паритета: `service.Catalog` на PostgreSQL и в памяти отдаёт одинаковый JSON на реальном сиде (home, списки, фильтры, текст, профиль, lineage, sitemap, search). Ручная сверка 40 эндпоинтов API — 0 расхождений.
- **[Dev, ждёт EM]** Dev-стек: `docker compose` передаёт API оба DSN, `dev-api.sh` выполняет migrate → seed → serve при каждом перезапуске. `make migrate`, `make seed`, `make test-pg`, `make sqlc`.

## 2026-12-21 — тексты интерфейса = прототип v2; подпись автора

**Правило:** все тексты интерфейса совпадают с `docs/design/prototype-v2.html` дословно. Опечатки не исправляем и не переформулируем. Отступать можно только в следующих случаях:
1. **Название** — «Göyçə Aşıq Mühiti» / «Göyçə Aşıq Mühiti — Mədəni İrs Portalı» (ТЗ v2 заказчика, вместо «Göyçə Aşıq Məktəbi»).
2. **Меню и пункты из ТЗ v2:** 9 разделов, «Aşıq alətləri», «Tezliklə» у карты, категории «Digər».
3. **Служебные пометки прототипа не переносятся:** «Vizual prototip v2», «Portal prototipi v2», «Demo pleyer», «Göyçə Aşıq Məktəbi portalı — vizual prototip. Maket məlumatları nümayiş üçündür», «Bütün profillər nümunə xarakterlidir». Вместо пометок о демоданных — бейдж «Nümunə» на записях с `isSample`.
4. Остальные решения из этого журнала.

**Возвращаем как в прототипе:**
- подзаголовок бренда — «SÖZ · SAZ · YADDAŞ» (вместо «Mədəni irs portalı»);
- топбар — «Rəqəmsal mədəni irs portalı»;
- описание в футере — «Aşıqlar, havalar, şeirlər, elmi tədqiqatlar və arxiv materialları vahid rəqəmsal məkanda.»;
- поиск в шапке — placeholder «Aşıq, hava, şeir, kitab, media, kənd...»;
- «Redaktor girişi» в топбаре;
- «Axtarış (Ctrl+K)».

`brand.tagline` = «SÖZ · SAZ · YADDAŞ»; `brand.fullName` остаётся.

Перечень всех строк прототипа (697, из них 285 уже найдены дословно) — в `docs/design/prototype-v2-strings.json`. По нему CI проверяет, что каждая строка прототипа есть во фронтенде или в списке исключений `frontend/src/i18n/prototype-exceptions.json`, где у каждого исключения указана причина.

**Подпись автора в футере (по просьбе Ganjali; заменяет «Hazırladı: G. İmanov»):** «*Developed by* **Ganjali Imanov**». Вся строка курсивом, имя цветом gold токена бренда (`#d9b36a`). На тёмном фоне контраст ≥ 4.5:1 (проверено тестом). Источник — `brand.credit = { label: "Developed by", name: "Ganjali Imanov" }`.

**Логотип в шапке:** золотая рамка вокруг ссылки появляется после клика мышью. Фокус показываем только через `:focus-visible` (клавиатура), рамки после клика быть не должно.

## 2026-12-21 — EM: отчёт по автономному режиму M2.2–M1.5 принят

- Все «[Dev, ждёт EM]» по M2.2–M1.5 приняты (ustad-şagird вложенным списком; SVG-граф позже; SEO на клиенте до M4).
- Формы «Material təqdim et» и «Əlaqə» переносятся в M3 вместе с auth. Требования записаны в `docs/SECURITY.md`, раздел 5a.
- Фейковые DSN: инциденты GitGuardian закрывает Ganjali (false positive), ветку `feat/m1.5-pg` удаляет он. В тестах пароль в DSN — только из env или плейсхолдер `***` (сделано в M2.7).
- Docker `make dev` проверим на staging.
- Эндпоинт имён для фасетов — задача на M4: issue #38.

## 2026-12-21 — M2.7: тексты и футер (Dev)

- **[Dev, ждёт EM]** Тест строк прототипа (`frontend/src/i18n/prototypeStrings.test.ts`) ищет каждую строку инвентаря в:
  - `frontend/src` (кроме тестов и самого списка исключений);
  - сиде `backend/internal/seed/data/*.json`;
  - словаре меток API `backend/internal/service/meta.go` (статусы, права, таксономии живут там).
- **[Dev, ждёт EM]** К трём причинам исключений из задачи добавлены две:
  - `code` — 141 фрагмент JS/CSS прототипа, который генератор инвентаря принял за текст (`go('/ashiq/`, `grid g4`, …);
  - `decision` — 10 строк, расходящихся с прототипом по уже принятым решениям (подписи прав из API, «… məlum deyil» вместо «Məlumat yoxdur», ustad-şagird списком, стандарт карточки).
  Итого исключений 360: not-built 161, code 141, prototype-note 42, decision 10, tz-v2 6. Тест падает и на «устаревшем» исключении, когда строка появилась в коде, — список будет только сокращаться.
- **[Dev, ждёт EM]** Инвентарь неполный: в нём нет строк из массивов шаблонов прототипа (вкладки, заголовки панелей, «N profil tapıldı»). Тест закрепляет только инвентарь. Шапки всех разделов (eyebrow / h1 / lead / хлебные крошки) приведены к прототипу целиком, независимо от инвентаря.
- **[Dev, ждёт EM]** Из лидов «Aşıqlar» и «Havalar» убраны служебные вторые предложения («Bütün profillər nümunə xarakterlidir», «İlkin repertuar həcmi 76 hava … nümunə siyahı»). Полные строки — в исключениях с причиной `prototype-note`.
- **[Dev, ждёт EM]** «Redaktor girişi»: в задаче — «в топбаре». В прототипе это подсказка иконки в шапке, а в топбаре стоит «Redaksiya girişi». Сделано как в прототипе: ссылка в топбаре остаётся, в шапке добавлена иконка-ссылка «Redaktor girişi».
- **[Dev, ждёт EM]** «Axtarış (Ctrl+K)» — подсказка поля поиска в шапке. Ctrl+K / ⌘K ставит фокус в это поле. Ниже 1240 px поле скрыто, поэтому Ctrl+K открывает меню с поиском. Оверлей поиска из прототипа не делался.
- **[Dev, ждёт EM]** Ссылки футера — как в прототипе:
  - «Notlar» вместо «Aşıq alətləri»;
  - «Hüquqi məlumatlar» вместо «Əlaqə»;
  - одна ссылка «İstifadə şərtləri · Məxfilik siyasəti».
  Строка © остаётся `© 2026 {brand.fullName}` (в прототипе — служебная пометка).
- **[Dev, ждёт EM]** Мега-меню открывается при наведении или при фокусе с клавиатуры (`:has(:focus-visible)`). Раньше было `:focus-within`, и после клика по пункту меню оставалось открытым.
- **[Dev, ждёт EM]** Стрелки «→» в действиях карточек перенесены в строки i18n («Profil →», «Pasport →», «Bax →», «Aç →», «Oxu →»). В архиве действие «Böyüt →», в уроках — «Başla →».
- **[Dev, ждёт EM]** На странице «Elmi redaksiya» добавлена легенда «Mənbə siyasəti» из прототипа: три статуса и их описания.
- **[Dev, ждёт EM]** Общая заглушка ненаписанного текста теперь «Məzmun elmi redaksiya tərəfindən mənbələr əsasında hazırlanacaq.», как в прототипе.

## 2026-12-21 — EM: dev-хранилище для M3.5 — SeaweedFS вместо MinIO

**Причина:** репозиторий MinIO community edition в архиве (read-only с 25.04.2026, https://github.com/minio/minio). Готовые бинарники и Docker-образы community-версии не публикуются с октября 2025, security-фиксов нет.

**Решение:**
- В `docker-compose.yml` — сервис `s3`:
  - образ `chrislusf/seaweedfs` (Apache-2.0), закреплённый по digest;
  - режим `weed server -s3`;
  - порт только на `127.0.0.1`, данные на томе.
- Init-шаг создаёт бакеты `goyce-public`, `goyce-protected`, `goyce-masters` и dev-ключи. Ключи берутся из `.env`, который генерирует `dev-env.sh` / `dev-env.ps1`, и в git не попадают.
- Код работает через aws-sdk-go-v2 S3 с настраиваемым endpoint и path-style:
  - конфиг: `S3_ENDPOINT`, `S3_REGION=auto`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`;
  - development → SeaweedFS, staging и production → R2;
  - веток кода под конкретное хранилище нет.
- Unit-тесты идут без контейнера: интерфейс хранилища плюс in-memory фейк.
- Контрактный тест — отдельное CI-задание с SeaweedFS:
  - put / get / head / delete;
  - Range;
  - presigned GET на 5 минут и отказ после истечения;
  - CORS.
- Если нужная функция S3 в SeaweedFS не работает — стоп и сообщение EM, без обходов.

## 2026-12-21 — ИСПРАВЛЕНИЕ EM: название в логотипе и топбар (ТЗ v2 прочитано неверно)

ТЗ v2 (`docs/spec/TZ-v2-updates.txt`, п. 1 и Acceptance Criteria 1) меняет **только текст топбара** (`.topline`): «RƏQƏMSAL MƏDƏNİ İRS PORTALI» → «Göyçə Aşıq Mühiti - Mədəni İrs Portalı». Логотип ТЗ v2 не переименовывает. EM ошибочно перенёс новое имя в бренд.

Правильно:
- **Логотип (шапка, футер, favicon-title, OG site_name):** «Göyçə Aşıq Məktəbi» + «SÖZ · SAZ · YADDAŞ» — как в прототипе. `brand.name = "Göyçə Aşıq Məktəbi"`, `brand.tagline = "SÖZ · SAZ · YADDAŞ"`.
- **Топбар:** «Göyçə Aşıq Mühiti — Mədəni İrs Portalı» (ТЗ v2; `brand.fullName`). Ссылки «Material təqdim et · Əlaqə · Redaksiya girişi» и AZ | EN | RU — крупнее (ТЗ v2). Запись выше «топбар — Rəqəmsal mədəni irs portalı» **отменена**.
- **Hero h1:** «Göyçə aşıq mühiti irsini kəşf edin» (ТЗ v2, п. 2).
- **`<title>` страниц:** «… — Göyçə Aşıq Məktəbi».
- **© в футере:** «© 2026 Göyçə Aşıq Məktəbi».
- Шапка — одна строка, как в прототипе (см. запись выше).

Порядок приоритетов для текстов: ТЗ v2 (только то, что в нём прямо написано) → прототип v2 дословно → остальное. Любое визуальное отклонение от прототипа — только с согласия Ganjali.

## 2026-12-21 — M1.6: импорт research-пакетов (Dev)

- `api import DIR…` (только development и staging, нужен `DATABASE_URL`). Пакеты читаются по порядку, поздняя запись с тем же id заменяет раннюю. Правильный вызов — оба пакета в одном запуске: `make import` = `api import research/wiki-goyce-ashiqs/data research/goyce-elmi-irs/data`. Производные поля (place-цепочки, исполнители хав) считаются по всему набору сразу.
- Что сделано по правилам EM:
  - всё грузится с `workflow=draft`;
  - `_research` → `editor_note` (JSON `{package, _research, …}`);
  - upsert по id, повторный запуск ничего не меняет;
  - связи создаются только через `Relation.Valid()`;
  - кандидатов нет: 30 записей `ashiq-candidates.json` пропущены; 34 связи на кандидатов (32 ustad-şagird + 2 хавы) лежат в `editor_note` существующего конца;
  - 24 `possibleDuplicateOf` не импортируются, их сырые записи лежат в `editor_note` основной публикации;
  - изображения только `usable=true` (27 записей из 28: один файл указан дважды).
- **[Dev, ждёт EM]** Модель расширена под задачу. Миграция `00002_research.sql`:
  - `places`: `alt_names`, `lat`, `lon`. Координаты Wikidata выносятся из `_research` в публичные поля — они нужны на `/yer` (M2.8). Полный `_research` остаётся в `editor_note`;
  - `havas`: `tuning` (kök), `poem_form`, `region`. Всем 23 хавам из `havas-goyce.json` ставится `region = "Göyçə"`, исходный текст региона — в `editor_note`. Новый фильтр `region`;
  - `pages`: `facts` (текст + собственные источники) и `lists` (`chopin-1829-1832`, `destroyed-1826-1829`, `saz-tunings`; заголовки списков — в i18n по ключу);
  - новый вид `image` и `GET /api/v1/images` (фильтр `subject`). Файлы не хранятся, только ссылка на upload.wikimedia.org, автор, лицензия и страница-источник. В БД `CHECK url LIKE 'https://upload.wikimedia.org/%'`. Маршрутов теперь 42.
- **[Dev, ждёт EM]** URL картинки строится по правилу MediaWiki для Commons (`/wikipedia/commons/<md5>/…`). В пакете нет признака, лежит ли файл на Commons или только в az.wikipedia: локальные файлы дадут битую картинку. Проверить сетью из песочницы нельзя (API Commons недоступен). Редакция проверяет каждое изображение перед публикацией.
- **[Dev, ждёт EM]** CSP: для hotlink нужен `img-src 'self' data: https://upload.wikimedia.org` (других внешних источников нет). CSP сайта ставит Infra в Caddy. **Infra:** добавить этот `img-src`. В `docs/SECURITY.md` строку не вносил: правка этого файла заблокирована автоматическим режимом. Прошу EM внести её или разрешить мне.
- **[Dev, ждёт EM]** Показ черновиков: в development и staging postgres-хранилище оборачивается в `store.WithPreview`. Публичные чтения видят все состояния, кроме `archived`, а у неопубликованных записей в JSON `isDraft: true`. Production не оборачивается, контракт там прежний. Бейдж «Yoxlanılır»: пунктирная рамка, контраст ≥ 4,5:1 на светлом фоне и на тёмной шапке (тесты).
- **[Dev, ждёт EM]** Импорт сохраняет slug уже существующей записи, чтобы URL не менялся. Занятый чужой записью slug получает суффикс `-2`, `-3`. Связь, у которой конец не найден ни в наборе, ни в БД, отбрасывается и попадает в отчёт.
- **[Dev, ждёт EM]** id страницы-образца «Aşıq məclisləri» в сиде: `page-goyce-meclis` → `page-asiq-meclisleri` (id из пакета), slug прежний. Миграция 00002 удаляет старую строку-образец.
- **[Dev, ждёт EM]** 28 публикаций `pubType=veb` → `diger` (такого вида нет в таксономии `pub_type`). Исходный вид — в `editor_note`.
- Отчёт импорта на реальных пакетах:
  - загружено: ashiq 42, place 132, hava 23, publication 640, source 136, image 27, page 2; связей 825;
  - пропущено: кандидаты 30, дубликаты 24, неподходящие изображения 28, связи с потерянным концом 0.

## 2026-12-21 — M2.7.1: шапка = прототип v2 (EM)

- **Отменено EM 2026-12-21:** шапка в две строки (M2.1). Возврат к прототипу: одна строка — знак + «Göyçə Aşıq Məktəbi» / «SÖZ · SAZ · YADDAŞ» → 9 пунктов меню (▼, у «Haqqında» стрелки нет) → круглые кнопки «Axtarış (Ctrl+K)» и «Redaktor girişi» (→ `/cms/login`). Ниже 1240 px — бургер.
- Поиск — оверлей прототипа: открывается лупой, Ctrl+K / ⌘K и «/», закрывается ESC и кликом мимо. Внутри селект «Hamısı + 7» и поле, Enter → `/axtaris?q=&type=`. Фокус не выходит из оверлея и возвращается на лупу. Постоянного поля в шапке нет, поиск в мобильном меню остаётся.
- Бренд по исправлению EM: `brand.name` «Göyçə Aşıq Məktəbi» (логотип, `<title>`, OG, ©, manifest); `brand.fullName` только в топбаре. Тесты: строки бренда есть только в `brand.ts`, «Göyçə Aşıq Mühiti» в интерфейсе встречается один раз — в топбаре.
- **Правило:** любое визуальное отклонение от прототипа — только с согласия Ganjali.
- **[Dev, ждёт EM]** В оверлее под полем — «Tez keçidlər» из прототипа (5 ссылок). Живые подсказки по мере ввода не сделаны: Enter ведёт на страницу поиска, а `/search` ограничен по частоте.
- **[Dev, ждёт EM]** `/redaksiya` (заглушка) заменён на `/cms` и `/cms/login` (заглушки до M3), robots.txt закрывает `/cms`.
- **[Dev, ждёт EM]** Мелочи прототипа:
  - вокруг знака — золотое кольцо;
  - кнопки 42 px, как в прототипе (правило 44 px из M2.9 — там);
  - на ≤400 px название в логотипе переносится на две строки, чтобы на 320 px не было горизонтального скролла.
- **[Dev, ждёт EM]** Сравнение шапки с прототипом на 1440 и 1280 (плюс 1024 и 390) сделано Playwright-скриптом, скриншоты рядом в PR. В CI Playwright-проверки (в том числе шапка) появятся с M2.9, где их поднимает отдельная задача EM.

## 2026-12-21 — M2.8: раздел Göyçə на реальных данных (Dev)

- «Ümumi məlumat»: факты страницы сгруппированы по `topic`, у каждого факта сноски [n] на источник. Внизу — нумерованный список источников. Списки «Şopen 1829–1832» (62) и «dağıdılmış kəndlər 1826–1829» (27) — раскрывающиеся блоки с источником. «Aşıq məclisləri» устроен так же: факты + список строев саза.
- «Göyçənin rayonları»: 5 районов, в каждом сёла с историческим и современным названием и числом ашыгов (фасет `place` списка ашыгов). Сёла без района — отдельный блок «Rayonu dəqiqləşdirilməmiş kəndlər». Список мест загружается по курсору целиком (мест больше 100).
- `/yer/{slug}`: «Seçilmiş məkan», «Tarixi / müasir ad», альтернативные названия, координаты текстом (`40.12639° N, 45.79111° E`), карта «Tezliklə», «Bu məkanla əlaqəli aşıqlar» и «Siyahıda filtrlə →». Флаги редакции не показываются (`editor_note` в API не попадает).
- «Mədəni mühit»: 23 хавы Göyçə карточками: строй, форма стиха, связанный ашыг, «Pasport →». Над ними ссылка «Hava kataloqu →».
- «Tarixi fotoşəkillər»: галерея `GET /images` с подписью «müəllif · lisenziya · mənbə», ниже — foto-arxiv. Рамка `aspect-ratio: 4/3` резервирует место, поэтому CLS = 0; `referrerpolicy=no-referrer`.
- Тексты из прототипа теперь используются (8 исключений сняты): лиды «Tarixi coğrafiya: …», «Mədəni mühit: …», «Aşıq məclisləri: …», а также «Seçilmiş məkan», «Tarixi / müasir ad», «Bu məkanla əlaqəli aşıqlar», «Əlaqəli aşıq yoxdur», «Siyahıda filtrlə →».
- **[Dev, ждёт EM]** Лид раздела из прототипа показывается вместо лида страницы-образца, чтобы текст не дублировался.
- **[Dev, ждёт EM]** Заголовки списков — в i18n по ключу списка. В данных заголовков нет, это описания, а не факты.
- **[Dev, ждёт EM]** В песочнице картинки Wikimedia не грузятся: нет интернета, на скриншотах видны рамки и подписи. Проверить URL нужно на staging (риск файлов, которые лежат не на Commons, — запись M1.6).
