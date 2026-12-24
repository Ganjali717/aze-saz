# Журнал решений EM

> Решения, принятые в чате с EM, фиксируются здесь, чтобы ни одно не потерялось при пересылке.
> При расхождении с брифами агентов приоритет у этого журнала, затем у SECURITY.md, ARCHITECTURE.md и ADR.
> Новые записи добавляются сверху.

## 2026-12-24 — Bot Fight Mode выключен (EM → Infra, I2)

- `apply.sh` при включении Bot Fight Mode получил 400: «cannot enable Fight_Mode while EnableJS is disabled».
- **Решение EM:** Bot Fight Mode пока **выключен**. Сайт защищают WAF (custom rules), rate limit и Turnstile на формах. Причины: на Free BFM нельзя исключить для отдельных путей (например, для медиа-сегментов, API и k6), и он внедряет JS, который может конфликтовать с CSP приложения.
- `infra/cloudflare/rules/apply.sh`: шаг bot management по умолчанию пропускается; включить можно только явно, `BOT_FIGHT=1` (тогда вместе с `enable_js`). `zone-settings.json` его больше не содержит.
- Вернуться к вопросу после запуска, если в аналитике Cloudflare появится заметный бот-трафик.

## 2026-12-22 — A-008: CSP — зона приложения (EM → Infra)

- `Content-Security-Policy` ставит **приложение** (`backend/internal/web/csp.go`): своя политика для страниц (в т.ч. youtube-nocookie.com, i.ytimg.com, Turnstile, медиа-домены), для `/api` и для `/_media`.
- Caddy задаёт CSP только по умолчанию, если её нет в ответе: `header ?Content-Security-Policy "default-src 'none'; frame-ancestors 'none'"` — жёсткий запасной вариант для собственных ответов Caddy (404 неизвестного хоста, 401 basic auth staging, 502 при недоступном api; для ошибок — `handle_errors`).
- HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (и COOP) остаются в Caddy на всех ответах; приложение их не дублирует.
- SECURITY.md «Заголовки» — таблица «где какой заголовок». Проверка — CI `deploy-edge-checks`.

## 2026-12-22 — Сервер Hetzner CAX11, ОС, хранилища, деплой (EM → Infra, итог)

**Решения EM (ответ на PR #70 и сообщение «сервер готов к I1»):**
- **Сервер:** Hetzner Cloud **CAX11** — Arm64, 2 vCPU, 4 GB RAM, 40 GB, **Falkenstein (`fsn1`)**, €5,99/мес. Вход root только по SSH-ключу Ganjali, пароля root нет.
- **ОС — Rocky Linux 10** (решение Ganjali; было Debian 13): dnf, firewalld без конфликта с Hetzner Firewall, **SELinux Enforcing** (тома `:Z`/`:z`, container-selinux), Docker CE из репозитория для RHEL, Tailscale и cloudflared из их RPM-репозиториев, dnf-automatic для security-обновлений.
- **IP сервера в репозиторий не пишется** (репозиторий публичный); IP Ganjali передаёт напрямую. В документах — `<SERVER_IP>`.
- **Hetzner Firewall `firewall-1`:** входящие только 22/tcp и ICMP. I1 начинается с Tailscale (рабочий Wi-Fi Ganjali блокирует исходящий 22 — первичный доступ с мобильной сети); правило 22 удаляется после проверки входа через Tailscale, **с подтверждения EM**.
- **Вариант C:** медиа — **Cloudflare R2** (как было: `cdn.*`, Worker `media.*` + HMAC, HLS, presign для restricted); бэкапы — **restic → Backblaze B2** (ключ сервера без `deleteFiles`, prune только Ganjali). Hetzner Object Storage и Storage Box **не используются**.
- **Деплой:** GitHub Environment **`production`** с обязательным подтверждением Ganjali; `docker compose pull` **по digest** из публичного GHCR (вместо `docker save | ssh`).
- **Память:** prod (api + postgres + caddy + cloudflared) ≤ 1 GB; staging 320 MB (принято); ffmpeg ≤ 600 MB; **ClamAV — helper на хосте, без Docker-сокета в воркере, ≤ 1,5 GB, никогда одновременно с ffmpeg**; swap 2 GB. Замер пика — I5.
- **Доступ Infra к серверу** — только через ключи и команды, которые Ganjali выполняет сам или одобряет; никаких паролей и приватных ключей через чат.
- I1 — сейчас (сервер готов); I2 — после статуса Active зоны.

**Отклонённая альтернатива — Hetzner Object Storage (медиа) и Storage Box BX11 (бэкапы)**, предлагалась 22.12 как вариант A/B:
1. У бакета Object Storage нельзя задать свой домен → медиа шли бы с `*.your-objectstorage.com`, без WAF, кэша на краю и заголовков `nosniff`/CSP.
2. Проксировать видео и большие файлы с внешнего origin через Cloudflare нельзя по условиям CDN Cloudflare — то, ради чего выбран R2.
3. HLS не работает с presigned URL без переписывания плейлистов в api (или отказа от HLS для portal_only).
4. Бюджет: вариант A ≈ 393–408 ₼/год — выше лимита 300 ₼; вариант C ≈ 178–219 ₼.
5. Сервер, медиа и бэкапы оказались бы у одного провайдера: блокировка аккаунта задела бы и прод, и бэкапы.

**Infra внесла** (PLAN v11, `runbook-server.md`, `infra/server/`, `infra/cloudflared/`): скрипты I1 для Rocky Linux 10 (контейнерный тест на `rockylinux:10` проходит, повторный прогон `changed=0`); cloudflared на хосте (systemd); firewalld в два слоя с Hetzner Firewall; порядок I1 «сначала Tailscale»; бэкапы снова B2; деплой по digest с Environment `production`; ClamAV-helper 1,5 GB.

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

## 2026-12-21 — M3: вход, CMS, формы (Dev)

План — `docs/em/M3-plan.md` (схема, эндпоинты, матрица ролей, тесты).

- **Вход:**
  - argon2id (m=64 MiB, t=3, p=2);
  - TOTP RFC 6238 обязателен для всех ролей, один код срабатывает один раз;
  - вход одним запросом `POST /cms/login`; на любую ошибку один ответ `401 invalid_credentials`;
  - блокировка после 5 неудач за 15 минут, отдельно по аккаунту и по IP (HMAC); пауза растёт 1 → 2 → 4 … до 60 минут;
  - сессия: cookie `__Host-goyce_session` (в dev по http — `goyce_session` без Secure), HttpOnly, SameSite=Strict; 8 ч неактивности / 7 дней абсолютно;
  - CSRF-токен в заголовке плюс проверка `Origin`.
- **Первый админ — только CLI:** `api user create` (в dev: `docker compose exec api api user create …`; DSN собирается в Go из `DB_*`). Пароль вводится скрыто, секрет TOTP показывается один раз. Дефолтных паролей нет нигде; тесты генерируют пароли сами.
- **Журнал аудита:** только дописывание (`REVOKE UPDATE, DELETE, TRUNCATE` у `goyce_app`, PG-тест). Пишутся входы, неудачи, блокировки, правки с diff, workflow, связи, featured, пользователи, статусы заявок.
- **Публикация** по правилу прототипа «Mənbə və hüquq sahələri doldurulmadan material dərc edilə bilməz»: `rights` ≠ unknown/pending и хотя бы один источник (кроме страниц и самих источников).
- **Формы:** Turnstile (в dev — тестовые ключи Cloudflare из `dev-env`), honeypot `website`, rate limit, лимиты полей, согласие, хранение 12 месяцев (задача в `serve` и `api cleanup`).
- **[Dev, ждёт EM]** Отклонения от SECURITY.md §4 по требованиям EM:
  - argon2id вместо bcrypt;
  - TOTP для всех ролей;
  - сессия 8 ч / 7 дней.

  Новые runtime-зависимости `golang.org/x/crypto` и `golang.org/x/term`. Сам SECURITY.md не правил — предлагаю EM.
- **[Dev, ждёт EM]** Rate limit форм: 5 заявок сразу, дальше 1 в минуту с IP (token bucket). Это чуть мягче, чем «5 в 10 минут».
- **[Dev, ждёт Ganjali]** В «Əlaqə forması» добавлен обязательный чекбокс согласия: его требует SECURITY.md §5a, в прототипе его нет. В «Material təqdim et» зона загрузки файла из прототипа показана с пометкой, что файлы принимаются через карантин M3.5.
- **[Dev, ждёт Ganjali]** CMS по прототипу — внутри шапки и футера сайта: тёмный сайдбар, «Redaksiya iş masası», KPI, таблица с workflow-чипами, «İrəli → / ← Geri». Отличия от прототипа:
  - вместо селекта ролей «Rol:» (в макете это имитация) показан реальный e-mail и роль;
  - пятой роли «Müəllif / ekspert» нет: у EM четыре роли;
  - иконки сайдбара отделены от подписей, чтобы при 768–1023 px сайдбар сворачивался до иконок.
- **[Dev, ждёт EM]** Ограничения CMS этой версии:
  - форма редактирования строится по полям JSON элемента (подписи — имена полей);
  - новый элемент берёт форму существующего элемента того же вида;
  - производные значения (поиск, фасеты) пересчитываются для изменённого элемента; зависящие от связанных элементов обновятся при следующем `import`.
- **[Dev, ждёт EM]** Строки CMS лежат в общем `az.ts`, поэтому начальный JS вырос на ~2 KB gz. Вынести их в чанк CMS — в M4 вместе с per-route head.

## 2026-12-22 — M3.5: медиа-пайплайн (Dev)

- **Хранилище.** S3 через aws-sdk-go-v2, `endpoint` + path-style, без веток под конкретное хранилище. Dev — SeaweedFS 4.59, закреплён по digest, `127.0.0.1:8333`.
  - Ключи генерирует `dev-env`. Бакеты и CORS создаёт `api storage init`, который сам запускается при старте dev-стека.
  - `goyce-public` читается без ключа (как CDN), `goyce-protected` и `goyce-masters` — нет.
  - Контрактный тест (put/get/head/delete, Range, presign на 5 минут и отказ после истечения, анонимное чтение, CORS) прошёл на SeaweedFS локально и стоит отдельной CI-джобой `s3-contract`. Остановок по «фича не работает в SeaweedFS» не было.
- **Пайплайн:**
  - карантин (`QUARANTINE_DIR`, имя файла задаёт сервер);
  - тип определяется по magic bytes;
  - ffmpeg без сетевых протоколов и с таймаутами;
  - аудио: AAC 128k + 400 пиков волны;
  - видео: HLS 480p/720p, сегменты 10 с (720p, только если исходник выше), постер WebP;
  - изображения: WebP + AVIF 320/640/1280 без увеличения, EXIF удаляется;
  - PDF принимается только через ClamAV (`CLAMD_ADDR`, INSTREAM); без сканера PDF отклоняется;
  - оригинал всегда идёт в `goyce-masters` под ключом из хэша содержимого;
  - веб-версии: `open` → `goyce-public`, `portal_only` → `goyce-protected`; у остальных прав веб-копий нет.
- **Выдача:**
  - `open` — прямой URL (`MEDIA_PUBLIC_BASE`);
  - `portal_only` — путь `goyce-media-v1` с HMAC (общие тест-векторы Worker'а проходят). Для HLS `depth=3` — каталог ролика. `exp` округляется до 5 минут, чтобы кэш ответа API жил дольше;
  - в dev путь проверяет сам API под `/_media` с заголовками Worker'а, Vite проксирует;
  - `restricted` — presigned на 5 минут только из CMS (`GET /cms/media/{id}/original`, роли с `restricted_url`), с записью в аудит. В публичном API у таких материалов файлов нет никогда, оригиналы не отдаются никогда.
  - Подписанные URL в логи не попадают: подпись маскируется redaction-обработчиком.
- **CMS:**
  - загрузка в редакторе media (до 2 ГБ) → очередь в БД (`SKIP LOCKED`), обработчик в `api serve`;
  - статус «Emal», список версий, ссылка на оригинал.
- **Демо-медиа (только dev; `api media demo` отказывается вне development/staging, тест):**
  - с Commons — лицензия и автор переписаны со страницы файла:
    - «Saz (sonido del instrumento).ogg» — CC BY-SA 3.0, Poniol;
    - «Azerbaijan folk dance Uzundara.ogg» — PD-AZ-exempt;
    - «Ankara'da Saz ve Bağlamanın Öyküsü» (видео) — CC BY 3.0, YouTube, проверено LicenseReviewer, Dursun Şahin;
  - «Sarı gəlin» не взят: на Commons висит «No permission since».
  - Отдельных записей ашыгов с подтверждённой свободной лицензией на Commons не нашлось. Ни один файл не приписан ашыгу или хаве.
  - 12 seed-материалов «Nümunə» получили синтетические файлы (тон или тестовая таблица): так проверяются все права (open, portal_only, restricted).
- **[Dev, ждёт EM]** Новые runtime-зависимости:
  - `aws-sdk-go-v2` — было в задании EM;
  - `hls.js` (light) — плеер в Chrome и Firefox. Грузится лениво только на странице с видео, ~115 KB gz отдельным чанком; начальный JS не меняется.
- **[Dev, ждёт EM]** Смена `rights` у уже обработанного материала пока не переносит объекты между бакетами. API показывает только файлы из бакета, который соответствует текущим правам, поэтому утечки нет: после смены прав файл просто нужно загрузить заново. Перенос объектов — следующий шаг.
- **[Dev, ждёт EM]** ClamAV в dev-compose не поднят (контейнер ~1 GB RAM). Клиент clamd есть; без `CLAMD_ADDR` PDF отклоняются.
- **[Dev, ждёт EM]** Образ dev-API теперь `docker/dev-api.Dockerfile` (`golang:1.26` + ffmpeg из Debian), без pin по digest, как и раньше у `golang:1.26`.

## M3 extended — versions and trash (Dev, 2026-12-22)

- Version = full snapshot of the item (fields, editorial, workflow, relations) after every change, in `item_versions`. Restore takes fields and the editorial envelope only: restoring text must not publish, unpublish or rewire anything.
- Items that existed before history get a `baseline` version on their first change, so that change can be undone too.
- Delete → trash for super_admin and science_editor (new action `trash`); hard delete stays super_admin (`delete`) and also removes the versions. Published items must be archived first, as before.
- Restore from trash returns a draft; relations whose other end is gone are dropped and counted in the audit entry.
- `web.Site` reloads when `index.html` changes (once a second at most): with `docker compose up` the `site` service rebuilds dist while the API keeps running; a half-written build keeps the previous one serving.

## M3 extended — SEO, redirects, sitemap (Dev, 2026-12-22)

- SEO overrides live in `item_seo` (cascade with the item), not in the typed tables: one place for every kind, and the public head looks them up by kind/slug through a one-minute cache that every save invalidates.
- Redirects accept site paths only. A full address — even of this site — is refused: `//host` and `https://…` would make the manager an open redirect.
- The table stays flat: a new target that is itself redirected is followed to its end, and redirects pointing at the moved path are re-pointed. Loops are refused.
- Sitemap: cached 10 minutes on the server; «Yenidən qur» rebuilds it now. noindex pages are left out.

## M3 extended — site settings and dashboard (Dev, 2026-12-22)

- One table `site_settings` (key → JSON object, keys fixed by a CHECK: site, menu, footer, topbar, home, texts, pages) carries A3–A6. Values are validated in package cms; the database only guarantees a known key and an object.
- Settings are super_admin only (new action `settings`). Security policy and secrets are deliberately not settings.
- Maintenance answers 503 for pages only; the CMS stays open, so an editor can always switch it off.
- «Kontaktlar» on «Əlaqə» is filled from the settings, as in the prototype («Əlavə olunacaq» until set).
- **[Dev, ждёт Ganjali]** Two additions the prototype does not draw:
  - the announcement strip under the header (existing note colours: gold for info, pomegranate for warning);
  - social profiles as extra rows of the «Kontaktlar» panel.
  
  Both appear only when an admin fills them in.
- The CMS now opens on «Panel» (dashboard) instead of «Materiallar».

## M3 extended — menu, footer, topbar (Dev, 2026-12-22)

- The editors' menu is an override over the built-in navigation (`applyMenu`), not a replacement: a section added in code still appears, taxonomy sub-links from /meta stay live, and a broken or empty document changes nothing.
- The «Redaksiya girişi» link in the topbar is not editable, so no setting can lock editors out.

## M4.1 — memory (Dev, 2026-12-22)

- **API image.** `docker/api.Dockerfile` builds the binary at image-build time. Before this, the dev container compiled Go on every start, with a peak far over the 300 MB budget. Go hot reload is now `make dev-local` only; `docker/dev-api.Dockerfile` is removed.
- **Media worker.** It is its own container `media-worker`; `MEDIA_WORKER=off` on the API. A shell loop runs `api media worker --drain`, which works while there are jobs and then exits. The container holds only the shell in idle (~1 MB), and ffmpeg memory counts against its own 600 MB limit, not the API's. Demo media is queued, and its files written, in this container too.
- **ffmpeg.** Every run gets `-threads 2 -filter_threads 2`. Waveform peaks go through a temporary PCM file instead of RAM.
- **Demo media.** `media demo` and `media ingest` only queue jobs, so there is never a second transcoder.
- **Caches.** Every cache is bounded: rate-limit buckets (cap with eviction), redirects (≤ 5000 rows, the cache mirrors the table), SEO and public settings (mirror bounded tables, 1-minute / 30-second refresh), sitemap (one document), gzip of dist (bounded by the build).
- **[EM decided 2026-12-22: no windowing]** Long lists use `content-visibility: auto` on their cards instead of a windowing library. The DOM stays complete, so find-in-page, screen-reader counts and «load more» focus keep working. The heap test shows +1 MB over 50 rounds. Real windowing (`@tanstack/react-virtual`) only if EM wants it anyway; CMS tables are paged by 50.
- The memory CI job measures after a warm-up, because Postgres `shared_buffers` legitimately stays filled after load.
- k6: p95 is a threshold of the 200-VU smoke run (3 s on shared CI runners). The 10-minute memory run gates on errors (<1 %), not latency, because k6 shares the runner's CPUs with the stack.
- Public API answers and site pages go through a bounded LRU micro-cache: 30 s, ≤ 512 entries, ≤ 8 MB, ≤ 512 KB per entry, 200 answers only, key = URI + gzip. Concurrent misses for one key are coalesced. CMS edits show on the site within 30 s. The CMS API, search (rate-limited) and non-GET requests are never cached.
- api `cpus: 2.0` (the target server has 4 vCPU).

## CI economy (Dev, 2026-12-22, EM order)

- Job `changes` decides what a run checks:
  - docs-only or `*.md`-only PRs start no code job (only the Security workflow);
  - `research/` starts backend and PostgreSQL (imported data);
  - anything else starts the normal set.
- Every PR runs: backend unit, PostgreSQL, frontend (lint, types, unit), S3 contract, Playwright at 375/1024/1440 with axe and the heap test, and the Security workflow.
- `full` runs: on a PR to main with label `full`, daily at 02:17 UTC, or by hand (`workflow_dispatch`). They add Playwright at all 8 widths, Lighthouse, the Windows dev-env job and the memory job (k6). Thresholds unchanged.
- `concurrency` with `cancel-in-progress` was already in place. Go and npm caches were already on; Playwright browsers are now cached by version.
- A skipped job counts as passed for required checks. EM decides whether the `full` label is required before merging changes to compose, the media pipeline or performance code.
## M4.1 follow-up — EM decisions (2026-12-22)

- **Micro-cache invalidation.** Every successful mutating CMS request empties the public caches (API answers, site pages) and the sitemap cache at once: saves, publication, trash and restore, menus, settings, redirects, uploads. Emptying everything is simpler than tracking keys and is a superset of "the affected keys": a change to one item reaches lists, the home page and heads. The 30 s TTL stays as the fallback.
- **Never cached:**
  - requests carrying a CMS session cookie;
  - answers with `Set-Cookie` or `Cache-Control: private/no-store`;
  - answers containing a draft (`"isDraft":true`) or a restricted item;
  - `/api/v1/cms/*`;
  - non-GET requests, search (rate-limited), non-200 answers.

  The key is path + query + gzip + language (first `Accept-Language` tag).
- **Maintenance** answers 503 with `Retry-After: 3600` (tested).
- **Virtualization** is not needed; `content-visibility` stays.
- **ClamAV in production: variant (b).**
  - The media worker scans an upload with a one-off `clamscan` container while it processes it.
  - `freshclam` runs once a day as a short container writing to a shared signatures volume.
  - Nothing stays resident: 0 MB in idle.
  - Development keeps clamd in profile `scan`; the pipeline's ClamAV client is unchanged.
  - Handed to Infra: the prod compose service definitions and how the worker starts the container. A Docker socket in the worker is not acceptable, so Infra chooses the runner, e.g. a host-side helper or a separate scanner service that starts per job.

- **Каркас CMS (EM, 22.12):** CMS больше не вкладывается в публичный Layout прототипа: свой каркас и плотность рабочего инструмента на токенах прототипа. Это отклонение от блока «.cms» прототипа v2 по прямому решению EM. [Dev, ждёт Ganjali] — посмотреть скриншоты в MORNING.md.

- **Prod-образ (EM п.3, 22.12):** `docker/prod.Dockerfile` состоит из Go-бинарника, собранного сайта (`/app/web`) и ffmpeg на debian:bookworm-slim. Пользователь не root (uid 10001), есть HEALTHCHECK.
  - Node есть только в build-стадии; `scripts/check-prod-image.sh` в CI проверяет: Node нет, пользователь не root, архитектура бинарника правильная, данных research в образе нет.
  - CI собирает amd64 на ubuntu-24.04 и arm64 на ubuntu-24.04-arm нативно. Из main и по расписанию образ публикуется в `ghcr.io/ganjali717/goyche-ashig` с тегами `main` и `sha-<12>`, манифест multi-arch.
  - В production `api-run.sh` делает только migrate → storage init → serve: seed и импорт research — только для локального стека.
  - Размер около 800 MB, почти всё — ffmpeg и его библиотеки. Можно уменьшить статическим ffmpeg — [Dev, ждёт EM].
  - Для Infra: сервер только тянет образ (`docker compose pull && up -d`). Нужны env `DB_HOST` и `DB_*_PASSWORD` (или DSN), `BASE_URL`, ключи S3/R2, `MEDIA_HMAC_SECRET`. Тома: `MEDIA_DIR` и `QUARANTINE_DIR` (см. `.env.example`). Пакет ghcr сейчас приватный, серверу нужен read-токен — либо сделать пакет публичным; решает Ganjali.

- **GitHub Actions (EM, 22.12, финал):** решение «только бесплатный лимит» отменено, потому что Ganjali сделал репозиторий публичным: для публичных репо Actions бесплатны.
  - Возвращён полный CI с экономией времени: concurrency с cancel-in-progress, paths-фильтры для docs/ и research/, кэши.
  - На каждом PR с кодом: unit, линтеры, сканеры, Playwright 375/1024/1440, axe. compose-admin запускается по paths.
  - На метке `full` и раз в сутки: memory + k6, полный Playwright, Lighthouse, Windows.
  - Мерж — только по зелёному GitHub CI (`scripts/merge-green.sh`). `scripts/ci-full.sh` остаётся локальным инструментом и не является условием мержа.
  - `.gitleaks.toml`: правила по умолчанию плюс одно узкое исключение — тестовый вектор RFC 6238 в `auth_test.go`.
  - Публичность: в коде и docs нет IP серверов, личных e-mail и токенов. Проверено `git grep`: остались только адреса из документационных диапазонов и тестовые домены, а также публичный контакт портала info@goycheashig.az.
- **Образы (EM, 22.12; заменяет запись о prod-образе выше):** `docker/prod.Dockerfile` с двумя целями.
  - `api` — distroless static, nonroot, ~30 MB, без shell, Node и ffmpeg. Точка входа `api start` (migrate → storage init → serve), HEALTHCHECK через `api health`.
  - `worker` — debian-slim с ffmpeg, около 750 MB.
  - Go и Vite работают на `$BUILDPLATFORM` (`GOARCH=$TARGETARCH`), поэтому образ можно собрать и кросс-компиляцией. Это проверено локально: arm64 api собирается без QEMU.
  - CI собирает каждую архитектуру нативно: amd64 на ubuntu-24.04, arm64 на ubuntu-24.04-arm. Сборка и проверка — на PR, которые трогают стек.
  - Push в ghcr — из main и по тегам `v*`: образы `ghcr.io/ganjali717/goyche-ashig-api` и `ghcr.io/ganjali717/goyche-ashig-worker`, теги `main`/`vX` и `sha-<12>`, манифест multi-arch.
  - Пакеты нужно сделать публичными (настройку делает Ganjali/EM); тогда серверу токен не нужен.
  - `scripts/check-prod-image.sh IMAGE api|worker` проверяет файлы через `docker export`: нет Node, не root, ELF нужной архитектуры; у api есть сайт, нет ffmpeg и shell; у worker есть ffmpeg.
  - Образ `ghcr.io/ganjali717/goyche-ashig:main` из #66 больше не обновляется.
- **Тестовые пользователи для локальной разработки (EM по просьбе Ganjali, 22.12):** `demo-admin|science|content|media@goyce.local`, по одному на роль, с флагом `users.is_demo` (миграция 00008).
  - Пароль (20 символов) и TOTP-секрет (base32) — случайные, `dev-env.*` пишет их в `.env`. Дефолтных паролей нет.
  - Создаёт пользователей `api dev users` (запускается из `api-run.sh` после seed); операция идемпотентная, реальный аккаунт с тем же e-mail не трогается.
  - TOTP не отключается: `api dev totp` печатает настоящий код и только для is_demo-пользователей.
  - Вне development: `api dev …` отказывает, сервис отклоняет вход is_demo (`SetDemoLogin` включён только при `APP_ENV=development`).
  - Это смягчает прежнее правило «первый admin — только через CLI» только для локального стека. Для staging и production правило в силе.

- **YouTube как источник медиа (EM по просьбе Ganjali, 22.12):** у аудио и видео источник — «Fayl yüklə» или «YouTube linki».
  - Принимаются ссылки youtube.com/watch, youtu.be, /shorts и music.youtube.com. Хранятся только ID (11 символов) и секунда старта; сырая ссылка не сохраняется, `sourceUrl` = каноническая watch-ссылка.
  - Только rights=open: для portal_only, restricted, biblio_only и остальных бэк отказывает (тест).
  - Обязательны автор и лицензия, как у файлов.
  - Метаданные — oEmbed, только `https://www.youtube.com/oembed`: хост зашит, таймаут 5 с, редиректы не выполняются, ответ не больше 64 KB.
  - Раз в сутки (housekeeping) проверяется доступность: 401/403/404 → `unavailable`, на дашборде список «Video əlçatan deyil». Публичный API скрывает недоступные видео и YouTube у не-open материалов.
  - Плеер «лёгкий»: постер (наша копия обложки, см. «Обложки YouTube») и кнопка ▶; iframe youtube-nocookie грузится только по клику, коробка 16:9 (CLS 0). Подпись «YouTube · канал» со ссылкой на оригинал. Аудио работает так же.
- **CSP страниц сайта (22.12):** `web.CSP` — default/script 'self', для Turnstile `challenges.cloudflare.com`, `frame-src` youtube-nocookie и Turnstile, `img-src` — origins медиа из `MEDIA_PUBLIC_BASE` и `MEDIA_SIGNED_BASE`, `object-src 'none'`, `frame-ancestors 'none'`.
  - `style-src` пока с `'unsafe-inline'`: его снимет nonce-работа из п.5.
  - Тесты: unit-тест политики и Playwright (заголовок есть, на ключевых страницах нет нарушений).

- **Обложки YouTube — наша копия (EM 23.12):** до клика страница не делает ни одного запроса к YouTube, `i.ytimg.com` в `img-src` запрещён.
  - Воркер один раз скачивает `hqdefault.jpg` (хост зашит, без редиректов, до 2 MB), проверяет ClamAV, перекодирует в WebP и кладёт в публичный бакет. Без ответа сканера задание ждёт в статусе `scanning` (fail-closed). Само видео не скачивается.
  - Задание ставится, когда у материала появился или сменился ID видео (CMS и `api import`). Сохранение без изменения видео заданий не создаёт. Недостающие обложки ставит в очередь `api media research`.
  - В `media_files` это `poster` с `variant` = ID видео; API отдаёт `files.youtubePoster` только для текущего видео. Пока копии нет, показывается нейтральный постер.
  - Ждущая загрузка файла заданием на обложку не вытесняется.

- **ClamAV scan-dir, fail-closed (EM/Infra I3, 22.12):** в production нет clamd в сети и нет Docker-сокета в воркере.
  - Воркер и хост-хелпер общаются через каталог `SCAN_DIR`.
  - Контракт (`internal/media/scandir.go`):
    - воркер пишет `in/.{id}.part`, затем атомарно переименовывает в `in/{id}`; `{id}` — 32 hex;
    - хелпер (systemd path unit → одноразовый контейнер clamscan) сканирует, удаляет `in/{id}` и пишет `out/.{id}.json.part` → `out/{id}.json` с `{"status":"clean"|"infected"|"error","signature":"…"}`;
    - воркер ждёт до 5 минут, читает и удаляет ответ; при таймауте удаляет `in/{id}`.
  - Права: каталоги `in` и `out` должны быть доступны на запись и воркеру (uid 10001), и хелперу. Пути — на стороне Infra.
  - Выбор сканера: `SCAN_DIR`, иначе `CLAMD_ADDR` (dev-профиль `scan`), иначе сканера нет.
  - **Fail-closed:**
    - нет сканера, нет ответа, ответ `error` или clamd недоступен → `ErrScanPending`;
    - файл остаётся в карантине, задача получает статус `scanning` («Yoxlanılır»); ничего не сохраняется, не публикуется и не раздаётся; повтор через 10 минут (миграция 00009, `ClaimQueuedJob`);
    - `infected` → `failed`, файл удаляется.
    - PDF сканируется до любой записи в хранилище: оригинал в masters попадает только после «clean».
  - Тесты: `TestScanFailClosed` (нет сканера, молчащий хелпер, infected, clean).
- **Push образов в GHCR (I3, 22.12):** push теперь делает `buildx --push` (из того же кэша, `--provenance=false`) вместо `docker push` загруженного образа. На worker/arm64 тот путь дважды подряд дал «unknown blob».
  - На push и на imagetools — 3 попытки с паузами 15 и 45 с.
  - Smoke-тест повторяется один раз и только при сетевых ошибках curl (6/7/28/52/56).

- **Глоссарий EN/RU утверждён (Ganjali, 22.12):** RU aşıq → «ашуг» (1 ашуг / 2 ашуга / 5 ашугов); EN aşıq → «ashiq» (как в списке ЮНЕСКО «Art of Azerbaijani Ashiq»); EN ustad → «ustad», при первом упоминании на странице — «ustad (master)» (`{g:ustad.first}`); EN Göyçə → «Goycha». Единственный источник терминов — `frontend/src/i18n/glossary.ts`.
- **Лимиты времени CI (EM, 22.12):** «≤ 30 мин» — для джоб, которые идут на каждом PR. Для memory (только `full` и по расписанию, до 32 мин) подтверждён лимит 45 мин.
- **Staging: реальные данные, медиа-манифест (EM 22.12):**
  - `api seed` и `api media demo` («Nümunə») — только development. `api import` — development и staging, в production отказ (тест `TestImportAndSeedGates`). `scripts/api-run.sh` не запускает seed вне development.
  - `api import` вместе с пакетами читает `research/media/*.json` (`goyce-media-manifest/v1`, рядом с пакетами или каталог `media` аргументом).
  - Проверка записи: без `license` или `sourceUrl` (у commons/file ещё без `url` и `author`) запись отклоняется. YouTube принимается только для `rights=public` (open).
  - YouTube → черновик медиа, источник «Yoxlanılır», rights=open. В `youtube` записываются ID и название с каналом из oEmbed; канал идёт в `author`. Все заметки (note, licenseNote, relevance, performerName, несвязанные ссылки, файл-источник) → заметка редактора.
  - Связи с ашыгами:
    - `about` → `about` media → ashiq (новая форма связи; карточка показывается на странице ашыга);
    - `performed` и `featured` → `participant`, роль в заметке связи.
  - Хава: `recording_of`, по slug или по однозначному названию; иначе — в заметку.
  - Идемпотентно по youtubeId: карточка, которая уже есть, не перезаписывается (правки редактора сохраняются).
  - commons/file: читаются и проверяются, в отчёте они как «ждут пайплайн», загрузка — следующим PR, когда будет `S3_ENDPOINT`.
- **YouTube не сохранялся в PostgreSQL (баг #72, исправлен):** миграция 00010 добавляет `media_assets.youtube jsonb` с индексом по ID.
- **Бакеты из конфигурации, staging fail-fast (EM/Infra, 22.12):** имена бакетов задают `S3_BUCKET_PUBLIC`, `S3_BUCKET_PROTECTED` и `S3_BUCKET_MASTERS`.
  - По умолчанию: `goyce-public`, `goyce-protected`, `goyce-masters`. На staging используются `goyce-*-staging`.
  - Значения по умолчанию есть только в `internal/config`. Тест `TestNoBucketNameInCode` проверяет, что больше нигде в коде имён нет.
  - Config проверяет имена: 3–63 символа a-z 0-9 . -, все три разные.
  - `api storage init` (и `api start`):
    - в development создаёт бакеты и ставит CORS на публичный;
    - в staging и production только делает HeadBucket всех трёх и ничего не создаёт;
    - нет бакета или доступа → понятная ошибка и выход;
    - CORS в staging и production настраивает Infra.
  - Тест: `TestStorageInitCreatesBucketsOnlyInDevelopment`.
- **Справочники — системные данные (EM 22.12):** `api reference sync` добавляет недостающие термины: жанры стихов, типы публикаций, медиа, архива, категории новостей и уроков. Источник — `internal/seed/data/taxonomies.json`, функция `seed.Reference`.
  - Команда ничего не переименовывает, не переупорядочивает и не удаляет: `INSERT … ON CONFLICT DO NOTHING`, правки редакторов остаются.
  - Запускается во всех окружениях после migrate:
    - `api start` (образ prod и staging), если задан DATABASE_URL;
    - `scripts/api-run.sh` (локальный стек).
  - `api seed` остаётся только для development.
  - Типы связей заданы в коде (`domain.RelationType`), в базе их нет.
  - Тест: `TestReferenceSync`.
- **Research-импорт не перезаписывает правки людей (EM 22.12):** правило в `research.KeepEditorChanges`, оно применяется и к пакетам, и к медиа-манифесту.
  - Нового элемента в базе нет → он создаётся черновиком.
  - Элемент есть, но редакторы его не трогали (нет `item_versions`) → обновляется из research. Workflow остаётся тем, что в базе.
  - Элемент правили в CMS (сохранение, смена статуса, связи, восстановление — всё это пишет версию) → пропускается. В отчёт импорта идут поля, где research отличается.
  - Элемент в корзине → заново не создаётся.
  - Связи от пропущенных элементов и к удалённым не импортируются.
  - Тест: `TestImportKeepsEditorChanges` (PostgreSQL).
- **Ссылки манифеста на ашыгов** ищутся по research-id, а если не нашлись — по slug (с префиксом `ashiq-` и без).
- **Шкала отступов `--sp-*` (EM 23.12):** в `tokens.css` 36 токенов, по одному на каждое значение, которое реально используется в margin/padding/gap. Имя — размер в px (`--sp-8` = 8px).
  - Все такие px в CSS (публичная часть и CMS) заменены на `var(--sp-*)`, отрицательные — на `calc(-1 * var(--sp-N))`.
  - Визуальный дифф: 0 из 108 снимков.
  - `stylelint.config.js` запрещает голые px в margin/padding/gap (кроме 0 и 1px). Проверка `npm run lint:css` стоит в CI.
  - Следующий шаг (на утверждение Ganjali, меняет вид): свести редкие значения (3, 5, 7, 9, 11, 13, 38, 52, 78, 92) к ближайшим шагам шкалы.
- **`api media research` через Commons API (EM 23.12):**
  - Адрес картинки даёт API Commons (`prop=imageinfo`, `iiprop=url|mime`, `iiurlwidth=1920`, до 50 имён за запрос), а не склейка из md5. Хост зашит, редиректы не выполняются. Скачивается `thumburl`; для SVG — только PNG-рендер, сам SVG не берётся.
  - Рендеры Commons лежат на `thumb.wikimedia.org`, поэтому разрешены два хоста: `upload.` и `thumb.wikimedia.org`.
  - Ошибка на одном файле не останавливает прогон. В сводке `mirrored`, `already`, `skipped` с причинами и `failed`; код выхода не 0, только если `failed` > 0. Повторный запуск берёт только незавершённое.
  - Без ffmpeg (образ `api`) команда сразу отвечает «run the command in media-worker».
  - Миграция 00012: `images.url` — любой абсолютный http(s)-адрес, чтобы картинка могла указывать на наш бакет.
  - Файлы, которых нет на Commons, ищутся через API az.wikipedia (EM 23.12). Берётся только свободная лицензия (CC0, CC BY, CC BY-SA, PD) по `extmetadata`, проверка одна и та же для Commons и az.wikipedia. Поле `Copyrighted` не используется: в az.wikipedia оно `True` и у PD.
  - Несвободная (`not_free`), ненайденная (`not_found`) или SVG без PNG: картинка уходит в архив и на сайте не показывается. Если следующий прогон сможет её взять, она вернётся черновиком.
  - 23.12 проверено: четыре файла только из az.wikipedia имеют PD, остальные — CC или PD на Commons.
  - **Скан до публикации (EM 23.12):** оригинал проверяет ClamAV, и только потом копия попадает в публичный бакет. Нет сканера — команда не запускается; нет ответа — `failed`, повтор следующим прогоном. Заражённая картинка удаляется и скрывается.
  - Картинки, опубликованные до этого правила, следующий прогон проверяет один раз (`rescanned`). Отметки о проверке лежат в masters: `research/scanned/*.txt`.
  - [Dev, ждёт EM]: обычные загрузки картинок, аудио и видео через CMS ClamAV не проходят, их обезвреживает перекодирование (SECURITY.md §5, п.4). Сканируется только PDF. Распространять ли скан на все загрузки — решение EM: файлы больше 512 MB сканер не проверяет, и они застрянут в карантине.
  - Миграция 00013: `images.url` — только https; http разрешён лишь для localhost, это хранилище локального стека.
