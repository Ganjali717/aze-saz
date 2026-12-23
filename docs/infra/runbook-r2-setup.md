# Runbook: включение R2 и создание бакетов (для Ganjali)

Решение Ganjali, 21.12.2026: **без jurisdiction, location hint EEUR (Eastern Europe)**. R2 от зоны не зависит, поэтому бакеты создаются **до Active**. Custom domains (`cdn.*`) и Worker (`media.*`) — уже в I2, после Active.

**Правило:** ключи и токены **никогда не отправляются в чат.** Их вы кладёте сами — в менеджер паролей, в GitHub Secrets или в файл на сервере. Мне в чат достаточно написать «шаги 1–4 сделаны» и, если что-то пошло не так, текст ошибки (без ключей).

Время: ≈ 20 минут.

## Шаг 1. Включить R2

1. dash.cloudflare.com → аккаунт проекта → слева **R2 Object Storage**.
2. Если просит — **Add payment method**: привязать карту. Без карты R2 не включается, даже при работе в бесплатном лимите.
3. Нажать **Purchase R2 / Enable** (план — бесплатный лимит, абонентской платы нет).
4. ⛔ **Если на экране оплаты появился НДС или ежемесячный платёж** — остановиться и написать EM.
5. **Notifications** (колокольчик или Account → Notifications) → **Add** → уведомление о расходах по usage-based billing → порог **$1** → ваш e-mail. Любое начисление сразу будет видно.

## Шаг 2. Создать 6 бакетов

R2 → **Create bucket**. Для **каждого** бакета из таблицы:

| Поле | Значение |
|---|---|
| Bucket name | из таблицы ниже — **точно так**, строчными буквами |
| Location | **Automatic** → включить **Provide a location hint** → **Eastern Europe (EEUR)** |
| Jurisdiction | **не выбирать** (оставить по умолчанию, без EU / FedRAMP) |
| Default storage class | **Standard** |

| # | Bucket name |
|---|---|
| 1 | `goyce-masters` |
| 2 | `goyce-public` |
| 3 | `goyce-protected` |
| 4 | `goyce-masters-staging` |
| 5 | `goyce-public-staging` |
| 6 | `goyce-protected-staging` |

⚠️ Location и jurisdiction потом не меняются. Если бакет создан не так — удалить пустой бакет и создать заново.

## Шаг 3. Настройки каждого бакета

Открыть бакет → **Settings**:

1. **Public access → R2.dev subdomain:** должно быть **Not allowed / Disabled**. Не включать.
2. **Custom Domains:** ничего не добавлять (сделаем в I2 после Active).
3. **Object lifecycle rules:** у правила по умолчанию для незавершённых multipart-загрузок поставить **1 day** (если правила нет — Add rule → «Abort incomplete multipart uploads» → 1 day, для всего бакета). Других правил (удаление по сроку, смена класса) **не добавлять**.
4. **CORS policy → Edit** → вставить JSON:

   Для `goyce-masters`, `goyce-public`, `goyce-protected`:
   ```json
   [
     {
       "AllowedOrigins": ["https://goycheashig.az"],
       "AllowedMethods": ["GET", "HEAD"],
       "AllowedHeaders": ["Range"],
       "ExposeHeaders": ["Content-Length", "Content-Range", "Accept-Ranges", "ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   Для трёх `*-staging` — то же самое, но `"AllowedOrigins": ["https://staging.goycheashig.az"]`.

## Шаг 4. Проверка

R2 → Overview: шесть бакетов, у каждого Location «EEUR» (или «Eastern Europe»), без значка jurisdiction. Написать в чат: «R2: 6 бакетов, EEUR, CORS и lifecycle настроены».

В GitHub → репозиторий → Settings → Secrets and variables → Actions → **Variables** → добавить `CF_ACCOUNT_ID` (Account ID с правой панели R2 Overview; это не секрет).

## Шаг 5. API-токены R2 — когда понадобятся

Сейчас **токены не создаём**: на сервере их пока некуда положить, а лежащий без дела ключ — лишний риск. Создаются в I2, когда сервер готов, по команде Infra. Список заранее, чтобы было понятно:

Путь: R2 → **Manage R2 API Tokens** → **Create API token** → Permissions → **Apply to specific buckets only** → выбрать бакеты → TTL → Create. Экран покажет **Access Key ID** и **Secret Access Key** — один раз; сразу перенести туда, куда указано, и закрыть.

| Имя токена | Permissions | Бакеты | TTL | Куда положить |
|---|---|---|---|---|
| `goyce-r2-app-prod` | Object Read & Write | `goyce-masters`, `goyce-public`, `goyce-protected` | 1 год | сервер `/etc/goyce/r2.env` (600) |
| `goyce-r2-app-staging` | Object Read & Write | три `*-staging` | 1 год | сервер `/etc/goyce/r2-staging.env` (600) |
| `goyce-r2-presign-masters` | **Object Read only** | только `goyce-masters` | 1 год | сервер `/etc/goyce/r2-presign-masters.env` (600) |
| `goyce-r2-presign-masters-staging` | **Object Read only** | только `goyce-masters-staging` | 1 год | сервер, рядом со staging-конфигом (600) |
| `goyce-r2-presign-protected` | **Object Read only** | только `goyce-protected` | 1 год | сервер `/etc/goyce/r2-presign-protected.env` (600) |
| `goyce-r2-presign-protected-staging` | **Object Read only** | только `goyce-protected-staging` | 1 год | сервер, рядом со staging-конфигом (600) |
| `goyce-r2-backup` | **Object Read only** | только `goyce-masters` | 1 год | сервер `/etc/goyce/backup.env` (600) — этап I4 |

Как положить на сервер (через tailnet, в своём терминале):
```bash
sudo install -m 600 -o root -g root /dev/null /etc/goyce/r2.env
sudoedit /etc/goyce/r2.env
# R2_ACCESS_KEY_ID=...
# R2_SECRET_ACCESS_KEY=...
```
Endpoint S3 — `https://<CF_ACCOUNT_ID>.r2.cloudflarestorage.com` — не секрет, его пропишет Infra.

Ни один токен R2 **не нужен в GitHub**: Worker получает доступ к `goyce-protected` через binding, без ключей. Токены Cloudflare API (`goyce-cf-config`, `goyce-cf-workers`, purge) — после Active, PLAN §13.1.

## 7. Сработал бюджет-алерт $1 — чьи это расходы

Аккаунт Cloudflare **общий** с другими проектами (aequiforce.com, union-passport.*, birfarmer.com), алерт тоже общий. Поэтому сначала выясняем, чей это расход, а потом действуем.

1. **Billing → Billable Usage** (или Billing → Invoices & documents → текущий период): разбивка **по продуктам** (R2, Workers, Zero Trust и т. д.).
2. Если это **R2:** R2 → Overview → **Metrics по бакетам**. Портал — только бакеты `goyce-*`. Смотреть объём (GB-месяц) и операции Class A и B.
3. Если это **Workers:** Workers & Pages → список → портал — только `goyce-media` и `goyce-media-staging`. На Free плане Workers не тарифицируются; расход здесь означает, что аккаунт перешёл на Workers Paid — сообщить EM.
4. Если это **трафик или зона:** Analytics по зонам — портал только `goycheashig.az`.
5. Итог:
   - **расход не портала** — к этому проекту не относится, Ganjali разбирается в своём проекте;
   - **расход портала** (`goyce-*`, `goycheashig.az`) — написать EM: продукт, сумма, бакет или Worker, с какой даты. Ориентир по бюджету — PLAN §6 (R2 до ≈ 12 ₼/год). Резкий рост операций R2 — смотреть `runbook-media-quota.md` (возможно, включён presign-режим или идёт атака).

## Карантин для загрузки частями (C5, EM 23.12) — применить, когда влит PR Developer

Браузер отправляет части по 50 MB прямо в R2 по подписанным ссылкам (S3 multipart), минуя Cloudflare с его пределом 100 MB и api. Для этого бакетам карантина нужны два правила и больше ничего:
- **жизненный цикл:** `AbortIncompleteMultipartUpload` через 1 день — брошенные загрузки не копят место;
- **CORS** (`infra/cloudflare/r2/quarantine-cors.json`): origins `https://goycheashig.az`, `https://staging.goycheashig.az`; метод `PUT`; заголовки `content-type`, `content-md5`; `ExposeHeaders: ETag` (без него браузер не соберёт `CompleteMultipartUpload`); MaxAge 3600.

Применяет Ganjali на своём компьютере, из корня репозитория. Скрипт работает только с бакетами `goyce-*` и заменяет CORS целиком:
```bash
cd infra/cloudflare/worker && npm ci && npx wrangler login && cd ../../..
infra/cloudflare/r2/apply-quarantine.sh --dry-run <бакеты карантина>
infra/cloudflare/r2/apply-quarantine.sh <бакеты карантина>
```
Имена бакетов берутся из PR Developer (предложение Infra: отдельные `goyce-quarantine` и `goyce-quarantine-staging`, чтобы `PUT` из браузера не открывался для `goyce-masters`). Новый бакет — EEUR, без jurisdiction, r2.dev выключен; Object-токены окружений дополняются этим бакетом, и только им.
CSP: адрес R2 (`https://<account-id>.r2.cloudflarestorage.com`; подпись path-style, `UsePathStyle: true`) добавляется **только** в `connect-src` — в `backend/internal/web/csp.go`, в том же PR Developer. В Caddy ничего не меняется: там только запасная CSP.
