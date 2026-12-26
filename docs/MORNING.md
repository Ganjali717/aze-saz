# Утренний отчёт

Обновлено 26.12.2026.

## 0. Состояние на 26.12

**Staging:** `main` `0830239` (все PR по #271 включительно), деплой 26.12 прошёл, CI и Security зелёные.

**Ждут мержа** (в этом порядке):

| PR | Что | Кто мержит |
|---|---|---|
| #276 | `security:` письма CMS: HTML + текст, стиль сайта, один язык. Включает #272 (письмо «2FA sıfırlandı») | **EM** |
| #273 | Автор 3D-модели балабана: Ganjali İmanov | EM или Ganjali |
| #274 | Zurna с 3D-моделью (стоит на #273) | EM или Ganjali |
| #275 | Nağara с 3D-моделью (стоит на #274) | EM или Ganjali |

**Почта:** после мержа #276 проверить настоящую доставку в Gmail на staging. Worker и `api` обновляются вместе (`HANDOVER.md`, «Почта через Cloudflare»).

### Issue из проверки QA

| Issue | PR | Состояние |
|---|---|---|
| #249 Библиотека: список пропадает | #252 | ✓ |
| #220 Исторические фото | #253 | ✓ на staging видны все 27 |
| #221 Шапка 1240–1480 px | #254 | ✓ |
| #223 Заголовки книги среди стихов | #255, #266 | ✓ скрыты и остальные стихи без текста |
| #222 Связи хава ↔ ашыг без источника | #256 | ✓ 7 связей скрыты, список для редакции в PR |
| #219 Форма и Turnstile | #257, #260 | ✗ открыт: ошибки ключа больше нет, отправку должен проверить человек |
| #224, #225 Радио | #258 | ✓ играющий ролик YouTube радио не останавливает |
| #226, #227, #238 | #259 | ✓ |
| #239, #240, #245, #246, #247 | #260 | ✓ |
| #231, #241, #248 | #261 | ✓ |
| #229 Картинка для соцсетей, sitemap | #262 | ✓ картинку `share.jpg` должен утвердить Ganjali |
| #244 Мелкий текст и цели | #264 | ✓ точки на карте остались 24 px |
| #228 Длинная страница ашыга | #265 | ✓ |
| #230 Адреса EN и RU | #270 | ✓ |
| #243 Cache-Control на cdn | — | закрыт QA: ошибка измерения, кэш работает |
| #232 Дубли в библиотеке | #263 частично | ✗ открыт: нужна редакция |
| #233 Подписи к фото | #263 частично | ✗ открыт: нужна редакция |
| #234 Сёла: дубли и координаты | — | ✗ открыт: вопрос владельцу |
| #235 Права на Ruhani и Urfani | — | ✗ открыт: вопрос владельцу |
| #236 Карта на телефоне | — | ✗ открыт: загружать карту по нажатию? |
| #237 Счётчик Cloudflare и CSP | — | ✗ открыт: разрешить счётчик или выключить его |
| #242 Мёртвые внешние ссылки | — | ✗ открыт: нужна редакция |

### Нужны решения

**Ganjali**
1. Zurna и nağara: редакции проверить слова «Tağalaq», «Kəndir», «Dəri üz», «Yoğun / Nazik çubuq» и число передних отверстий зурны: музей пишет 7, AZSTAND 8, в модели 8.
2. Утвердить `share.jpg` (#262) и блок «Həftənin aşığı».
3. #236: карта на телефоне только по нажатию?
4. Turnstile показывает английский текст на азербайджанской странице: своего перевода у него, похоже, нет. Оставить или поставить турецкий?

**EM**
1. #276: ревью и мерж, #272 после него закрыть.
2. PDF отдаёт сам `api`, а `ARCHITECTURE.md` §8 описывает другое: поправить документ или код?

**Раньше:** интервалы строев саза, права `saz.glb` (автор — Ganjali İmanov), вычитка переводов. **До открытия сайта:** проверка восстановления из бэкапа (Infra).

**Что сделано и чего нет:** таблица в `docs/em/PROGRESS.md`. **Владельцу:** `docs/OWNER-GUIDE.md`. **Сопровождению:** `docs/HANDOVER.md`.

## 1. От чистого clone до сайта (Windows)

Нужны Git и Docker Desktop (запущен). В PowerShell:

```powershell
git clone https://github.com/Ganjali717/goyche-ashig.git
cd goyche-ashig
powershell -ExecutionPolicy Bypass -File scripts\dev-env.ps1
docker compose up -d
```

- **Первый запуск: 5–10 минут.** Скачиваются образы, Go-модули и npm-пакеты. Затем API сам делает `migrate → seed → import` (все найденные данные как черновики) и `storage init`.
- Демо-медиа обрабатываются в фоне ещё около 10 минут: 3 файла Wikimedia Commons и 12 синтетических «Nümunə». Видео Commons перекодируется дольше всего, ~8 минут. Пока идёт обработка, у материала нет плеера.
- Сайт: http://localhost:8080 — продакшен-путь: сервис `site` собирает сайт, API отдаёт его с per-route `<title>`/meta, gzip и preload. API: http://localhost:8080/api/v1/health.
- Для работы над фронтендом с горячей перезагрузкой: `docker compose --profile dev up -d` — Vite на http://localhost:5173.
- Готовность: `docker compose logs -f api` → строка `api listening`, затем строки `media processed`.
- Остановить: `docker compose down`. База и медиа остаются в томах; удалить всё: `docker compose down -v`.

**Память Docker на Windows.** Создайте файл `%UserProfile%\.wslconfig`:

```ini
[wsl2]
memory=3GB
processors=2
swap=2GB
```

После этого выполните `wsl --shutdown` и запустите Docker Desktop снова. Стек без ClamAV занимает в простое ~250–300 MB.

**Сервисы `docker compose up`:**

- `api` — сайт и API на :8080;
- `media-worker` — ffmpeg, по одной задаче;
- `postgres`;
- `s3` (SeaweedFS);
- `site` — собирает сайт и завершается.

ClamAV — только `docker compose --profile scan up -d`, ~1 GB.

Сайт открыт только на этом компьютере: порт `127.0.0.1:8080`, из локальной сети он не виден.

**Если порт занят.** Postgres больше не публикуется на хосте: API ходит к нему по внутренней сети Docker, поэтому занятый или зарезервированный 5432 не мешает `docker compose up`. Для DBeaver/psql:

- запустите `docker compose --profile db up -d`;
- подключайтесь к `127.0.0.1:15432`;
- другой порт задаётся строкой `PG_HOST_PORT=…` в `.env`.

Свои правки портов и томов кладите в `docker-compose.override.yml`: он в `.gitignore`.

**Окончания строк.** `.gitattributes` держит `*.sh` и Dockerfile в LF даже при `core.autocrlf=true`, поэтому контейнеры (s3, api, postgres-init) стартуют. Если репозиторий клонирован до этого исправления: `git pull`, затем `git rm --cached -r -q . && git reset --hard`.

**Запасной путь, если `dev-env.ps1` не сработал:** Git Bash в папке проекта → `sh scripts/dev-env.sh`, затем `docker compose up -d`.

`dev-env` создаёт `.env`:

- случайные пароли базы;
- `AUTH_KEY`;
- ключи SeaweedFS;
- `MEDIA_HMAC_SECRET`;
- тестовые ключи Cloudflare Turnstile.

Повторный запуск ничего не меняет, только дописывает недостающее. `.env` в git не попадает. CI на `windows-latest` проверяет, что все переменные на месте и секреты случайные.

## 2. Первый администратор и вход в CMS

Администратор создаётся только из терминала. Пароль вводите вы, при вводе он не показывается. Команда выполняется внутри контейнера `api`; адрес базы собирается из `DB_*` в `.env`, ничего настраивать не нужно:

```powershell
docker compose exec api api user create --email ВАШ_EMAIL --role super_admin
```

1. Дважды введите пароль, не короче 12 символов.
2. Откройте http://localhost:8080/cms/login и введите e-mail и пароль. Секрета в терминале больше нет.
3. Отсканируйте QR на экране в Google Authenticator или Aegis и введите 6-значный код.
4. Сохраните 10 резервных кодов: они показываются один раз.

Другие команды:

- `docker compose exec api api user list`;
- `docker compose exec api api user set-password --email …`;
- `docker compose exec api api user reset-totp --email …` — если потерян телефон: приложение подключается заново при следующем входе.

После 5 неверных попыток вход блокируется на 1 минуту, следующие блокировки длиннее; достаточно подождать.

Остальных редакторов тоже создаёт `api user create` с ролью `science_editor`, `content_editor` или `media_archivist`. Роль и активность меняются в CMS → «İstifadəçilər».

**Как теперь выглядит CMS.** У CMS свой каркас, без шапки, меню и футера сайта:

- сверху компактная полоса: «Redaksiya», поиск по CMS (Ctrl+K), «Sayta keç ↗» (откроет сайт в новой вкладке), язык и меню пользователя с «Çıxış»;
- слева панель разделов: кнопка «Paneli yığ» сворачивает её до иконок, на экранах уже 1024 px она выезжает по кнопке ☰;
- все подписи на азербайджанском.

Скриншоты (данные-заглушки):

![Panel, 1440](screens/cms-panel-1440.webp)
![Materiallar, 1440](screens/cms-material-1440.webp)
![Panel, 1920](screens/cms-panel-1920.webp)
![Materiallar, 1920](screens/cms-material-1920.webp)

### Тестовый вход (только локально)

`docker compose up` в development сам создаёт по одному тестовому пользователю на каждую роль:

| E-mail | Роль |
|---|---|
| demo-admin@goyce.local | super_admin |
| demo-science@goyce.local | science_editor |
| demo-content@goyce.local | content_editor |
| demo-media@goyce.local | media_archivist |

- **Пароль** один для всех: строка `DEV_DEMO_PASSWORD=` в файле `.env` рядом с `docker-compose.yml`. Её генерирует `dev-env.ps1` / `dev-env.sh`; в git этот файл не попадает.
- **Код 2FA** настоящий, отключить его нельзя. Получить код: `docker compose exec api api dev totp --email demo-admin@goyce.local`; команда печатает 6 цифр и сколько секунд код ещё действует.
- Список пользователей и где лежит пароль: `docker compose exec api api dev creds`.
- В CMS у этих пользователей бейдж «Demo». Вне `APP_ENV=development` они не создаются, команды `api dev …` отказывают, а их вход отклоняется.
- Если `.env` создан раньше этого изменения, запустите `dev-env.ps1` ещё раз: он допишет недостающие строки, а существующие не тронет.

## 3. Что проверить

| Раздел | Ссылка | Что должно быть |
|---|---|---|
| Главная | http://localhost:8080/ | герой, поиск, счётчики, seçilmişlər, анатомия саза |
| Aşıqlar | http://localhost:8080/ashiqlar | ашыги из импорта (бейдж «Yoxlanılır» у черновиков), фильтры (на телефоне — drawer) |
| Профиль Ələsgər | http://localhost:8080/ashiq/elesger | вкладки, связи, источники |
| Хава с плеером | http://localhost:8080/hava/goyce-gulu | плеер в шапке паспорта (синтетический «Nümunə») |
| Аудио Commons | http://localhost:8080/media/saz-sesi-commons | плеер с волной, лицензия, автор, ссылка на источник |
| Видео Commons | http://localhost:8080/media/saz-ve-baglama-hekayesi-commons | HLS-видео 480/720 (после ~8 мин обработки) |
| Медиа-архив | http://localhost:8080/media | список; у `restricted` плеера нет |
| Kitablar və məqalələr | http://localhost:8080/kitabxana | публикации из импорта |
| Göyçə | http://localhost:8080/goyce | факты, районы, хавы, фото Commons |
| Поиск | Ctrl+K в шапке или http://localhost:8080/axtaris?q=Ələsgər | оверлей, результаты |
| Формы | http://localhost:8080/haqqinda/teqdim, /haqqinda/elaqe | отправка → заявка в CMS → «Moderasiya» |
| CMS: вход | http://localhost:8080/cms/login | e-mail + пароль + код |
| CMS: материалы | http://localhost:8080/cms/material | KPI по статусам, поиск, фильтры, workflow |
| CMS: редактор | клик по материалу | поля, права, источники, связи, история |
| CMS: медиа | материал типа media → «Fayl» | загрузка файла → статус обработки → плеер |
| CMS: модерация | http://localhost:8080/cms/moderasiya | заявки из форм |
| CMS: аудит | http://localhost:8080/cms/audit | каждое действие с «было / стало», экспорт JSON |
| CMS: версии | редактор → панель «Versiyalar» | каждая версия, разница с текущей, «Bu versiyanı bərpa et» |
| CMS: SEO | редактор → «Axtarış sistemləri (SEO)»; http://localhost:8080/cms/seo | превью сниппета, noindex; 301-редиректы (смена slug добавляет сама), «Yenidən qur» для sitemap |
| CMS: корзина | http://localhost:8080/cms/zibil | удалённые материалы; «Bərpa et», «Həmişəlik sil» (только super_admin) |
| CMS: пользователи | http://localhost:8080/cms/istifadeci | роли, отключение (себя менять нельзя) |
| CMS: панель | http://localhost:8080/cms/panel | счётчики по статусам и типам, входящие, корзина, редиректы, последние изменения |
| CMS: меню | http://localhost:8080/cms/menyu | super_admin: порядок/скрытие/названия разделов, ссылки мега-меню, футер, топбар |
| CMS: настройки | http://localhost:8080/cms/ayarlar | super_admin: контакты, соцсети, баннер, режим обслуживания; seçilmişlər главной |

### Скриншоты

Телефон (390 px) и планшет (820 px), сняты с чистого clone на реальных данных Postgres:

| | Телефон | Планшет |
|---|---|---|
| Главная | [phone-home](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/phone-home.png) | [tablet-home](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/tablet-home.png) |
| Aşıqlar | [phone-ashiqlar](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/phone-ashiqlar.png) | [tablet-ashiqlar](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/tablet-ashiqlar.png) |
| Ələsgər | [phone-elesger](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/phone-elesger.png) | [tablet-elesger](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/tablet-elesger.png) |
| Хава + плеер | [phone-hava](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/phone-hava.png) | [tablet-hava](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/tablet-hava.png) |
| Медиа | [phone-media](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/phone-media.png) | [tablet-media](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/morning/tablet-media.png) |

CMS (1440 / 1024 / 390), ветка `assets/pr-screenshots`, папка `m3/`:

- [materiallar](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/m3/desk-1440.png);
- [redaktor](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/m3/editor-1440.png);
- [moderasiya](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/m3/inbox-1440.png);
- [audit](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/m3/audit-1440.png);
- [giriş](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/m3/login-1440.png);
- CMS на телефоне: [desk-390](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/m3/desk-390.png).

Медиа, папка `m35/`:

- [аудио](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/m35/media-audio-1440.png);
- [видео](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/m35/media-video-1440.png);
- [restricted без плеера](https://github.com/Ganjali717/goyche-ashig/blob/assets/pr-screenshots/m35/media-restricted-1440.png).

## 4. Теги demo-N

Пушить теги в этой среде нельзя: прокси отвечает 403. Создайте их одной командой:

| Тег | SHA (main) | Что входит | Проверено с чистого clone |
|---|---|---|---|
| demo-1 | `50208ab` | M2.7, M2.7.1, M1.6, M2.8, M3 (вход, CMS, формы) | да: health, сайт, CMS 401, форма 202 |
| demo-2 | `15a45a2` | + M3.5 (SeaweedFS, ffmpeg, HLS, плееры, демо-медиа Commons) | да: стек поднялся, медиа обрабатываются |
| demo-3 | `decc437` | + per-route head (M4), M2.9 адаптивность, e2e/axe/Lighthouse в CI, gzip | да: health 200, сайт 200, API 200, CMS 401, медиа в обработке |
| demo-4 | `5581134` | + compose = продакшен-путь, «Nümunə aşıq», CMS: версии/корзина, SEO/301/sitemap, настройки/дашборд, меню/футер/топбар; M4.1 память | да: CI-джоба `memory` поднимает стек с нуля; локально стек поднят из рабочей копии |

```sh
git fetch origin && git tag demo-1 50208ab && git tag demo-2 15a45a2 && git tag demo-3 decc437 && git tag demo-4 5581134 && git push origin --tags
```

## 5. Состояние

**CMS: сохранение починено (23.12).** Создание и сохранение отвечали «invalid JSON body» для всех типов. Причин было две, обе исправлены (PROGRESS.md); теперь 14 типов проверяются в CI через браузер на настоящей базе.

**Картинки research (23.12).** `api media research` берёт адреса из API Commons, SVG — в виде PNG, одна ошибка не останавливает прогон.
- Запускать в `media-worker`: в контейнере `api` нет ffmpeg, команда об этом скажет.
- Чего нет на Commons, берётся из az.wikipedia, если лицензия свободная. Несвободные и ненайденные картинки на сайте не показываются.

**Новая админка, C1 (23.12).** Оболочка по макету V2Lovhe: колонка навигации, строка команд, нижняя панель на телефоне. Для подтверждения Ganjali:

| Макет | Наш экран, 1440 | 390 |
|---|---|---|
| ![Макет](screens/cms-v2/c1-panel-maket.webp) | ![1440](screens/cms-v2/c1-panel-1440.webp) | ![390](screens/cms-v2/c1-panel-390.webp) |

Ещё: [1024](screens/cms-v2/c1-panel-1024.webp), [768](screens/cms-v2/c1-panel-768.webp), [меню на телефоне](screens/cms-v2/c1-menyu-390.webp), [меню профиля](screens/cms-v2/c1-profil-menyusu.webp). Отклонения от макета перечислены в PROGRESS.md.

Вход (A01):

| Макет | Наш экран, 1440 | 390 |
|---|---|---|
| ![Макет](screens/cms-v2/c1-giris-maket.webp) | ![1440](screens/cms-v2/c1-giris-1440.webp) | ![390](screens/cms-v2/c1-giris-390.webp) |

Ещё: [первый шаг](screens/cms-v2/c1-giris-parol-1440.webp), [768](screens/cms-v2/c1-giris-768.webp).

Ctrl K и сообщения (на макете нарисовано только само сообщение, окна поиска нет):

| | 1440 | 390 |
|---|---|---|
| Ctrl K | ![1440](screens/cms-v2/c1-palitra-1440.webp) | ![390](screens/cms-v2/c1-palitra-390.webp) |
| Сообщение с «Geri al» | ![1440](screens/cms-v2/c1-bildiris-1440.webp) | ![390](screens/cms-v2/c1-bildiris-390.webp) |

**Новая админка, C2 (23.12).** Список материалов (A03). Отклонения от макета — в PROGRESS.md.

| Макет | Наш экран, 1440 | 390 |
|---|---|---|
| ![Макет](screens/cms-v2/c2-siyahi-maket.webp) | ![1440](screens/cms-v2/c2-siyahi-1440.webp) | ![390](screens/cms-v2/c2-siyahi-390.webp) |

Ещё: [1024](screens/cms-v2/c2-siyahi-1024.webp), [768](screens/cms-v2/c2-siyahi-768.webp), [меню фильтра](screens/cms-v2/c2-siyahi-filtr-390.webp).

Выделение и массовые действия (на макете не нарисованы): [1440](screens/cms-v2/c2-secim-1440.webp), [теги](screens/cms-v2/c2-secim-etiket-1440.webp), [390](screens/cms-v2/c2-secim-390.webp). [Görünüşlər](screens/cms-v2/c2-gorunusler-1280.webp). Импорт CSV: [1440](screens/cms-v2/c2-csv-1440.webp), [390](screens/cms-v2/c2-csv-390.webp).

«Yeni material» (A02):

| Макет | Наш экран, 1440 | 390 |
|---|---|---|
| ![Макет](screens/cms-v2/c2-yeni-maket.webp) | ![1440](screens/cms-v2/c2-yeni-1440.webp) | ![390](screens/cms-v2/c2-yeni-390.webp) |

Ещё: [768](screens/cms-v2/c2-yeni-768.webp), [несколько файлов](screens/cms-v2/c2-yeni-fayllar-1440.webp).

**C3, правка «Doluluq» (23.12).** Обязательные поля блокируют публикацию, рекомендуемые только входят в процент; для неизвестных дат есть флажок «Naməlum». Правила — в PROGRESS.md.

Редактор: [1440](screens/cms-v2/c3-redaktor-1440.webp), [390](screens/cms-v2/c3-redaktor-390.webp).

**C3, палитра админки (23.12).** Слева до, справа после: [панель](screens/cms-v2/c3-palitra-panel-1440.webp), [список](screens/cms-v2/c3-palitra-siyahi-1440.webp), [редактор](screens/cms-v2/c3-palitra-redaktor-1440.webp); на 390: [панель](screens/cms-v2/c3-palitra-panel-390.webp), [список](screens/cms-v2/c3-palitra-siyahi-390.webp), [редактор](screens/cms-v2/c3-palitra-redaktor-390.webp).

**C3, автосохранение (23.12).** Конфликт двух редакторов: [1440](screens/cms-v2/c3-toqqusma-1440.webp), [390](screens/cms-v2/c3-toqqusma-390.webp). Опубликованный материал сохраняется только кнопкой.

**C3, редактор текста (23.12).** Меню «/»: [1440](screens/cms-v2/c3-metn-menyu-1440.webp), [390](screens/cms-v2/c3-metn-menyu-390.webp). Текст: [1440](screens/cms-v2/c3-metn-1440.webp), [390](screens/cms-v2/c3-metn-390.webp). Сноска: [390](screens/cms-v2/c3-metn-hasiye-390.webp).

**C3, раскладка редактора (23.12).** Шапка с готовностью и следующим этапом, чек-лист и живой предпросмотр страницы сайта: [телефон, 1440](screens/cms-v2/c3-v2redaktor-1440.webp), [компьютер, 1440](screens/cms-v2/c3-v2redaktor-komputer-1440.webp), [390](screens/cms-v2/c3-v2redaktor-390.webp).

**C5, медиатека (24.12).** Папки, состояние каждого файла, «где используется», перенос и удаление нескольких сразу: [1440](screens/cms-v2/c5-kitabxana-1440.webp), [390](screens/cms-v2/c5-kitabxana-390.webp).

**C4, переводы (24.12).** Вкладки AZ / EN / RU в редакторе, оригинал рядом, статусы «Tərcümə yoxlanılır» и «Hazır», список всех переводов: [редактор](screens/cms-v2/c4-tercume-1440.webp), [список](screens/cms-v2/c4-tercumeler-1440.webp). Машинного черновика нет.

**C4, главная картинка (24.12).** Выбор из библиотеки или файл, кадр, точка фокуса, описание и подпись; видна на странице материала: [снимок](screens/cms-v2/c4-sekil-1440.webp).

**C4, редакторы без id и JSON (24.12).** Связи и источники выбираются по имени, с обеих сторон; списки значений, тексты стихотворения, библиография и части инструмента — обычные поля: [хава](screens/cms-v2/c4-hava-1440.webp), [стихотворение](screens/cms-v2/c4-seir-1440.webp).

**C3, работа вместе (23.12).** Комментарии с «@именем» и ответами, кто ещё открыл материал, ответственный, публикация по времени, версии с изменёнными словами: [комментарии](screens/cms-v2/c3-serhler-1440.webp), [время](screens/cms-v2/c3-derc-vaxti-1440.webp).

**C5, большие файлы (23.12).** Загрузка частями до 2 ГБ с продолжением: [1440](screens/cms-v2/c5-yarimciq-1440.webp), [390](screens/cms-v2/c5-yarimciq-390.webp). Включается переменной `S3_QUARANTINE_BUCKET` — шаги в PROGRESS.md.

Выбор файла, единый на всём сайте: [пусто](screens/cms-v2/filedrop-bos-1440.webp), [файл над зоной](screens/cms-v2/filedrop-ustunde-1440.webp), [ошибка](screens/cms-v2/filedrop-xeta-1440.webp), [выбран](screens/cms-v2/filedrop-secilib-1440.webp), [390](screens/cms-v2/filedrop-secilib-390.webp).

**YouTube (23.12).** Обложки теперь лежат у нас: до клика страница не обращается к YouTube. Для карточек, созданных раньше, один раз запустите на staging `api media research` в `media-worker`; до этого виден нейтральный постер.

**Следующее (EM 23.12):**
- Тип «Musiqi əsəri» для `music-on-elesger-poems.json` (88 произведений):
  - поля: название, композитор, жанр, год, источник;
  - связи `based_on` → стихотворение (если находится по названию) и → ашыг;
  - блок «Şeirlərinə bəstələnmiş əsərlər» на профиле ашыга, фильтр в Elmi irs;
  - записи — черновики «Yoxlanılır».
- Затем остаток дизайн-аудита: обрезанный текст, «вдовы», пропорции изображений, матрица состояний, контраст в CMS.
- Редкие отступы (3/5/7/9/11/13/38/52/78/92) ждут ответа Ganjali.

**D-002 «до/после» для Ganjali** (EM утвердил 23.12). Изменились только вертикальные отступы, примерно в 94 из 108 снимков. Это заработали значения, которые уже были в CSS и в прототипе:

| Страница | До / после |
|---|---|
| Haqqında (1440) | ![](quality/design/D-002-about-1440.jpg) |
| Haqqında (375) | ![](quality/design/D-002-about-375.jpg) |
| Göyçə — rayonlar (1440) | ![](quality/design/D-002-goyce-rayonlar-1440.jpg) |
| Alət — saz (1440) | ![](quality/design/D-002-instrument-1440.jpg) |

D-005 (пустые состояния): ![](quality/design/D-005-about-1440.jpg)

**Дизайн-аудит (22.12, идёт).** Чек-лист и находки — `docs/quality/DESIGN-AUDIT.md`.
- **D-002** (#110): на «Haqqında» и Göyçə контент прилипал к тёмной полосе заголовка. Причина — `.wrap` обнулял вертикальные отступы. Исправлено на всех страницах, «до/после» — в `docs/quality/design/`.
- **D-005** (#112): тексты «… hazırlanır» и заглушки разделов теперь в рамке пустого состояния из прототипа, а не голой строкой.
- **D-003, D-004** (#108): при наведении на текущий язык «AZ» и на активный чип текст сливался с фоном.
- Новые тесты в CI проверяют контраст во всех состояниях (hover/focus/active включаются принудительно) и отступ от заголовка и sticky-панели. Регрессию D-001 они тоже ловят.

**Staging с реальными данными (22.12).** Импорт проверен на локальной PostgreSQL с `APP_ENV=staging`, второй прогон ничего не меняет. Всё попадает в черновики со значком «Yoxlanılır», «Nümunə» не создаётся: на staging `api seed` и `api media demo` отказывают.

| Что | Сколько |
|---|---|
| Ашыги | 42 |
| Хавы | 23 |
| Публикации | 526 (136 точных дублей не импортированы) |
| Места | 132 |
| Изображения research | 27 файлов, 28 записей с лицензией (один файл у двух ашыгов). Пока hotlink на Commons, в R2 — после `S3_ENDPOINT` |
| Видео YouTube (`research/media/youtube-goyce.json`) | 11 карточек, 7 связей |
| Аудио/видео-файлы Commons/file | 0 — в манифесте нет; 3 демо-файла Commons ждут R2 |

Две хавы не удалось связать, они записаны в заметку редактора у карточки:
- «Cəlili» не совпадает однозначно ни с одной хавой (есть «Ayaq Cəlili»), это решает редактор;
- «Ruhani» в справочнике хав нет.

`ashiq-fetulla` связался нормально (в прошлом отчёте я ошибся). Теперь ссылки на ашыгов находятся и по research-id, и по slug.

**Повторный импорт не трогает работу людей** (решение EM 22.12):
- недостающее создаётся;
- запись обновляется, только если её никто не трогал в CMS (у неё нет версий);
- workflow импорт не меняет никогда;
- запись, которую правил редактор, пропускается. В лог импорта идёт строка «changed by an editor, research version differs: поля …»;
- удалённое редактором (в корзине) заново не создаётся.

**Глоссарий EN/RU утверждён** (22.12): [docs/i18n/glossary.md](i18n/glossary.md).

**Аудит завершён (22.12).** Найдено 13 багов, исправлено 12; среди них дубли публикаций в библиотеке (было 648, стало 534), опасные ссылки в полях материалов, ошибки API в CMS, которые выглядели как пустые списки, и шапка CMS на 320 px. Итог — `docs/quality/REPORT.md`.
**Важно для prod (A-008):** приложение теперь само ставит CSP на все ответы (#83). Осталось Infra убрать строку CSP из Caddy, иначе YouTube на сайте будет заблокирован.

> **GitHub Actions работает снова: репозиторий публичный (решение Ganjali 22.12), минуты для публичных репо бесплатны.**
> Полный CI на месте. Тяжёлые проверки запускаются по метке `full` и раз в сутки.
> Образы `ghcr.io/ganjali717/goyche-ashig-api` и `-worker` собираются для amd64 и arm64; push из main и по тегам `v*`.
> **Нужно от вас:** в GitHub → Packages сделать пакеты `goyche-ashig-api` и `goyche-ashig-worker` публичными, чтобы серверу не нужен был токен.
>
> #67 (только docs) был слит при незапущенных проверках, пока GitHub блокировал джобы.

**22.12, после запуска на Windows — все 4 замечания закрыты:**

1. CRLF: `.gitattributes` держит `.sh` и Dockerfile в LF; CI клонирует с `core.autocrlf=true` (#61).
2. Порт 5432 больше не публикуется; доступ из DBeaver — профиль `db`, порт 15432 (#61).
3. Сайт и API слушают только `127.0.0.1:8080` (#62).
4. Админ создаётся командой `docker compose exec api api user create …`; это проверяет CI на поднятом стеке (#62).

Плюс новый каркас CMS (#63, скриншоты выше).

**Prod-образ (#66):** `ghcr.io/ganjali717/goyche-ashig:main` собирается для amd64 и arm64, Node внутри нет (это проверяет CI). Пакет в ghcr приватный: чтобы сервер мог его тянуть, нужен read-токен или публичный пакет — решать вам.

**Сделано после обеда:** полный CI снова на GitHub (#68), образы api и worker, тестовый вход demo-* (#69, раздел «Тестовый вход»).

**Ещё не начато:** шапка «Naxış/Gecə», п.3b (пререндер публичных страниц + JSON-LD из БД), п.4 (остаток CMS: блочный редактор и дальше), п.5 (CSP nonce, перенос объектов между бакетами).

**В main, CI полностью зелёный:**

- M2.7, M2.7.1, M1.6, M2.8;
- M3 (#46), M3.5 (#47);
- per-route head (#48), M2.9 (#49);
- решения EM (#51);
- CMS: версии/корзина (#52), SEO/301/sitemap (#53), настройки/дашборд (#54), меню/футер/топбар (#55);
- M4.1 память (#56);
- экономия CI (#58);
- правила и сброс микрокэша (#59).

Lighthouse mobile (CI-джоба `e2e`, порог 0.9 не ослаблялся):

- главная 97–98;
- список ашыгов 89/90/95 (медиана 90 — впритык, см. проблемы);
- профиль 94–95;
- хава 94–96;
- accessibility 100, CLS 0.

Playwright на всех ширинах + axe: 366/366.

**В ветках:** незаконченных веток нет.

**Не сделано, честно.**

Из расширенного объёма CMS:

- блочный редактор страниц и главной с drag-and-drop;
- переопределение текстов интерфейса AZ/EN/RU;
- публикация по расписанию;
- приглашение по одноразовой ссылке, сброс 2FA и отзыв сессий из UI (сейчас только CLI);
- импорт/экспорт CSV/JSON с dry-run;
- слияние дублей;
- глобальный поиск, массовые действия, автосохранение, предупреждение о несохранённом, предпросмотр;
- в медиатеке: замена файла, подписи, фокус-точка, «где используется».

Есть сейчас:

- CRUD всех типов через форму по полям;
- связи;
- права и источники;
- workflow;
- аудит с diff и экспортом;
- версии с diff и восстановлением, корзина с восстановлением связей;
- SEO-поля материала, менеджер 301 (смена slug — автоматически), пересборка sitemap;
- настройки сайта (контакты, соцсети, баннер, режим обслуживания) и дашборд;
- редактор меню / мега-меню / футера / топбара;
- входящие;
- пользователи;
- seçilmişlər;
- загрузка медиа со статусом обработки.

Из M4:

- SSR / JSON-LD для поисковиков (сейчас только per-route meta);
- CSP с nonce;
- k6 smoke 200 VU;
- раздел README «Demo на Windows» (сейчас инструкции только здесь).

Из M3.5:

- ClamAV в compose (без него PDF не проходит в публичный бакет, аудио и видео идут);
- перенос объектов между бакетами при смене прав.

**Решения EM 2026-12-22, сделано:** `docker compose up` = продакшен-путь (Vite — профиль `dev`); seed-ашыги переименованы в «Nümunə aşıq 1…9», тест проверяет, что ни одна запись `isSample` не связана с реальным ашыгом (ни связью, ни id, ни именем).

**Память (M4.1)**, CI-джоба `memory`, MiB:

| | api | postgres | s3 | media-worker |
|---|---|---|---|---|
| idle после прогрева | 11 | 58 | 51 | 1,5 |
| пик за 10 мин k6 | 15 | 75 | 52 | 68 |
| после нагрузки | 13 | 73 | 51 | 1,5 |

Smoke 200 VU: p95 17 мс, 0 ошибок.

**CI теперь:**

- На каждом PR — лёгкий набор, ~5 мин:
  - unit, линтеры, сканеры;
  - Playwright 375/1024/1440 + axe + тест heap.
- PR только с docs/*.md запускает только Security.
- Тяжёлые проверки (все ширины, Lighthouse, Windows, memory + k6, ~35 мин) — по метке `full` на PR в main, ежедневно в 02:17 UTC и вручную (Actions → CI → Run workflow).

**Не начато из нового задания EM:**

- п.3: arm64-образы и нативный arm-раннер, ghcr.io, отсутствие Node в prod-образе, пререндер + JSON-LD;
- п.5 с блочного редактора и дальше;
- п.6: CSP с nonce, перенос объектов между бакетами при смене прав.

**Известные проблемы:**

- Видео Commons обрабатывается ~8 минут при первом старте. Синтетические «Nümunə» стоят в очереди за ним, поэтому плееры появляются не сразу.
- Turnstile грузит скрипт с challenges.cloudflare.com: без интернета кнопка «Göndər» неактивна.
- Изображения Göyçə грузятся напрямую с upload.wikimedia.org.
- Lighthouse списка ашыгов: медиана ровно 90 локально, в CI прошло. Если начнёт мигать, следующий шаг: `content-visibility` для карточек ниже первого экрана, как на главной. Порог не трогать.
- В профиле `dev` (Vite, :5173) per-route `<title>` и preload не видны; они есть на :8080. Изменения фронтенда на :8080 появляются после следующего `docker compose up`.

## 6. Нужен доступ / одобрение

- Пуш тегов и удаление веток на GitHub прокси этой среды не пропускает. Теги — командой из раздела 4. Ветку `chore/dryrun-base` удалит EM.
- Создать тестового администратора в своей dev-базе для скриншотов auto mode не разрешил. Скриншоты CMS сняты на подменённых ответах API, а весь путь входа проверен интеграционными тестами на Postgres.
- Commons API из этой среды отвечает rate limit, `upload.wikimedia.org` из shell — 429. Внутри контейнера api все 3 файла скачались. Лицензия и автор каждого файла взяты со страницы файла.
