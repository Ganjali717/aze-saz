# Инвентарь API v1 — по прототипу v2 и ТЗ

> Базовый путь: `/api/v1`. Списки возвращают `{items, total, facets}` и принимают `limit` и `offset`. Ошибки — `{error:{code,message}}`.
> Публичное API отдаёт только `published`. Этот файл — источник для `docs/api/openapi.yaml`.

## Итог

| Группа | Маршрутов | Этап |
|---|---|---|
| Система | 3 | M0–M1 |
| Публичное чтение | 36 | M1 |
| Медиа и файлы (стрим, скачивание) | 4 | M3.5 |
| Публичные формы | 3 | M1 (без файлов), M3.5 (с файлами) |
| Auth | 5 | M3 |
| CMS | 20 | M3 |
| **MVP всего** | **71** | |
| Позже (подписка, .ics, настройки, импорт/экспорт) | 8 | после MVP |
| Не API: `/sitemap.xml`, `/robots.txt`, SPA + SEO-мета | 3 | M4 |

CMS-маршруты для контента обобщённые: `/cms/{kind}`. 7 маршрутов обслуживают 12 типов контента: ashiq, hava, poem, publication, media, notation, place, source, news, lesson, archive, page. Валидация, обязательные поля и права зависят от `kind`.

## 1. Система (3)

| # | Метод | Путь | Экран / назначение |
|---|---|---|---|
| 1 | GET | `/health` | liveness ✅ уже есть |
| 2 | GET | `/ready` | readiness (БД, диск) |
| 3 | GET | `/meta` | enum'ы и подписи: статусы источника и прав, workflow, роли, жанры, периоды, типы; меню и счётчики для quick-карточек |

## 2. Публичное чтение (36)

**Главная**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 4 | GET | `/home` | избранный ашуг, «хава недели», 4 издания, 3 медиа, 3 новости, счётчики разделов |

**Ашуги**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 5 | GET | `/ashiqs` | `q, role, period, place, letter, genre, sort`; фасеты с количеством; буквы алфавита, по которым есть записи |
| 6 | GET | `/ashiqs/{slug}` | профиль: шапка, факты, учитель и ученики, счётчики вкладок |
| 7 | GET | `/ashiqs/{slug}/poems` | вкладка «Şeirlər» |
| 8 | GET | `/ashiqs/{slug}/havas` | вкладка «Havalar» с **типом связи**: created / performed / attributed |
| 9 | GET | `/ashiqs/{slug}/media` | вкладка «Audio-video» |
| 10 | GET | `/ashiqs/{slug}/publications` | вкладка «Nəşrlər» |
| 11 | GET | `/ashiqs/{slug}/sources` | вкладка «Mənbələr» |
| 12 | GET | `/lineage` | граф: узлы и рёбра teacher_of / family_of со статусом связи |

**Хавы**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 13 | GET | `/havas` | `q, has, group, performer`; фасеты |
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
| 25 | GET | `/media` | `type, kind`; фасеты |
| 26 | GET | `/media/{slug}` | метаданные, участник, права, транскрипт |
| 27 | GET | `/notations` | страница «Notlar» |

**Гёйча, архив, обучение, новости**

| # | Метод | Путь | Что отдаёт |
|---|---|---|---|
| 28 | GET | `/places` | карта: точки и период |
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
| 36 | GET | `/pages/{slug}` | контентные страницы: Göyçə (coğrafiya, mühit, məclis, folklor) и Haqqında (missiya, redaksiya, tərəfdaşlar, hüquq): партнёры и состав редакции тоже здесь |
| 37 | GET | `/sources/{id}` | модалка источника |
| 38 | GET | `/search` | `q, type, limit`; группы по типу и счётчики. Один эндпоинт и для оверлея Ctrl+K, и для страницы поиска |
| 39 | GET | `/glossary` | терминологический словарь (ТЗ §14) |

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
