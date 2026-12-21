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
