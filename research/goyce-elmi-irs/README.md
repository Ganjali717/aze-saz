# Göyçə и Elmi irs: пакет данных (черновик для редакции)

Собрано 21.12.2026 для разделов меню **Elmi irs** (Kitab, Monoqrafiya, Məqalə, Dissertasiya, Konfrans materialı, Arxiv mənbəsi, Biblioqrafik qeyd) и **Göyçə** (Ümumi məlumat, Rayonlar, Mədəni mühit, Aşıq məclisləri, Tarixi fotoşəkillər). Дополняет пакет `research/wiki-goyce-ashiqs` (ашыги и связи); идентификаторы ашыгов и сёл общие.

Всё в модели портала со статусами `workflow=draft` и `sourceStatus=checking`. В портал попадает только через импорт и проверку научной редакцией.

## Файлы (`data/`)

| Файл | Раздел меню | Что | Кол-во |
|---|---|---|---|
| `publications.json` | Elmi irs | Библиография: `pubType`, автор, год, издательство/журнал, страницы, ISBN; `about` — связанные ашыги; `aboutGoyce` — тема Göyçə; `rights=biblio_only` | 503: 261 məqalə, 155 kitab, 19 dissertasiya, 18 monoqrafiya, 18 biblioqrafik qeyd, 4 konfrans, 28 digər |
| `places.json` | Göyçə → Rayonlar / kəndlər | Mahal → 5 советских района (Basarkeçər, Çəmbərək, Aşağı Qaranlıq, Kəvər, Yelenovka) → 126 сёл: историческое и современное имя, армянское имя, координаты, свидетельства переименований и численности населения, уроженцы | 132 |
| `goyce-overview.json` | Göyçə → Ümumi məlumat | 13 фактов, у каждого источник. Также список сёл по камеральному описанию Шопена (1829–1832, 62 названия) и сёл, разрушенных в войнах 1826–1829 (27) | — |
| `havas-goyce.json` | Göyçə → Mədəni mühit | Хавы, связанные с Göyçə, с типом связи из модели (`created` / `performed` / `attributed`), строем (pərdə/kök) и формой стиха | 23 |
| `asiq-meclisleri.json` | Göyçə → Aşıq məclisləri | Факты о структуре меджлиса (divani → … → duvaqqapma, deyişmə, dastan gecəsi), строи саза | 7 фактов |
| `images.json` | Göyçə → Tarixi fotoşəkillər | Изображения из статей с проверенной лицензией: `usable=true` — PD/CC/GFDL (портреты Ələsgər, İslam Yusifov, İdris; карта Кавказа 1858; карты районов 1989; фото); остальные `rights=pending` | 56, из них 28 usable |
| `poems-elesger-index.json` | (Şeirlər, задел) | Указатель стихов Aşıq Ələsgər по жанрам: только название, жанр и ссылка, **без текстов** | 168 |
| `music-on-elesger-poems.json` | (Media/Notation, задел) | Песни и романсы композиторов на стихи Ələsgər | 88 |

## Источники

- **az.wikipedia + Wikidata** (CC BY-SA / CC0): статьи «Göyçə mahalı», «Göyçə gölü», «Aşıq havaları», 94 статьи о сёлах (категория «Göyçə kəndləri»), районы. Только факты и ссылки на ревизии, без текста статей.
- **Respublika Gənclər Kitabxanası, e-база «Aşıq Ələsgər-200»** (`ryl.az`): библиографические описания — книги, статьи, диссертации и авторефераты, ноты. Аннотации библиотеки не копировались.
- **dede-alesker.com** (сайт «Ələsgər ocağı»): монографии, диссертации, научные статьи, список стихов. PDF-файлы сайта не скачивались и не размещаются: в пакете только ссылки.
- **«Explanatory dictionary of ashyg art»** (`ashygart.musigi-dunya.az`): хавы, их создатели и строи, термины меджлиса. Определения пересказаны в фактах, текст словаря не копировался.

## Флаги для редакции

- **Озеро:** площадь в az.wikipedia 1400 км², в Wikidata ≈1270 км².
- **Сёла:** у Babacan и Cil Wikidata указывает два района; у Ağverən, Azadxarabası, Şorəli район не определён; сёла только из списка Шопена — без района и координат.
- **Хавы:** «Yastı Şərili / Nəcəfi» — в словаре просто «Aşıq Nəcəf», какой именно, нужно уточнить; «Ələsgəri» создал Aşıq Haqverdi Talıboğlu — своей записи у него нет (кандидат); «Vurğunu» — Aşıq Ədalət Nəsibov (кандидат).
- **Публикации:**
  - 24 помечены `possibleDuplicateOf` — одна и та же книга с разным написанием автора;
  - многие публикации из библиографии Ələsgər лишь упоминают его, поэтому `aboutGoyce` и `about` нужно отфильтровать;
  - ключевые для Göyçə диссертации: H. İsmayılov «Göyçə aşıq mühiti: təşəkkülü və inkişaf yolları» (2003/2004), Z. Məhərrəmov «XX əsr Göyçə aşıq mühiti (1920–1950)» (1998), İ. Ələsgərov «Aşıq Ələsgər və XIX əsr Göyçə aşıqları» (1972), A. Məmmədov «Göyçəli Aşıq Nəcəfin həyat və yaradıcılığı» (2017).
- **Aşıq məclisləri:** в открытых источниках только общеазербайджанская картина. Местные особенности Göyçə требуют полевых материалов и текста редакции.
- **Arxiv mənbəsi:** архивных записей в открытых источниках почти нет. Источник — книги Nazir Əhmədli по архивным документам (есть в `publications.json`); фонды архивов нужно запросить у редакции и заказчика.

## Повторить

`scripts/`: `villages.py` (сёла) → `biblio.py` (библиотечная база) → `parse_da.py` (dede-alesker.com) → `assemble.py`. Кэш страниц в репозиторий не кладётся.
