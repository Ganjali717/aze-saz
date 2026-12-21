# Runbook: квота Workers и presign-режим медиа

Квота Workers Free — **100 000 запросов в сутки**, сброс в **00:00 UTC (04:00 Баку)**. Через Worker (`media.*`) идут только portal_only-медиа; open — через `cdn.*`, restricted — presigned URL из CMS. Расчёт и меры — PLAN §13.7. Решения EM — `docs/em/DECISIONS.md` (21.12.2026, «медиа: токен, квота Worker, presign»).

## 1. Алерты

| Алерт | Что значит | Что делать |
|---|---|---|
| **70 %** дневной квоты | Нагрузка выше расчётной. До сброса квоты может не хватить | Раздел 2 (проверка). Presign-режим **не включать** |
| **90 %** дневной квоты | До ошибок 1027 на `media.*` осталось ~10 000 запросов | Раздел 2, затем, если трафик настоящий, — раздел 3 (presign вручную) |
| Квота исчерпана (ошибки 1027) | portal_only-медиа не играют до 04:00 Баку | Раздел 3, если ещё не сделано |

Алерты шлёт скрипт мониторинга (I5): GraphQL Analytics API → Telegram и e-mail. Автопереключения нет — **решение принимает человек** (решение EM).

## 2. Проверка: настоящий трафик или атака

1. Cloudflare → Workers & Pages → `goyce-media` → Metrics: число запросов по часам, доля ответов 403.
2. Cloudflare → Security → Events (хост `media.goycheashig.az`): сработки WAF-правила 4, Bot Fight Mode.
3. Решение:
   - **Много 403 от Worker'а** (запросы с правильной формой пути, но плохой подписью) — это перебор токенов или бот. Временно закрыть страну или ASN нельзя (геоблок не включаем), поэтому: Security → WAF → custom rule 5 (свободный слот) — `block` для источника по IP или ASN из Events. Сообщить EM. Presign не включать: атака перейдёт на api.
   - **Почти всё 200/206** — настоящий трафик. Если уже ≥ 90 % — раздел 3.

## 3. Включить presign-режим (вручную)

Сейчас работает только для **одиночных файлов** (аудио, PDF). HLS-видео portal_only в этом режиме **недоступно** до сброса квоты (см. раздел 5).

1. Подключиться к серверу через tailnet: `ssh ganjali@goyce-prod`.
2. Проверить, что presign-ключ для `goyce-protected` на месте: `sudo test -s /etc/goyce/r2-presign-protected.env && echo ok`.
3. Включить режим:
   ```bash
   sudo sed -i 's/^MEDIA_PROTECTED_MODE=.*/MEDIA_PROTECTED_MODE=presign/' /etc/goyce/app.env
   cd /opt/goyce/repo/infra/compose && sudo docker compose -p goyce-prod up -d api
   ```
4. Проверка: открыть на портале portal_only-аудио → в инструментах разработчика ссылка ведёт на `*.r2.cloudflarestorage.com`, а не на `media.goycheashig.az`; трек играет, перемотка работает.
5. Записать в журнал инцидентов: время, процент квоты, причина.

## 4. Вернуть режим Worker

После **04:00 Баку** (00:00 UTC):
1. Cloudflare → `goyce-media` → Metrics: счётчик за новые сутки обнулился.
2. `MEDIA_PROTECTED_MODE=worker` в `/etc/goyce/app.env`, `docker compose -p goyce-prod up -d api`.
3. Проверка: ссылка снова на `media.goycheashig.az`, трек и видео играют.
4. Если presign включался **больше двух раз за месяц** — сообщить EM: это повод для перезаписи HLS-плейлистов (раздел 5) или для пересмотра Workers Paid.

## 5. Перезапись HLS-плейлистов (спроектировано, кода нет)

По решению EM код пишется, **только если использование квоты регулярно выше 50 %**. Дизайн на этот случай:

- В presign-режиме плеер запрашивает мастер-плейлист **у api**: `GET /api/v1/media/{id}/hls/master.m3u8`. Это маленький текстовый ответ; отдавать его через api и Tunnel правила CDN не нарушает.
- api читает плейлисты ролика из `goyce-protected` (presign-ключ 7b), заменяет каждую строку-URI:
  - вложенные плейлисты (`720p/index.m3u8`) → снова на api (`/api/v1/media/{id}/hls/720p/index.m3u8`);
  - сегменты (`seg_00042.ts`, init) → **presigned R2 URL** с TTL, покрывающим длину ролика + 15 мин (не больше 2 часов).
- Ответ: `Content-Type: application/vnd.apple.mpegurl`, `Cache-Control: private, no-store`; в логи api не пишутся ни плейлист, ни URL (решение EM: presigned URL не логируются, маскировать `X-Amz-*`).
- Права проверяются так же, как при выдаче токена `media.*`: `rights=portal_only`, `published`.
- Стоимость: каждый сегмент — чтение R2 (Class B). 2000 видео-просмотров в сутки ≈ 70 000 чтений в сутки ≈ 2 млн в месяц — в бесплатные 10 млн входит.
- Чего нет в этом режиме: кэша на краю, заголовков CORP и CSP от Worker'а (часть заменяет CORS бакета и `response-content-type` в presign).

## 6. Ротация presign-ключей

Каждый presign-ключ — отдельный R2 API token, только чтение и только на один бакет (PLAN §13.1, 7a — `goyce-masters`, 7b — `goyce-protected`). Срок — 12 месяцев; при подозрении на утечку — сразу: R2 → Manage R2 API Tokens → новый токен → `/etc/goyce/r2-presign-*.env` → перезапуск api → удалить старый токен.
