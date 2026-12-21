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
