# Инфраструктура портала goycheashig.az — план

> Видимое имя портала в этом плане не пишется: оно живёт в конфиге (`frontend/src/config/brand.ts`, на сервере — `SITE_NAME` в `/etc/goyce/app.env`) и может меняться. Текущее имя по решению заказчика: «Göyçə Aşıq Mühiti — Mədəni İrs Portalı».

> Статус: **I0, I1, PLAN v6, I2-prep приняты EM.** Версия 11 (22.12.2026): **сервер куплен — Hetzner CAX11 (Arm64, 2 vCPU, 4 GB, 40 GB, Falkenstein fsn1), ОС Rocky Linux 10**; Hetzner Firewall; бюджет памяти EM; **вариант C (решение EM): медиа — R2, бэкапы — B2**; деплой — Environment `production` + `docker compose pull` по digest (раздел 14). **IP сервера в репозитории не пишем: репозиторий публичный.** Журнал решений — `docs/em/DECISIONS.md`.
> Домен: **goycheashig.az** (prod), **staging.goycheashig.az** (staging).
> Обязательный документ: `docs/SECURITY.md` (ведёт Developer, меняется с согласия EM). Этот план его не заменяет, а реализует инфраструктурную часть.
> Цены проверены 20–21.12.2026. Перед оплатой сверить с корзиной.

## 0. Коротко

- Одна VPS **Hetzner Cloud CAX11** (Arm64 Ampere, 2 vCPU, 4 GB, 40 GB, Falkenstein `fsn1`, €5,99/мес), ОС **Rocky Linux 10** (решение Ganjali), SELinux Enforcing. Перед ней — **Hetzner Firewall**: входящие — только 22/tcp и ICMP на время настройки Tailscale, затем 22 закрывается.
- **Снаружи на VPS не открыт ни один порт.** Веб-трафик идёт через **Cloudflare Tunnel**: `cloudflared` сам устанавливает исходящее соединение, поэтому IP origin не виден, а 80/443 закрыты. SSH доступен **только через Tailscale**. Порт 22 открыт лишь на время первичной настройки.
- Cloudflare Free: WAF (Free Managed Ruleset), Bot Fight Mode, rate limit на формы и вход. `/cms` и `/api/v1/cms/*` закрыты **Cloudflare Access** (Zero Trust Free, allowlist e-mail редакторов).
- Деплой: образы в **публичном GHCR**, сервер делает `docker compose pull` **по digest**, который передаёт workflow через tailnet. **На сервере нет кредов GHCR.** Prod — Environment `production` с обязательным подтверждением Ganjali, только существующий тег `vX.Y.Z`.
- **Медиа — в Cloudflare R2, бакет выбирается по правам** (решение EM):
  - `goyce-masters` — оригиналы, private, **никогда не отдаются**;
  - `goyce-public` — веб-версии с `rights=open`: **custom domain R2 `cdn.goycheashig.az` + кэш на краю, без Worker** (не расходует лимит Workers);
  - `goyce-protected` — веб-версии с `rights=portal_only`: **Worker на `media.goycheashig.az`** проверяет HMAC-токен от Go API (key, rights, exp ≤ 15 мин) и отдаёт с Range и кэшем;
  - `restricted` — **ни в одном из публичных бакетов**. Редакторы получают их по **presigned R2 URL (TTL 5 мин)** от CMS API после auth, напрямую из R2 — в обход CDN зоны и VPS; у staging свои бакеты.
  На VPS остаются только БД, карантин и временные файлы перекодирования. Видео и большие файлы раздаются из R2, а не с origin, как того требуют условия CDN Cloudflare.
- Бэкапы: restic → **Backblaze B2** (БД), ключ сервера без `deleteFiles`, prune вручную раз в месяц. Оригиналы из `goyce-masters` → B2 через `rclone copy` ежедневно, только добавление. Скрытые версии хранятся 30 дней.
- Стоимость **≈ 178–219 ₼/год** без НДС (вариант C, раздел 6). Остаток лимита не расходуем.

## 1. Топология

```mermaid
flowchart LR
  U[Браузер] -->|HTTPS| CF[Cloudflare Free<br/>DNS · CDN · TLS · WAF<br/>Bot Fight · rate limit]
  ED[Редактор] -->|HTTPS + вход Access| CFA[Cloudflare Access<br/>/cms, /api/v1/cms/*]
  CFA --> CF
  CF ==>|Tunnel, исходящее<br/>соединение с VPS| CFD

  subgraph VPS[Hetzner CAX11 · Arm64 · fsn1 · Rocky Linux 10 · SELinux · Hetzner Firewall: inbound закрыт]
    CFD[cloudflared, systemd на хосте] -->|127.0.0.1:8080| C[Caddy, порт только на 127.0.0.1<br/>заголовки, staging basic auth]
    C --> AP[api prod]
    C --> AS[api staging]
    AP --> PP[(postgres 18 prod)]
    AS --> PS[(postgres staging)]
    AP --> Q[/карантин + temp/]
    W[media-worker, фоновая очередь<br/>clamscan → ffmpeg, 1 задача] --> Q
    R[restic + rclone, cron] -.-> PP
  end

  W -->|S3 API, токен на бакеты| R2M[(R2 goyce-masters<br/>private, не отдаётся)]
  W --> R2P[(R2 goyce-public<br/>rights=open)]
  W --> R2W[(R2 goyce-protected<br/>rights=portal_only)]
  U -->|cdn.goycheashig.az<br/>custom domain R2 + кэш, без Worker| R2P
  U -->|media.goycheashig.az<br/>?sig=HMAC| MW[Worker: HMAC, Range,<br/>edge cache] --> R2W
  R -->|rclone copy, только добавление| B

  R -->|B2 API, ключ без deleteFiles| B[(Backblaze B2)]
  ADMK[Ganjali: prune раз в месяц,<br/>админ-ключ из менеджера паролей] -.-> B
  GH[GitHub Actions<br/>Environment production: approve Ganjali] -->|tailnet → SSH deploy<br/>forced command: deploy env digest| VPS
  VPS -->|docker compose pull по digest| GHCR[(GHCR, публичные пакеты)]
  ADM[Ganjali] -->|tailnet → SSH| VPS
  UR[UptimeRobot] -->|HTTPS /api/v1/health| CF
  R -->|heartbeat| HC[Healthchecks.io]
  UR & HC -->|e-mail, Telegram| ADM
```

DNS-записи создаёт сам туннель (Public Hostnames), все проксируются:

| Имя | Тип | Значение |
|---|---|---|
| `goycheashig.az` | CNAME | `<tunnel-id>.cfargotunnel.com` |
| `www` | CNAME | туннель → 301 на апекс через Redirect Rule |
| `staging` | CNAME | тот же туннель, отдельный ingress на Caddy |
| `cdn` | Custom Domain бакета R2 | `goyce-public` (prod); `cdn-staging` → `goyce-public-staging` |
| `media` | Custom Domain Worker'а | `goyce-media` → `goyce-protected` (prod); `media-staging` → `goyce-media-staging` |

A-записи с IP сервера **не создаются**: IP origin нигде не публикуется.

## 2. Структура `infra/` (решение EM)

```
infra/
  server/      hardening ОС: bootstrap.sh, lib.sh, modules/NN-*.sh, files/, test/ (debian:13)
  compose/     docker-compose.prod.yml, docker-compose.staging.yml, общие лимиты и security-опции
  caddy/       Caddyfile (prod + staging), сниппеты заголовков безопасности
  cloudflared/ конфиг ingress (cloudflared на хосте, RPM); credentials туннеля — только на сервере, в git не попадает
  cloudflare/  worker/ (wrangler: media-Worker, тесты, тест-векторы подписи), rules/ (WAF, rate limit, cache, заголовки, редиректы, настройки зоны — JSON + apply.sh)
  backup/      restic (БД): backup.sh, integrity-check.sh, restore.sh, prune.sh (prune запускается у Ganjali); rclone (R2 masters → B2)
.github/workflows/
  deploy-build.yml    сборка → GHCR, Trivy, SBOM (syft)
  deploy-staging.yml  автоматически после сборки main
  deploy-prod.yml     workflow_dispatch(tag), Environment production (подтверждает Ganjali)
  _deploy.yml         reusable: tailnet → ssh deploy <env> <digest> → compose pull → health → откат
  deploy-worker.yml   wrangler deploy media-Worker (staging авто, prod — dispatch владельцем с тега)
  deploy-worker-checks.yml  тесты Worker на PR (без секретов)
  deploy-cloudflare-config.yml  применение infra/cloudflare/rules (dispatch владельцем из main, по умолчанию dry run)
  loadtest.yml        k6 на staging, ручной запуск (I5)
docs/infra/
  PLAN.md, runbook-server.md, runbook-backup-restore.md, runbook-incidents.md
```

Папку `deploy/` из ARCHITECTURE §3 не используем: всё инфраструктурное лежит в `infra/`. Правку ARCHITECTURE §3 и §11 предлагаю EM (раздел 11).

## 3. Регион

Сервер: **Hetzner Falkenstein (`fsn1`)** (сервер пересоздан там, EM 22.12). Медиа: Cloudflare R2, EEUR. Бэкапы: Backblaze B2 (EU Central) — другой провайдер, чем сервер и медиа.

## 4. Что купить и настроить: чек-лист для Ganjali

Порядок важен. NS Cloudflare становятся известны только после того, как зона добавлена в Cloudflare.

### 4.1. Домен `goycheashig.az` — местный регистратор
- [ ] Проверить, что имя свободно, на whois.az. Купить у аккредитованного местного регистратора за ≈ 40–60 ₼/год. Оформление на FIN или VÖEN — **открытый вопрос (10.2)**.
- [ ] До оплаты уточнить у регистратора: можно ли указать собственные NS, цену продления и цену трансфера.
- [ ] Включить автопродление или поставить напоминание за 30 дней.

### 4.2. Cloudflare Free и Zero Trust Free
- [ ] Аккаунт Cloudflare на общий ящик проекта. **2FA (TOTP или ключ)** обязательна.
- [ ] Add a site → `goycheashig.az` → план **Free**. Скопировать два NS `<имя>.ns.cloudflare.com` и прописать их у регистратора .az. Дождаться статуса **Active**.
- [x] **Zero Trust** уже включён в общем аккаунте: team domain **`ganjali-imanov.cloudflareaccess.com`** — **не менять** (решение Ganjali, 21.12.2026). Приложения портала добавляются в эту организацию (13.3).
- [ ] Прислать Infra **список e-mail редакторов** для Access. Список ведёт Ganjali, изменения — через него.
- [ ] **R2: привязать платёжную карту** (Billing → Payment method) и включить R2. Без карты R2 не активируется, даже если укладываемся в бесплатный лимит. ⛔ Если при включении появится НДС или подписка — стоп и сообщить EM. Workers остаются на **Free** (карта для них не нужна).
- [ ] Billing → **уведомления о расходах** (Billing notifications) на сумму **$1/мес**: любое неожиданное начисление сразу видно.
- Туннель, бакеты R2, Worker, Access-приложения, кэш, WAF и rate limit настраиваю я на I2, с API-токеном из раздела 5.

### 4.3. VPS — Hetzner Cloud CAX11 (куплен 22.12.2026)
- [x] **CAX11**, Arm64, 2 vCPU, 4 GB RAM, 40 GB, **Falkenstein (`fsn1`)**, €5,99/мес.
- [ ] ОС **Rocky Linux 10** (решение Ganjali; сервер пересоздаётся). SELinux остаётся Enforcing.
- [ ] SSH-ключ Ganjali (ed25519) добавлен в проект Hetzner и выбран при создании. Пароль root не нужен.
- [ ] **IP сервера** Ganjali передаёт Infra напрямую. **В репозиторий, issues, PR и коммиты IP не попадает** (репозиторий публичный); в документах — `<SERVER_IP>`.
- [ ] **Hetzner Firewall** (Console → Firewalls → Create → применить к серверу):
  - [x] этап 1 (настройка, уже создан): Inbound — `TCP 22` и `ICMP`; Outbound — по умолчанию (всё разрешено);
  - [x] этап 2 (22.12.2026, после проверки входа через Tailscale): правило `TCP 22` удалено. **Публичных входящих портов нет**: Hetzner Firewall пропускает только ICMP, firewalld в зоне `public` — ничего. Вход — только `ganjali@goyce-prod` через tailnet; CI — через эфемерный узел `tag:ci` — других входящих нет. Tailscale работает через исходящие соединения (NAT traversal или DERP), Cloudflare Tunnel — тоже исходящий.
- [ ] 2FA в Hetzner Console, recovery-коды — в менеджер паролей (4.6).
- [ ] Резервные копии Hetzner (Backups, +20 %) — **не включаем**: бэкапы данных делает restic (8.4), а сервер пересоздаётся из `infra/server` за час.

### 4.4. Бэкапы — Backblaze B2 (вариант C, решение EM 22.12.2026)
- [ ] Аккаунт Backblaze, регион **EU Central**, 2FA. Первые 10 GB бесплатно, дальше $6/TB в месяц.
- [ ] Бакеты `goyce-backup-db` и `goyce-masters-backup` создаёт Ganjali на I4 (private, Object Lock не нужен), lifecycle «keep prior versions 30 days».
- [ ] **Ключ сервера** — только на эти бакеты, **без `deleteFiles`** (Ganjali создаёт и сам кладёт в `/etc/goyce/backup.env`, 600). **Админ-ключ** — только в менеджере паролей; им Ganjali раз в месяц делает prune (`runbook-backup-restore.md`).
- Hetzner Object Storage и Storage Box **не используются** (решение EM, DECISIONS 22.12).

### 4.5. Бесплатные сервисы
- [ ] **Tailscale** (бесплатный личный план), 2FA. На I1 — ACL с тегами `tag:server`, `tag:ci`. На I3 — OAuth-клиент для GitHub Actions.
- [ ] **UptimeRobot** и **Healthchecks.io** (Free), интеграции с e-mail и Telegram. Чат для алертов «goyce-alerts».

### 4.6. Секреты, которые хранит только Ganjali
- [ ] Пароль репозитория restic (≥ 32 символа). **Если он потерян, бэкапы не восстановить.**
- [ ] Админ-ключ B2.
- [ ] Recovery-коды 2FA Cloudflare, Hetzner, Tailscale и GitHub.

## 5. Доступы

| Доступ | Минимальные права | Где живёт | Этап |
|---|---|---|---|
| SSH админа | До I1 — ключ Ganjali в `root`. После I1 — пользователь `ganjali` (группа `wheel`, sudo), root-вход и пароли выключены | `~ganjali/.ssh/authorized_keys` | I1 |
| Публичный SSH (22) | Только на время первичной настройки, fail2ban. Закрывается после проверки входа через tailnet | firewalld + Hetzner Firewall | I1 |
| Tailscale | Сервер `tag:server`. ACL: `tag:ci` → `tag:server:22`, админ → `tag:server:*` | Tailscale admin | I1 |
| SSH деплоя | Отдельный ed25519 для `deploy` (без sudo, группа `docker`). `restrict,command="/usr/local/sbin/goyce-deploy-gate"`: только `deploy <env> <digest>` и `status`. Без `from=` | Публичная часть на сервере; приватная — секрет Environment `production` / `staging` (10.5) | I3 |
| Cloudflare Tunnel | Credentials одного туннеля (locally managed) | `/etc/cloudflared/credentials.json`, 600, владелец `cloudflared` | I2 |
| Cloudflare API token | Только зона `goycheashig.az` и аккаунт: DNS Edit, Zone Settings Edit, WAF/Firewall Edit, Cloudflare Tunnel Edit, Access: Apps and Policies Edit. Срок 90 дней | Локально у Infra на время I2, после I2 отзывается | I2 |
| GHCR | `GITHUB_TOKEN` в Actions. **На сервере кредов нет** | — | I3 |
| R2 для приложения и media-worker | R2 API token «Object Read & Write» **только на `goyce-masters`, `goyce-public`, `goyce-protected`** (staging — отдельный токен на свои бакеты). Нужен и api (перенос объекта при смене rights), и воркеру | `/etc/goyce/r2.env`, 600 | M3.5 / I2 |
| R2 presign для restricted | Отдельный R2 API token **только чтение** `goyce-masters` (web-версии restricted лежат в `goyce-masters/derived/restricted/`; отдельного бакета нет — решение EM). Им api подписывает URL на 5 минут | `/etc/goyce/r2-presign.env`, 600 | M3.5 / I2 |
| R2 для бэкапа | R2 API token «Object Read only» **только на `goyce-masters`** | `/etc/goyce/backup.env`, 600 | I4 |
| HMAC-секрет медиа | Общий секрет Go API и Worker (≥ 32 байта), свой для prod и staging | Сервер: `/etc/goyce/app.env`, 600; Worker: `wrangler secret` | I2 |
| Wrangler (деплой Worker) | API token: Workers Scripts Edit + Workers R2 Storage Edit + Workers Routes Edit, только этот аккаунт и зона | Repository secret `CF_WORKERS_TOKEN` | I2 |
| Purge кэша | API token **только Zone → Cache Purge** для `goycheashig.az`. Два экземпляра: в CI (purge после деплоя prod) и на сервере (purge URL при смене rights у объекта). **Ротация вместе с ключом деплоя — каждые 6 месяцев** (решение EM) | Repository secret `CF_PURGE_TOKEN`; сервер `/etc/goyce/app.env`, 600 | I2 |
| B2 | Ключ сервера (без `deleteFiles`) / админ-ключ | `/etc/goyce/backup.env`, 600 / менеджер паролей | I4 |
| GitHub Secrets | `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `TS_OAUTH_CLIENT_ID/SECRET` | **Environment secrets** `production` (required reviewer — Ganjali) и `staging` (решение EM 22.12); **ротация ключа деплоя каждые 6 месяцев** (8.3) | I3 |

Ничего из этого не передаётся в чате открытым текстом.

## 6. Стоимость (без НДС)

Курс 1 EUR ≈ 1,85 ₼ (ЦБА, декабрь 2026). Цены Hetzner — с сайта 21–22.12.2026 (после повышений 2026 года). Billing address — Азербайджан, НДС не начисляется (проверить в первом счёте).

**Вариант C — решение EM от 22.12.2026** (сервер Hetzner, медиа R2, бэкапы B2):
| Позиция | €/мес | ₼/год |
|---|---:|---:|
| Hetzner CAX11 (fsn1) | 5,99 | 133 |
| Cloudflare R2 (10 GB бесплатно; сверх — $0,0185/GB с 1.01.2027; исходящий трафик бесплатный) | 0–0,5 | 0–12 |
| Backblaze B2 (10 GB бесплатно; сверх — $6/TB) | 0–0,6 | 0–14 |
| Домен `goycheashig.az` | — | 45–60 |
| Cloudflare Free, Zero Trust Free, GitHub (публичный репо), Tailscale, UptimeRobot, Healthchecks | 0 | 0 |
| **Итого** | | **≈ 178–219 ✅ (лимит 300 ₼)** |

Отклонённые варианты (Hetzner Object Storage и Storage Box: ≈ 249–408 ₼) — DECISIONS 22.12 и раздел 14. ⚠️ У Hetzner Cloud публичный IPv4 может тарифицироваться отдельно (≈ €0,5–0,6/мес) — сверить с первым счётом; в лимит укладываемся и с ним.

## 7. Ресурсы VPS

### 7.1. Память (4 GB + 2 GB swap) — бюджет EM от 22.12.2026

| Компонент | `mem_limit` | Когда |
|---|---:|---|
| ОС, Docker, tailscaled, fail2ban, cloudflared (systemd, `MemoryMax=128M`) | — (~450 MB) | всегда |
| **prod: api + postgres + caddy + cloudflared** | **≤ 1 GB суммарно**: api 256 MB, postgres 512 MB (`shared_buffers=128MB`), caddy 64 MB, cloudflared 64 MB | всегда |
| staging: api + postgres | **128 + 192 = 320 MB** (принято EM 22.12) | всегда |
| media-worker (ffmpeg) | **≤ 600 MB** | только во время задачи |
| ClamAV (одноразовый контейнер, host-helper) | **≤ 1,5 GB** (решение EM 22.12) | кратковременно, при загрузке; **никогда одновременно с ffmpeg** — очередь воркера последовательная |
| swap 2 GB | — | страховка |

Пик: ~0,45 + 0,9 + 0,32 + 1,5 ≈ **3,2 GB** из 4 GB (+ 2 GB swap). Замер реального пика `clamscan` — I5.
**Кто запускает ClamAV** (решение EM 22.12, сделано 23.12): воркер (`SCAN_DIR`) кладёт файл в `/srv/goyce-scan/<env>/in/` и ждёт `out/{id}.json`; systemd path-unit `goyce-clamscan@<env>.path` на хосте запускает **один** `docker run --rm --network none --memory 1536m --read-only --cap-drop ALL --cap-add DAC_READ_SEARCH` (`clamav/clamav-debian`, по digest) на все ожидающие файлы, `:z`-метки SELinux. Сигнатуры — `goyce-freshclam.timer` раз в сутки. Сканы и обновления не идут одновременно (общий lock). Пока идёт скан, воркер не запускает ffmpeg (очередь последовательная). Модуль `infra/server/modules/85-clamav.sh`, runbook-deploy §6.

### 7.2. Диск (40 GB)

| Что | Объём |
|---|---:|
| ОС и пакеты | ~4 GB |
| Образы: api (~30 MB) × 5 версий, worker (~750 MB) × **3 версии**, postgres, caddy, clamav (cloudflared — RPM) | ~4–5 GB |
| Postgres (prod + staging) | ~1–2 GB |
| База ClamAV | ~0,5 GB |
| Карантин и temp перекодирования | до ~10 GB в пике |
| swap | 2 GB |
| Логи и journald | ≤ 1 GB |
| **Итого / свободно** | **~23–25 GB / ~15 GB** |

Медиа на диске не хранятся. После деплоя `docker image prune` оставляет текущую и предыдущие версии (api — 5, worker — 3, каждый ~750 MB). Пороги диска 70/80/90 % — как раньше.

### 7.3. Лимиты Cloudflare на бесплатных планах (риски)

| Лимит | Что значит для нас | Мера |
|---|---|---|
| **Workers Free: 100 000 запросов в сутки**, сброс в 00:00 UTC. При превышении Worker отвечает ошибкой, **`portal_only`-медиа перестают играть до конца суток** | Через Worker идёт **только `portal_only`** (`goyce-protected`). Открытые материалы (`open`) отдаются с custom domain R2 и лимит не тратят. Каждый HLS-сегмент и Range-запрос к protected — отдельный запрос к Worker, даже из кэша (час видео ≈ 600–700) | **Алерт при 70 % дневного лимита** (GraphQL Analytics API → cron → Telegram) + ежедневная статистика. **Workers Paid — только по решению EM после статистики** |
| Workers Free: 10 мс CPU на запрос | Проверка HMAC через WebCrypto — доли миллисекунды; отдача тела из R2 в CPU не считается | Тест в CI: бенчмарк обработчика |
| R2 Free: 10 млн чтений (Class B) в месяц | В R2 ходят только промахи кэша (`cdn.*` и Worker). Ключи объектов неизменяемые (хэш содержимого), кэш долгий | Мониторинг использования R2 в том же скрипте |
| Rate limiting Free: 1 правило; WAF: Free Managed Ruleset | См. 8.2 | — |

## 8. Технические решения по этапам

### 8.1. I1 — сервер (`infra/server/`)
- Идемпотентные bash-скрипты: `bootstrap.sh` + модули `10-base`, `20-users`, `30-ssh`, `40-docker`, `50-tailscale`, `55-cloudflared`, `60-firewall`, `70-fail2ban`. Второй прогон печатает `changed=0`. Проверка — `infra/server/test/container-test.sh` на `rockylinux:10`.
- **Rocky Linux 10** (решение Ganjali): `dnf`; EPEL (fail2ban, ssh-audit); **dnf-automatic** — только security-обновления, ежедневно в `REBOOT_TIME` (UTC), перезагрузка только когда нужна; chrony; swap 2 GB с меткой SELinux `swapfile_t`.
- **SELinux Enforcing** — не выключается; `bootstrap.sh` падает, если режим другой. Docker с `"selinux-enabled": true` и `container-selinux`; bind-тома в compose — с метками `:Z` (приватный том одного контейнера) или `:z` (общий, например карантин для api, воркера и ClamAV).
- **Репозитории пакетов с закреплёнными ключами:** Docker CE (`download.docker.com/linux/rhel`), Tailscale (`pkgs.tailscale.com/stable/rhel/10`), cloudflared (`pkg.cloudflare.com/cloudflared/rpm`). Ключ ставится только если отпечатки совпадают с прописанными в модуле.
- **cloudflared — на хосте** (RPM, systemd-юнит `goyce-cloudflared`, отдельный пользователь, `NoNewPrivileges`, `ProtectSystem=strict`), а не в контейнере: обновляется через dnf-automatic вместе с системой.
- **Порядок закрытия SSH:** вход по ключу на публичный 22 → `tailscale up` → вход по tailnet → `SSH_PUBLIC=0` → порт 22 снаружи закрыт. Модуль файрвола откажется закрывать 22, если нет установленной SSH-сессии с адреса tailnet: так исключается потеря доступа.
- **Два слоя файрвола без конфликта:** снаружи — **Hetzner Firewall** (после настройки — только ICMP), на хосте — **firewalld**: зона `public` по умолчанию без сервисов и портов (только `ssh`, пока `SSH_PUBLIC=1`; `cockpit` и `dhcpv6-client` убраны), интерфейс `tailscale0` — в зоне `trusted`. Правила Hetzner применяются до сервера, firewalld — на сервере; они не пересекаются, поэтому порт открыт, только если его разрешают оба слоя. fail2ban банит через firewalld (`fail2ban-firewalld`).
- **sshd слушает все интерфейсы, а не только `tailscale0`** (решение Infra, EM оставил на усмотрение). Снаружи порт 22 уже закрыт двумя слоями (Hetzner Firewall и firewalld). `ListenAddress <tailnet-IP>` добавил бы зависимость старта sshd от tailscaled: при сбое Tailscale или смене адреса sshd не поднялся бы и на консоли Hetzner остался бы только вход root без пароля. Риск потери доступа выше выгоды.
- **Arm64:** скрипты не зависят от архитектуры (`$basearch` в репозиториях); Docker, Tailscale, cloudflared, restic и clamav есть под aarch64; образы api и worker собираются multi-arch. Контейнеры публикуют порты только на `127.0.0.1` (`daemon.json` `"ip"`), поэтому Docker не открывает порты наружу в обход firewalld.
- Bash, а не Ansible: один сервер, без control node и коллекций, а bash проще передать заказчику (ТЗ §20.10).
- **Пользователи (одобрено EM):** `ganjali` — администратор, группа `wheel` (sudo), вход по своему ключу через tailnet; `deploy` — **без sudo**, группа `docker`, ключ CI с `restrict,command=` (только `deploy`, `status`). Root-вход и пароли выключены. Это заменяет исходный пункт брифа «пользователь deploy с sudo».

**SSH: Tailscale, а не Cloudflare Access for SSH**
| | Tailscale | Cloudflare Access for SSH |
|---|---|---|
| CI | Официальный `tailscale/github-action`, эфемерный узел `tag:ci`, ACL до порта 22 | `cloudflared access` на раннере + service token |
| Админ | Клиент Tailscale, обычный `ssh` | `cloudflared` на машине и вход через браузер |
| Независимость | **Отдельный канал**: сайт и SSH не зависят друг от друга. Сбой туннеля или ошибка в Zero Trust не отрезает доступ к серверу | Сайт, SSH и защита CMS зависят от одного аккаунта Cloudflare: его компрометация или блокировка отрезает всё сразу |
| Ресурсы | tailscaled ~30–40 MB | 0 (cloudflared уже есть) |

Выбор — **Tailscale**: два независимых канала (Cloudflare для веба, Tailscale для управления) — меньше общих точек отказа и компрометации. Аварийный доступ — консоль и Rescue-система Hetzner Console.

### 8.2. I2 — Cloudflare Tunnel, WAF, Access (`infra/cloudflared/`, `infra/caddy/`)
- **cloudflared** на хосте (systemd, 8.1), туннель locally managed: ingress из git (`infra/cloudflared/config.yml`), credentials — `/etc/cloudflared/credentials.json` (600). Ingress: `goycheashig.az`, `www`, `staging` → `http://127.0.0.1:8080`; остальное — `http_status:404`. TLS терминирует Cloudflare, до origin трафик идёт внутри туннеля. Origin-сертификаты и Authenticated Origin Pulls больше не нужны.
- **Caddy** публикует `8080` только на `127.0.0.1` (снаружи закрыто firewalld и Hetzner Firewall). Маршрутизирует prod и staging по Host. Заголовки: HSTS (`max-age=31536000; includeSubDomains`, preload — позже, по решению EM), CSP (согласуется с Developer по `docs/SECURITY.md`), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`. Staging закрыт basic auth и `X-Robots-Tag: noindex`.
- **Zone settings:** SSL Full (strict) на краю, Always Use HTTPS, Min TLS 1.2, TLS 1.3 вкл., HSTS, Bot Fight Mode вкл., Browser Integrity Check вкл.
- **Cache Rules** (порядок важен, первое совпадение с bypass выигрывает):
  1. **Bypass:** `/api/v1/cms/*`, `/api/v1/auth/*`, любые методы, кроме GET и HEAD, запросы с cookie сессии CMS.
  2. **Публичные GET `/api/v1/*`:** eligible for cache, **Edge TTL 60 с**, ключ кэша — URL с query string (без cookie). Origin отдаёт `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` и `ETag` (запрос к Developer): Cloudflare отдаёт устаревший ответ, пока обновляет его в фоне. Browser TTL — по заголовку origin.
  3. **Статика SPA** (`/assets/*` с хэшем в имени): Edge и Browser TTL 1 год, `immutable`. `index.html` — без кэша на краю (SEO-мета подставляется сервером).
  4. **`cdn.goycheashig.az`** (custom domain `goyce-public`): eligible for cache, Edge TTL 30 дней, только GET и HEAD. Ключи объектов неизменяемые (хэш содержимого), листинга у custom domain нет.
- **Purge:** после деплоя prod workflow делает purge (`CF_PURGE_TOKEN`, только Cache Purge). Публикации в CMS кэш не чистят: новые данные видны максимум через 60 с. **Смена rights у объекта** (open ↔ portal_only): api переносит объект между `goyce-public` и `goyce-protected`, удаляет старый и делает purge по URL старого адреса (`cdn.*` или `media.*`). Для этого на сервере лежит отдельный токен «только Cache Purge».
- **WAF на Free:** доступен **Cloudflare Free Managed Ruleset**, полный Managed Ruleset и OWASP — только с Pro. Плюс custom rules (Free — 5 правил): блок методов, кроме GET, HEAD, POST, PUT, PATCH, DELETE, и блок запросов к `/.env`, `/.git`, `/wp-*`.
- **Rate limit на Free — 1 правило.** Одно правило на все чувствительные пути: `POST` к `/api/v1/auth/login`, `/api/v1/submissions`, `/api/v1/corrections`, `/api/v1/contact` — например, 10 запросов за 10 секунд с одного IP → block на 10 секунд. Точные лимиты по каждому эндпоинту и по аккаунту остаются в приложении (ARCHITECTURE §10), CF — внешний слой.
- **Access:** self-hosted application `goycheashig.az/cms*` и `goycheashig.az/api/v1/cms/*` (и то же для staging). Policy Allow: e-mail из списка редакторов, вход по One-time PIN, сессия 12 часов. Вход в приложение (bcrypt + сессия) остаётся вторым фактором. **Запрос к Developer:** проверять JWT `Cf-Access-Jwt-Assertion` на `/api/v1/cms/*` (aud и подпись через JWKS команды) — защита от обхода, если Access случайно выключат.
- Геоблок не включаем.

### 8.3. I3 — деплой и hardening контейнеров (`infra/compose/`, `.github/workflows/deploy*`)
**Доставка: публичный GHCR, pull по digest, Environment `production`** (решение EM 22.12):
1. `deploy-build.yml`: сборка на push в `main` и на тег `vX.Y.Z` → GHCR `:sha-<short>` / `:vX.Y.Z`, multi-arch (`GITHUB_TOKEN`, `packages: write`). Пакеты GHCR — **публичные**, серверу не нужен ни токен, ни `docker login`.
2. В том же workflow: **Trivy** по образу (`--severity HIGH,CRITICAL --ignore-unfixed --exit-code 1`) и по `infra/compose/*.yml` и Dockerfile (misconfig). **SBOM** через **syft** (SPDX JSON) прикладывается к артефактам сборки, а для тега — к GitHub Release. Результат сборки — **digest** образа (`sha256:…`).
3. `_deploy.yml` (reusable): `tailscale/github-action` (`tag:ci`, эфемерный узел) → `ssh deploy@<tailnet-host> deploy <env> <api-digest> <worker-digest>`. По тегу на сервер ничего не тянется — **только по digest**, поэтому перезапись тега в GHCR ничего не меняет на сервере.
4. На сервере `goyce-deploy` (forced command `goyce-deploy-gate <env>`; **окружение задаёт ключ**: отдельные ключи для staging и prod): проверяет формат digest и коммит (staging — из `main`, prod — с тегом `vX.Y.Z`), берёт compose-файлы этого коммита (`git archive`) → пишет digest в `/opt/goyce/deploy/<env>/images.<sha>.env` (`API_IMAGE=ghcr.io/ganjali717/aze-saz-api@sha256:…`) → `docker compose pull` → **миграции БД** отдельным одноразовым контейнером под ролью миграций (DDL); приложение работает под ролью без DDL (SECURITY.md §6) → `docker compose up -d` → ждёт 200 от `/api/v1/health` до 60 с → при провале возвращает предыдущий `images.env` и падает с ошибкой. Хранятся последние 5 релизов окружения; неиспользуемые образы удаляются (`docker image prune`): откат при необходимости перетягивает свой digest из GHCR. Подробно — `runbook-deploy.md`.
5. **Триггеры, Environments и проверка `github.ref`**: у deploy-workflow **нет** триггеров `pull_request`, `pull_request_target` и `workflow_run` из чужих веток.
   - `deploy-staging.yml`: `on: push: branches: [main]`, Environment `staging` (deployment branch — только `main`); первая проверка в job — `github.ref == 'refs/heads/main'`.
   - `deploy-prod.yml`: `workflow_dispatch` **с тега** `vX.Y.Z`, Environment **`production`**: **required reviewer — Ganjali**, deployment branches/tags — только `v*`. Проверки в job: `github.ref` соответствует `^refs/tags/v\d+\.\d+\.\d+$`, образ `:vX.Y.Z` уже есть в GHCR; деплоится его digest.
   - Push тега `v*` только собирает образ (Trivy, SBOM), без деплоя.
   - Секреты деплоя (`DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `TS_OAUTH_*`) — **секреты Environment**, а не репозитория: workflow без Environment (в том числе новый вредный) их не получает, а prod-задание не стартует без подтверждения Ganjali.
6. **Ротация ключа деплоя и обоих токенов Cache Purge каждые 6 месяцев (одной процедурой):** Healthchecks-проверка `deploy-key-rotation` с периодом 182 дня и запасом 14 дней. После ротации её пингует скрипт `infra/server/rotate-deploy-key.sh`: он генерирует новый ключ, ставит публичную часть с forced command и выводит команду `gh secret set --env production` для Ganjali. Порядок — `runbook-incidents.md` → «Ротация секретов».

**Hardening контейнеров** (общий фрагмент `x-hardening` в compose):
- `user:` не root (api — `65532:65532` из distroless или non-root образа, Developer); postgres, caddy — штатные non-root пользователи, где их поддерживает образ.
- `read_only: true` + `tmpfs` для `/tmp`; записываемые только тома данных (`/srv/media`, `pgdata`).
- `cap_drop: [ALL]`, `cap_add` только по необходимости (например, postgres — минимальный набор, перечислю в PR).
- `security_opt: [no-new-privileges:true]` (и глобально в `daemon.json`).
- `mem_limit`, `cpus`, `pids_limit` у каждого сервиса (7.1), `restart: unless-stopped`, healthcheck.
- Образы закреплены по digest (свои — из деплоя, сторонние — в compose), обновления — через Dependabot или Renovate (по согласованию с Developer).
- Тома — с метками SELinux: `pgdata:/var/lib/postgresql/data:Z`, карантин `/srv/quarantine:/srv/quarantine:z` (общий для api, воркера и ClamAV).
- **БД для людей (EM 22.12):** Postgres опубликован только на `127.0.0.1` сервера (prod 15432, staging 15433) через отдельную сеть `pg-host` без маскарадинга (выхода в интернет нет); личные роли `ganjali_ro` (prod) и `ganjali_rw` (staging, без DDL), пароли генерируются на сервере, `pg_hba` пускает с этого порта только их, подключения в логе Postgres. Runbook-deploy §5.
- Сети: `goyce-edge-<env>` (caddy ↔ api этого окружения; staging и prod друг друга не видят), `db` (api ↔ postgres, `internal: true`); у postgres нет выхода в интернет. Опубликован только `127.0.0.1:8080` у caddy (`infra/compose/edge.yml`, один на оба окружения); у api портов нет. Секреты — `/etc/goyce/<env>/{db,app}.env` и `/etc/goyce/edge.env` (640 root:deploy), их создаёт `goyce-secrets-init` случайными значениями.

### 8.4. I4 — бэкапы (`infra/backup/`)
- **БД:** restic ≥ 0.17 (официальный бинарник с проверкой подписи) → B2, ключ сервера без `deleteFiles`, hide и lifecycle 30 дней, `backup-integrity` ежедневно, ручной prune раз в месяц с напоминанием на 35-й день. Восстановление скрытых версий — `runbook-backup-restore.md` §4.
- **Оригиналы медиа:** ежедневно `rclone copy r2:goyce-masters b2:goyce-masters-backup-… --immutable` — только добавление: `copy` ничего не удаляет на приёмнике, `--immutable` не даёт перезаписать уже существующий объект, у ключа B2 нет `deleteFiles`. R2-токен на сервере — только чтение `goyce-masters`. Heartbeat в Healthchecks; integrity-проверка та же, что для restic: hide-маркеры в bucket копий — алерт.
- `goyce-public` и `goyce-protected` не бэкапятся: веб-версии пересобираются из оригиналов (скрипт перекодирования, runbook).
- RTO/RPO замеряются на I4 отдельно для БД и для медиа.

### 8.5. I5 — мониторинг, безопасность, runbook'и
- **Доступность:** UptimeRobot (HTTPS health prod и staging, 5 минут), Healthchecks (бэкап, integrity, prune, диск 70/80/90 %), алерты на e-mail и в Telegram.
- **Lynis:** аудит на I5, цель **hardening index ≥ 75**. Найденное исправляется в `infra/server/`, исключения обоснованы в runbook. Повторный запуск раз в месяц (cron → отчёт → Healthchecks).
- **Контроль целостности:** **AIDE** (пакет `aide` из Rocky) по `/etc`, `/usr/local/sbin`, `/usr/bin`, `/usr/sbin`, `/opt/goyce`. Ежедневная проверка. После деплоя и после `bootstrap.sh` база AIDE обновляется (`aide --update`) — изменения вне деплоя дают алерт.
- **Алерты безопасности** (скрипт по cron → Healthchecks/Telegram):
  - всплеск неудачных входов SSH (fail2ban: > N банов за час) и CMS (по логам приложения, формат согласуется с Developer);
  - вход в CMS с нового IP (лог приложения + Access audit logs из Zero Trust Free);
  - изменения файлов вне деплоя (AIDE);
  - вход по SSH на сервер (уведомление при каждой сессии `ganjali`).
- **Производительность:** Caddy пишет JSON-лог с `duration`; cron каждые 5 минут считает **p95 по группам** (публичный API, CMS, SPA) за окно. Если p95 публичного API **> 100 мс** три окна подряд — алерт (Healthchecks `/fail` + Telegram), раз в день — сводка в Telegram. Без Prometheus и Grafana.
- **Лимиты Cloudflare:** скрипт по cron читает GraphQL Analytics (запросы Worker'а за сутки, операции R2) и шлёт алерт при 70 % дневного лимита Workers (7.3).
- **Нагрузочный тест k6** перед запуском: `loadtest.yml` (ручной запуск), сценарии — главная, списки, карточки, поиск, плеер (токен + сегменты), **200 VU**, 10 минут.
  - Staging работает на той же VPS, что и prod: тест — **ночью**, с предупреждением, prod под наблюдением.
  - **Bot Fight Mode на Free нельзя обойти правилом WAF**, поэтому на время теста (≈ 15 мин) BFM выключается вручную и включается сразу после (шаги в runbook). Для rate limit — исключение по секретному заголовку только для `staging`.
  - Критерии: p95 origin < 100 мс по логам Caddy, ошибки < 1 %, без OOM, медиа отдаются из кэша. Отдельно считаем, сколько запросов к Worker съел тест: на этот день меньше остаётся из 100 000.
- **Аналитика:** Cloudflare Web Analytics (без cookie, 0 RAM).
- **Runbook'и** (`runbook-incidents.md`): сайт лёг; диск полон; восстановление; ротация секретов; **взлом учётной записи** (Cloudflare, GitHub, Hetzner, Tailscale, редактор CMS); **дефейс**; **компрометация сервера — пересоздание с нуля** (новая VPS Hetzner с Rocky Linux 10 → `bootstrap.sh` → восстановление из B2 → ротация всех секретов → разбор); **утечка секрета** (по каждому секрету из раздела 5: где отозвать и как заменить).

### 8.6. Медиа-воркер: карантин → проверки → перекодирование → R2 (M3.5, согласовать с Developer)
- **Отдельный контейнер `media-worker`**, не в образе `api`: ffmpeg, clamav, тяжёлые зависимости. Образ собирает Developer, compose, лимиты и токены — Infra.
- **Фоновая очередь, 1 задача за раз** (решение EM), `nice 10`, `cpus: 1`, `mem_limit: 600m` (только ffmpeg и libvips). Без постоянного `clamd` и **без ClamAV в образе воркера**: `clamscan` запускает helper на хосте (7.1), воркер Docker-сокета не имеет.
- Конвейер: загрузка → **карантин** на VPS (`/srv/quarantine`, не раздаётся) → проверки (MIME по содержимому, размер, расширение) → оригинал в **`goyce-masters`** → веб-версии → **бакет по rights** (`open` → `goyce-public`, `portal_only` → `goyce-protected`, `restricted` → публичных копий нет, web-версии — в `goyce-masters/derived/restricted/`) → temp удаляется.
- **ClamAV — только для того, что хранится и отдаётся без перекодирования** (решение EM): PDF, документы, архивные оригиналы, которые сами по себе становятся доступными. **Изображения, аудио и видео ClamAV не проверяет**: перекодирование (ffmpeg, libvips) порождает новые файлы, и исходные байты пользователям не отдаются. Для них остаются строгая проверка MIME и лимиты ffmpeg (таймаут, `-protocol_whitelist file`, без сетевых протоколов).
  - Аудио: AAC 128k `.m4a`, `faststart`, peaks JSON. Видео: HLS 480p + 720p, сегменты 6 с. Изображения: AVIF + WebP 320/640/1280.
- **Память:** `clamscan` (лимит 1,5 GB, решение EM) и ffmpeg не работают одновременно. Staging ClamAV не запускает (документы помечаются «не проверено» и не публикуются). **Замер реального пика на VPS — I5.**
- `freshclam` раз в сутки ночью.
- Без root, `cap_drop: ALL`, `read_only` + записываемые только `/srv/quarantine` и temp; сеть — выход только в R2 и к зеркалам ClamAV.

### 8.7. Раздача медиа: `cdn.*` (open) и Worker `media.*` (portal_only)
- **`goyce-public` → `cdn.goycheashig.az`**: custom domain R2, без Worker и без токенов. Range и ETag поддерживает сам R2, кэш — Cache Rule (8.2). Для API это просто URL `https://cdn.goycheashig.az/<key>`. Лимит Workers не расходуется.
- **`goyce-protected` → Worker `media.goycheashig.az`** (`infra/cloudflare/worker/`, wrangler, TypeScript). R2 binding **только на `goyce-protected`**: `goyce-masters` и `goyce-public` к Worker'у не привязаны.
  - Запрос: `GET /<object-key>?exp=<unix>&r=<rights>&sig=<hmac>`. Worker проверяет `exp` (не в прошлом и не дальше 15 мин), HMAC-SHA256 (WebCrypto, сравнение за постоянное время) по `key|exp|rights`, затем права: `rights` в подписи обязан быть `portal_only`, иначе отказ (`restricted` — отказ всегда, второй рубеж). Ответ `Content-Disposition: inline`, download-варианта нет.
  - Отдача: `R2Bucket.get` с `range` и `onlyIf`, `206`, `Accept-Ranges`, `ETag`. Кэш на краю через Cache API по ключу **без токена**. HLS: подпись на префикс; формат — с Developer в M3.5, общий тест-вектор Go/Worker в репо.
  - 403 при плохом или просроченном токене, 404 без раскрытия, есть ли объект. CORS — только `https://goycheashig.az` (и staging-origin).
  - Тесты: vitest + miniflare (Range, просрочка, подмена `rights`, restricted). Деплой — `deploy-worker.yml`: staging автоматически, prod — dispatch владельцем с тега (те же проверки `github.ref`, что в 8.3).
- **`restricted`** не попадает ни в `goyce-public`, ни в `goyce-protected` (решение EM). CMS API после auth (Access + сессия + роль) выдаёт **presigned R2 URL с TTL 5 минут** на объект в `goyce-masters` (оригинал или web-версия из `derived/restricted/`). Запрос идёт напрямую в R2 (`<account>.r2.cloudflarestorage.com`) — в обход CDN зоны и VPS, без кэша. Подписывает отдельный R2-ключ только на чтение этих бакетов. Выдача presigned URL пишется в audit-журнал.

## 9. Опционально: `goycheashiq.az` → 301
Только по решению Ganjali. Резерв не расходуется. Реализация: отдельная зона Cloudflare Free + Redirect Rule, без нагрузки на сервер.

## 10. Решения EM и открытые вопросы

| # | Вопрос | Решение |
|---|---|---|
| 10.1 | VPS | **Hetzner CAX11** (Arm64, 4 GB, 40 GB, fsn1), куплен 22.12.2026; на VPS — БД, карантин и temp (раньше: Netcup VPS 500 G12.5) |
| 10.2 | Домен | goycheashig.az, staging.goycheashig.az. **Открыто:** на кого оформить (FIN или VÖEN) |
| 10.3 | Бэкапы | B2 (**вариант C, подтверждён 22.12**; Storage Box не используется), ключ без `deleteFiles`, prune админ-ключом не с сервера, lifecycle 30 дней |
| 10.4 | НДС | Бюджет без НДС; при появлении НДС — стоп до оплаты |
| 10.5 | Деплой | **22.12:** публичный GHCR, `docker compose pull` по digest (вместо `docker save \| ssh`); секреты — в Environments; prod — dispatch с тега + **обязательное подтверждение Ganjali** (Environment `production`). Ротация ключа деплоя каждые 6 месяцев (напоминание Healthchecks); deploy-workflow — только `push` в `main` и dispatch с тега `v*`, проверка `github.ref` в job (8.3) |
| 10.6 | ОС | **Rocky Linux 10** (решение Ganjali 22.12; раньше Debian 13): dnf, firewalld, SELinux Enforcing, dnf-automatic |
| 10.7 | Резерв | ≈ 70 ₼ не расходуем |
| 10.8 | Периметр | Hetzner Firewall + firewalld, Cloudflare Tunnel (80/443 закрыты), WAF Free, Bot Fight, rate limit, Access на CMS; SSH — **Tailscale (одобрено EM)**, пользователи `ganjali` (`wheel`) и `deploy` (без sudo, forced command) — одобрено (8.1) |
| 10.9 | Структура | Всё в `infra/` (раздел 2), workflow — `.github/workflows/deploy*.yml` |
| 10.10 | Медиа | R2: `goyce-masters` (private), `goyce-public` (open → `cdn.*`, без Worker), `goyce-protected` (portal_only → Worker `media.*` с HMAC); restricted — ни в одном публичном бакете; отдельные бакеты для staging. FileStore выбирает бакет по rights; смена rights — перенос объекта + purge. VPS — БД, карантин, temp |
| 10.11 | Кэш API | Публичные GET `/api/v1/*` — edge 60 с + stale-while-revalidate; bypass для CMS и auth; purge после деплоя prod токеном только на Cache Purge |
| 10.12 | Бэкап медиа | `goyce-masters` → B2, `rclone copy --immutable` ежедневно, ключ без `deleteFiles` |
| 10.13 | Нагрузка | k6 200 VU на staging перед запуском; p95 в мониторинге. Workers Free + алерт на 70 % дневного лимита; Workers Paid — только по решению EM после статистики (7.3) |
| 10.14 | ClamAV | Только для файлов без перекодирования (PDF, документы, архивные оригиналы); по одному файлу; **helper на хосте, лимит 1,5 GB, никогда одновременно с ffmpeg** (22.12). Замер пика RAM — I5 |
| 10.15 | Restricted | Presigned R2 URL (TTL 5 мин) из CMS API после auth, в обход CDN и VPS; отдельный R2-ключ только на чтение `goyce-masters`; web-версии restricted — в `goyce-masters/derived/restricted/`, отдельного бакета нет |
| 10.16 | Purge-токен на сервере | Допустим: единственное право Cache Purge, файл 600, ротация вместе с ключом деплоя |
| 10.17 | Имя портала | «Göyçə Aşıq Mühiti — Mədəni İrs Portalı», домен прежний. В infra-конфигах имя не хардкодится: Caddy, страницы обслуживания и статус-страница берут `SITE_NAME` из env |

**Открыто у Ganjali:** оформление домена; согласие на хранение данных в ЕС (R2 — с jurisdiction **EU** для бакетов, если нужно); список e-mail редакторов для Access; привязка карты в Cloudflare для R2. PostgreSQL 18 — принят (ADR-0002).

## 11. Запросы к Developer и предложения EM

**Developer** (через EM):
- `GET /api/v1/health` — быстрый, без зависимостей (для отката); `GET /api/v1/ready` — с проверкой БД (для мониторинга).
- Образ api: **non-root** (UID 65532), работает с `read_only: true` (запись только в `MEDIA_DIR` и `/tmp`), без shell, если возможно (distroless или static).
- Env: `MEDIA_DIR`, `BASE_URL`, `DATABASE_URL`, `LOG_FORMAT=json`, `ENV`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` (проверка JWT Access на `/api/v1/cms/*`).
- Логи — JSON в stdout. События безопасности с полями для алертов I5: `auth.login.failed`, `auth.login.ok` (ip, user), `cms.access` (ip, user).
- Доверие к IP клиента: брать `CF-Connecting-IP` **только** от Caddy или cloudflared из локальной сети, не от произвольного клиента.
- `robots.txt` с `Disallow: /` при `ENV=staging`.
- CSP и прочие заголовки — по `docs/SECURITY.md`; Caddy их выставляет, приложение не дублирует.
- **media-worker** (M3.5): отдельный образ с ffmpeg и clamav, конвейер и лимиты по 8.6. Env: `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (из `/etc/goyce/r2.env`), `R2_BUCKET_MASTERS`, `R2_BUCKET_PUBLIC`, `R2_BUCKET_PROTECTED`, `QUARANTINE_DIR`, `WORK_DIR`.
- **Два публичных бакета, выбор по rights (решение EM 10.10):** `FileStore` пишет веб-версии в `R2_BUCKET_PUBLIC` при `rights=open` и в `R2_BUCKET_PROTECTED` при `rights=portal_only`; при `restricted` публичных копий нет. URL: open → `MEDIA_PUBLIC_BASE_URL/<key>` (`https://cdn.goycheashig.az`, без токена); portal_only → `MEDIA_PROTECTED_BASE_URL/<key>?exp&r&sig` (`https://media.goycheashig.az`). **Смена rights** — перенос объекта между бакетами (copy → delete) + purge старого URL через `CF_PURGE_TOKEN`/`CF_ZONE_ID` (только Cache Purge). Ключи объектов неизменяемые (хэш содержимого).
- **Подписанные URL (только portal_only):** `MEDIA_HMAC_SECRET`, формат подписи `key|exp|rights` (HMAC-SHA256, base64url), `exp` ≤ 15 мин; для HLS — подпись на префикс. Общий тест-вектор в репо, на нём проверяются и Go, и Worker.
- **ClamAV в media-worker** — только для типов без перекодирования (PDF, документы, архивные оригиналы), по решению EM 10.14.
- **Кэш:** публичные GET — `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` + `ETag`/`If-None-Match`; ответы CMS и auth — `private, no-store`.
- **Флаг приложения** «приём загрузок закрыт» (для аварии по диску, 7.2).

**EM** (документы, которые Infra сам не меняет):
- ARCHITECTURE §3 и §11: `deploy/` → `infra/` (раздел 2); `minio` из §11 убрать (медиа — R2); `worker` → `media-worker`. §8 обновляет Developer по решению EM (R2 + Worker).
- ARCHITECTURE §10: HTTPS через Cloudflare Tunnel и Caddy; Access на CMS.

## 12. Сверка с `docs/SECURITY.md` (после мержа PR #4)

Инфраструктурные пункты SECURITY.md §3, §6, §7, §8 покрыты разделами 8.1–8.5. Что добавлено в план по итогам сверки:
- **Postgres** (§6): приложение ходит под ролью без DDL, миграции — отдельной ролью отдельным шагом деплоя до переключения (8.3). Postgres только в сети `db` (`internal: true`).
- **CI** (§7): все Actions в deploy-workflow закреплены по SHA, `permissions:` минимальные в каждом job; Trivy и syft — в `deploy-build.yml`.
- **Заголовки медиа** (§5.6, §5.3): у `cdn.*` (custom domain R2) заголовки ставит **Response Header Transform Rule** зоны: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`. Worker на `media.*` ставит их сам. Для PDF `Content-Disposition: attachment` задаётся метаданными объекта при загрузке в R2 (FileStore, Developer).
- **Заголовки сайта** (§4): ставятся **в одном месте — в Caddy**; api их не дублирует. CSP согласуем с Developer.

**Расхождения закрыты** в SECURITY.md ред. 2 (PR #13, `docs/em/DECISIONS.md` от 21.12.2026). Сверка I2/I3 с ред. 2: противоречий нет.

## 13. Подготовка I2 (зона в статусе Pending)

### 13.0. Что уже готово в репозитории (ветка `infra/i2-prep`)
| Что | Где | Проверено |
|---|---|---|
| Media-Worker: HMAC v1 (токен в пути — принято EM), нормализация пути до проверки, Range, кэш на краю по ключу без токена, заголовки, CORS, токен не пишется в логи | `infra/cloudflare/worker/` | 35 тестов vitest (вкл. 9 векторов атак на префикс и тест на утечку в лог), `tsc`, `wrangler deploy --dry-run` |
| Контракт подписи и общий тест-вектор Go ↔ Worker | `docs/infra/media-url-signing.md`, `infra/cloudflare/worker/test/vectors/media-url-v1.json` | эталонная Go-функция проходит все векторы |
| Правила зоны как код: WAF custom (4 из 5, включая фильтр путей `media.*` до Worker'а), rate limit (1), cache (4), заголовки `cdn.*` (1), www → apex (1), настройки зоны, Bot Fight Mode | `infra/cloudflare/rules/*.json`, `apply.sh` | JSON валиден, dry run, shellcheck |
| Tunnel: ingress-конфиг (locally managed) и скрипт создания туннеля + DNS | `infra/cloudflared/config.yml`, `create-tunnel.sh` | `cloudflared tunnel ingress validate` — OK (cloudflared 2026.12.2); посторонний хост → 404 |
| Workflow | `deploy-worker.yml`, `deploy-worker-checks.yml`, `deploy-cloudflare-config.yml` | actionlint; actions закреплены по SHA, как в `security.yml` |

### 13.1. API-токены — чек-лист для Ganjali
**Правило:** токены и ключи **никогда не идут через чат**. Ganjali создаёт их сам и вводит сразу туда, где они живут: в GitHub (Settings → Secrets and variables → Actions) или в файл на сервере (`sudo install -m 600 /dev/null <файл>` → `sudoedit <файл>`). Для одноразового использования в терминале — `read -rs CF_API_TOKEN; export CF_API_TOKEN`.
Не-секретные идентификаторы — в **GitHub Variables**: `CF_ACCOUNT_ID`, `CF_ZONE_ID`.

**Cloudflare API tokens** (My Profile → API Tokens → Create Custom Token; названия прав в интерфейсе — как ниже или очень близко):
| # | Имя токена | Права (минимальные) | Ресурсы | Срок | Куда кладётся |
|---|---|---|---|---|---|
| 1 | `goyce-cf-config` | **Только зона** `goycheashig.az`: Zone Settings: Edit; Zone WAF: Edit; Cache Rules: Edit; Transform Rules: Edit; Single Redirect: Edit; Bot Management: Edit; DNS: Edit. **Без прав на уровне аккаунта** | Zone Resources → Include → Specific zone → `goycheashig.az` | 30 дней (на время I2) | GitHub secret `CF_CONFIG_TOKEN` |
| 1a | `goyce-cf-tunnel-bootstrap` | Account → Cloudflare Tunnel: Edit; Zone → DNS: Edit (`goycheashig.az`). Право на туннели **аккаунтное** — поэтому токен одноразовый | Аккаунт; зона `goycheashig.az` | **1 день**, отозвать сразу после `create-tunnel.sh` | Только переменная окружения в терминале сервера, нигде не сохраняется |
| 2 | `goyce-cf-workers` | **Account-owned token**, Workers → scope **Specified Workers**: `goyce-media`, `goyce-media-staging`, роль **Editor** (деплой, секреты; создавать и удалять Worker'ы не может). Zone → Workers Routes: Edit (только `goycheashig.az`) | Два Worker'а + зона | 12 месяцев | GitHub secret `CF_WORKERS_TOKEN` |
| 3 | `goyce-cf-purge-ci` | Zone → Cache Purge: Purge | Зона `goycheashig.az` | **6 месяцев** (ротация с ключом деплоя) | GitHub secret `CF_PURGE_TOKEN` |
| 4 | `goyce-cf-purge-server` | Zone → Cache Purge: Purge | Зона `goycheashig.az` | **6 месяцев** | Сервер `/etc/goyce/app.env` (600) |

**Общий аккаунт Cloudflare** (в нём же проекты Ganjali aequiforce.com, union-passport.*, birfarmer.com — решение EM: токены строго scoped). Что из этого следует — 13.9. Коротко: права на зону ограничиваются `goycheashig.az`, Worker'ы — двумя нашими, R2 — бакетами `goyce-*`. Права, которые Cloudflare даёт только на весь аккаунт (Tunnel, Access, создание Worker'ов), токенами в CI **не выдаём**: это разовые действия руками или токеном на 1 день.

**R2 API tokens** (R2 → Manage R2 API Tokens → Create; дают Access Key ID + Secret для S3 API, «Apply to specific buckets only»):
| # | Имя | Права | Бакеты | Срок | Куда |
|---|---|---|---|---|---|
| 5 | `goyce-r2-app-prod` | Object Read & Write | `goyce-masters`, `goyce-public`, `goyce-protected` | 12 месяцев | Сервер `/etc/goyce/r2.env` (600) |
| 6 | `goyce-r2-app-staging` | Object Read & Write | `*-staging` (три бакета) | 12 месяцев | Сервер `/etc/goyce/r2-staging.env` (600) |
| 7a | `goyce-r2-presign-masters` (+ `-staging`) | **Object Read only** | только `goyce-masters` (restricted для CMS: оригиналы и `derived/restricted/`) | 12 месяцев | Сервер `/etc/goyce/r2-presign-masters.env` (600) |
| 7b | `goyce-r2-presign-protected` (+ `-staging`) | **Object Read only** | только `goyce-protected` (запасной presign-режим, 13.7) | 12 месяцев | Сервер `/etc/goyce/r2-presign-protected.env` (600) |
| 8 | `goyce-r2-backup` | **Object Read only** | `goyce-masters` | 12 месяцев | Сервер `/etc/goyce/backup.env` (600) |

**Собственные секреты** (генерирует Ganjali: `openssl rand 32 | basenc --base64url | tr -d '=\n'`):
| # | Имя | Куда |
|---|---|---|
| 9 | `MEDIA_HMAC_SECRET_STAGING` / `MEDIA_HMAC_SECRET_PROD` | GitHub secrets (Worker получает их через `wrangler secret put`) **и** сервер `/etc/goyce/app.env` (staging/prod соответственно) |

Токены B2, Tailscale, ключ деплоя — по своим этапам (I3, I4; §5).

### 13.2. Бакеты R2 (создаются до Active)
**Решение Ganjali (21.12.2026, окончательно): без jurisdiction, Location hint — Eastern Europe (EEUR).** Jurisdiction и location при создании задаются один раз и потом не меняются. Бакеты создаёт Ganjali до активации зоны по `docs/infra/runbook-r2-setup.md`. Custom domains `cdn.*` и Worker `media.*` — в I2, после Active.

| Бакет | Среда | Что лежит | Публичный доступ (r2.dev) | Custom domain | CORS (GET, HEAD) |
|---|---|---|---|---|---|
| `goyce-masters` | prod | оригиналы всех материалов; web-версии restricted — в `derived/restricted/` | **выкл** | нет | `https://goycheashig.az` (presigned из CMS) |
| `goyce-public` | prod | веб-версии `open` | **выкл** | `cdn.goycheashig.az` (после Active) | `https://goycheashig.az` (hls.js) |
| `goyce-protected` | prod | веб-версии `portal_only` | **выкл** | нет (отдаёт Worker) | `https://goycheashig.az` — нужен только в ручном presign-режиме, когда браузер ходит в R2 напрямую |
| `goyce-masters-staging` | staging | — | выкл | нет | `https://staging.goycheashig.az` |
| `goyce-public-staging` | staging | — | выкл | `cdn-staging.goycheashig.az` | `https://staging.goycheashig.az` |
| `goyce-protected-staging` | staging | — | выкл | нет | `https://staging.goycheashig.az` |

Во всех бакетах: Object lifecycle → **Abort incomplete multipart uploads after 1 day**; удаление по сроку — нет. Storage class — Standard (Infrequent Access не входит в бесплатный лимит). Публичный доступ через `r2.dev` выключен везде. Точный JSON для CORS — в runbook.

**API-токены R2** (13.1: 5, 6, 7a, 7b, 8) создаются **не сейчас**, а в I2, когда сервер готов принять их в файлы 600: лежащий без дела ключ — лишний риск. В GitHub токены R2 не нужны (Worker работает через binding).

### 13.3. Zero Trust и Access
- **Team name: `ganjali-imanov`** (→ `ganjali-imanov.cloudflareaccess.com`) — существующая организация Zero Trust общего аккаунта; **не менять** (решение Ganjali). Её же используют другие проекты, поэтому всё, что касается портала, отделяется именами и политиками (ниже). Лимит Zero Trust Free (50 пользователей) общий для всех проектов аккаунта.
- **Login methods:** в приложениях портала — только **One-time PIN** (e-mail): в настройках приложения выключить «Accept all available identity providers» и оставить One-time PIN. Login methods самой организации не менять.
- **Приложения** (Access → Applications → Add → Self-hosted):
  | Приложение | Destinations | Session | Policy |
  |---|---|---|---|
  | `goyce — CMS` | `goycheashig.az/cms`, `goycheashig.az/api/v1/cms` | 12 часов | `goyce — editors` |
  | `goyce — CMS staging` | `staging.goycheashig.az/cms`, `staging.goycheashig.az/api/v1/cms` | 12 часов | `goyce — editors` |
  Путь в Access покрывает и все вложенные пути. Cookie: HttpOnly, SameSite=Lax, binding cookie — вкл.
- **Policy `goyce — editors`** (reusable policy, решение EM): Action **Allow**; Include → **Emails** — **только** адреса редакторов портала от Ganjali (список ведёт только он). Никаких групп, доменов почты или правил других проектов; других условий (страна, IP) не добавляем: геоблок не включаем.
- **Чужое не трогаем** (решение EM): существующие приложения, политики, login methods и настройки организации других проектов не меняются и не используются повторно. Всё портальное — с префиксом `goyce —`.
- **Для Developer:** `CF_ACCESS_TEAM_DOMAIN=ganjali-imanov.cloudflareaccess.com` и `CF_ACCESS_AUD` (Application Audience Tag каждого приложения) — в `/etc/goyce/app.env`, api проверяет JWT `Cf-Access-Jwt-Assertion` на `/api/v1/cms/*`.
- **Настраивается вручную в дашборде, без API-токена:** право «Access: Apps and Policies» в Cloudflare действует на весь аккаунт и задело бы приложения других проектов (13.9).
- Можно настроить до Active (приложение сохранится), работать начнёт после активации зоны.

### 13.4. DNS после статуса Active — что кликнуть
NS зоны (выданы Cloudflare 21.12.2026, прописаны у регистратора): **`adelaide.ns.cloudflare.com`**, **`finley.ns.cloudflare.com`**. Статус зоны — Pending; DNS-записей пока нет.

1. **DNS → Records:** удалить всё, что Cloudflare импортировал при добавлении зоны (парковочные A/AAAA/MX регистратора). **A/AAAA-записей с IP сервера не создаём никогда.**
2. **Tunnel CNAME** (`@`, `www`, `staging` → `<tunnel-id>.cfargotunnel.com`, Proxied) создаёт `infra/cloudflared/create-tunnel.sh` на сервере; в DNS только проверить, что они есть и оранжевые.
3. **`cdn.*`:** R2 → `goyce-public` → Settings → Custom Domains → Connect → `cdn.goycheashig.az`; то же для `cdn-staging.goycheashig.az` → `goyce-public-staging`. Запись создаётся автоматически.
4. **`media.*`:** запись создаёт `wrangler deploy` (custom domain `media.goycheashig.az`, `media-staging.goycheashig.az`); проверить, что тип — Worker.
5. **Защита от подделки почты** (домен пока не отправляет письма): TXT `@` → `v=spf1 -all`; TXT `_dmarc` → `v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s`; MX `@` → `.` с приоритетом 0 (null MX), если интерфейс примет. Когда понадобится отправка писем (уведомления CMS) — меняем по решению EM.
6. Проверка: `dig +short goycheashig.az` → только IP Cloudflare; `dig +short staging.goycheashig.az` → то же.

### 13.5. DNSSEC — только если регистратор `.az` принимает DS
Зона `.az` подписана DNSSEC с 2016 года, но это не значит, что конкретный регистратор умеет передавать DS-запись в реестр.
1. Спросить регистратора: «Можно ли добавить DS-запись (алгоритм 13, digest type 2) для goycheashig.az?».
2. **Если да:** Cloudflare → DNS → Settings → DNSSEC → Enable → скопировать DS (Key Tag, Algorithm 13, Digest Type 2, Digest) → ввести у регистратора → через 1–24 ч проверить `dig +dnssec goycheashig.az` / dnsviz.net. Статус в Cloudflare станет Active.
3. **Если нет:** DNSSEC не включаем, пропускаем.
⚠️ Если DS уже стоит у регистратора: **никогда** не выключать DNSSEC в Cloudflare и не менять NS, пока DS не удалён у регистратора и не прошло 48 ч — иначе домен перестанет резолвиться.

### 13.6. Порядок I2 после Active
Пошагово, с командами: **`runbook-i2.md`** (24.12). Токен `goyce-cf-config` по решению EM лежит на сервере (`/etc/goyce/cloudflare.env`, 600 root, `goyce-set-secret cloudflare`), правила применяет `goyce-cf rules apply` на сервере; срок 90 дней.
1. `deploy-cloudflare-config.yml` — dry run → проверить вывод → apply.
2. **Ganjali создаёт два пустых Worker'а** `goyce-media` и `goyce-media-staging` в дашборде (Workers → Create → Hello World) — токен Editor создавать их не может (13.9). Бакеты R2 уже созданы до Active (13.2, сделано 21.12.2026); после Active — custom domain `cdn.*`, R2-токены на сервер; секреты Worker → `deploy-worker.yml` на staging → тесты с подписанной ссылкой → prod.
3. На сервере (I1 выполнен): `create-tunnel.sh` → compose с `cloudflared` и `caddy` (заглушка `/api/v1/health`).
4. Access-приложения (13.3) → проверка: `/cms` без входа — страница Access.
5. Приёмка I2: SSL Labs ≥ A, securityheaders.com ≥ A, `nmap` снаружи — ни одного открытого порта, `www` → 301 на апекс, кэш `/api/v1/*` — `cf-cache-status: HIT` после второго запроса.
6. DNSSEC — по 13.5.

### 13.7. Бюджет запросов Worker (Workers Free: 100 000 в сутки, сброс в 00:00 UTC = 04:00 Баку)

**Что считается:** каждый запрос к `media.*`, **дошедший до Worker'а**, — в том числе ответы из кэша и 403. Запросы, заблокированные WAF (custom rules выполняются до Worker'а), квоту не тратят. `open` через `cdn.*` Worker'а не касается вовсе.

**Сколько запросов на минуту воспроизведения**
| Формат | Как грузит плеер | Запросов / мин | На «просмотр» |
|---|---|---:|---:|
| Аудио AAC 128k `.m4a` целиком, faststart (≈ 0,94 MB/мин) | Chrome/Firefox: один `Range: bytes=0-` на весь файл + по запросу на перемотку; Safari: проба `bytes=0-1` и дальше кусками | 0,3–2 | трек 4 мин: **2–8** (берём 8) |
| HLS 480p/720p, сегменты **6 с** | 10 сегментов/мин + мастер- и вариант-плейлисты, init-сегмент, переключение качества (~4 на просмотр) | ≈ 10,8 | 5 мин: **≈ 54** |
| HLS, сегменты **10 с** | 6 сегментов/мин + те же ~4 | ≈ 6,8 | 5 мин: **≈ 34** |

**Сценарии** (portal_only-просмотров в сутки; % от 100 000)
| Сценарий | 100/сутки | 500/сутки | 2000/сутки |
|---|---:|---:|---:|
| Только аудио | 800 (0,8 %) | 4 000 (4 %) | 16 000 (16 %) |
| Только видео, 6 с | 5 400 (5,4 %) | 27 000 (27 %) | **108 000 (108 %) ❌** |
| Только видео, 10 с | 3 400 (3,4 %) | 17 000 (17 %) | 68 000 (68 %) |
| Смесь 70 % аудио / 30 % видео, 6 с | 2 180 (2,2 %) | 10 900 (10,9 %) | 43 600 (43,6 %) |
| Смесь 70/30, видео 10 с | 1 580 (1,6 %) | 7 900 (7,9 %) | 31 600 (31,6 %) |

Не входит в расчёт: боты, долетевшие до Worker'а (их отсекает WAF-правило 4). **Превью и постеры portal_only — `open`, ≤ 640 px, в `goyce-public`** (решение EM): страницы каталога Worker'а не касаются. У `restricted` публичных превью нет; редакция может закрыть превью конкретной записи флагом.

**Меры (решения EM 21.12.2026):**
1. **Открытое видео — только через `cdn.*`**, без Worker'а. Квоту тратит только portal_only.
2. **HLS-сегменты 10 с для всех роликов** (−37 % запросов на видео). Задаётся в M3.5 у Developer.
3. **Аудио — один AAC-файл с Range, без HLS**: 2–8 запросов на трек.
4. **WAF-правило 4** на `media.*`: до Worker'а доходят только пути `/v1/…/portal_only/…` без query.
5. **Превью и постеры portal_only — open** (≤ 640 px, `goyce-public`).
6. **Алерты на 70 % и 90 %** дневной квоты (I5: скрипт по GraphQL Analytics → Telegram/e-mail) + ежедневная статистика.

С мерами 1–5 расчётная нагрузка при 2000 portal_only-просмотров в сутки (70 % аудио / 30 % видео, сегменты 10 с) — **≈ 32 %** квоты.

**Запасной вариант без Workers Paid — presign-режим, только вручную** (решение EM; runbook — `docs/infra/runbook-media-quota.md`):
- Переключение — **только человеком по runbook**, после алерта 90 %; автопереключения нет. Обратно — после 00:00 UTC (04:00 Баку) и проверки, что квота сброшена.
- **Сейчас реализуется только для одиночных файлов** (аудио, PDF): api вместо ссылки на `media.*` отдаёт presigned R2 URL (TTL ≤ 15 мин) на `goyce-protected`. Код — Developer, флаг `MEDIA_PROTECTED_MODE=worker|presign` в `/etc/goyce/app.env`.
- **HLS в presign-режиме:** перезапись плейлистов в api пока только **спроектирована в runbook**; код пишется, если использование квоты **регулярно выше 50 %** (решение EM). До этого portal_only-видео в presign-режиме показывает «временно недоступно».
- Presign-токен для `goyce-protected` — отдельный, только чтение (13.1, 7b).

### 13.8. Токены медиа не попадают в логи (решение EM)
- **Worker:** invocation logs выключены (`wrangler.jsonc`), собственные логи — только вердикт и длина пути; тест проверяет, что ни `<sig>`, ни `/v1/…` в лог не попадают.
- **Caddy / VPS:** `media.*` до VPS не доходит. Caddy логирует метод, путь и статус, тела ответов api (где лежат подписанные URL) — нет. Запрос к Developer: api не пишет сгенерированные URL в свои логи (только `key` и `exp`).
- **cloudflared:** `loglevel: info` — URL запросов пишутся только на `debug`.
- **Cloudflare:** Logpush на Free нет. В дашборде (Security Events) пути заблокированных запросов видны владельцу аккаунта — токен живёт ≤ 15 мин и открывает один объект или ролик; остаточный риск принимаем.

### 13.9. Общий аккаунт Cloudflare — ограничения и риски

Аккаунт Cloudflare общий с другими проектами Ganjali (aequiforce.com, union-passport.*, birfarmer.com). Решение EM: работаем в нём, все токены строго scoped.

**Что можно ограничить ресурсом** (так и делаем):
| Ресурс | Как ограничивается |
|---|---|
| Зона | Zone Resources → `goycheashig.az` (токены 1, 3, 4) |
| Worker'ы | Account-owned token, scope **Specified Workers**, роль Editor (токен 2). Editor не создаёт и не удаляет Worker'ы — первые два создаёт Ganjali руками |
| R2 | R2 API token → **Apply to specific buckets only** (токены 5–8) |
| Туннель в работе | cloudflared использует credentials **одного** туннеля, не API-токен |

**Что ограничить нельзя — только на весь аккаунт:**
| Право | Как обходим |
|---|---|
| Cloudflare Tunnel: Edit (создание туннеля) | Одноразовый токен `goyce-cf-tunnel-bootstrap` на 1 день, отзывается сразу после `create-tunnel.sh` |
| Access: Apps and Policies | Без токена: Access-приложения Ganjali настраивает руками по 13.3 |
| Создание Worker'ов (product-level Admin) | Без токена: Ganjali создаёт два пустых Worker'а руками |
| Zero Trust-организация и team name | Одна на аккаунт: `ganjali-imanov`, общая с другими проектами. Приложения и политики портала — отдельные, с префиксом `goyce —` (13.3) |
| Billing и бюджет-алерт $1 | Общий для аккаунта. При срабатывании — сначала разобраться, чьи расходы (`runbook-r2-setup.md` §7) |

**Решение (Ganjali, 21.12.2026): общий аккаунт остаётся.** Работаем по таблицам выше.

**Как это влияет на передачу заказчику (ТЗ §20.10):** аккаунт целиком не передаётся. Когда понадобится, портал **переносится** в аккаунт заказчика по отдельному runbook (`docs/infra/runbook-handover.md` — пишется при необходимости): зона `goycheashig.az` (новые NS у регистратора), бакеты R2 с данными (`rclone copy` между аккаунтами), Worker и его секреты, туннель, Access-приложения, токены. Конфигурация в репозитории уже описана как код (`infra/cloudflare/rules`, `wrangler.jsonc`, `infra/cloudflared`), поэтому перенос сводится к повторному применению и копированию данных.

**Остаточные риски общего аккаунта (приняты):**
1. Компрометация учётки Ganjali затрагивает все проекты сразу — защита: 2FA и recovery-коды (4.6).
2. Лимит Zero Trust Free (50 пользователей) и бюджет-алерт общие с другими проектами.

## 14. Сервер Hetzner и хранилища — итог решений EM 22.12.2026

### 14.1. Принято и внесено
- Сервер **Hetzner CAX11** (Arm64, 2 vCPU, 4 GB, 40 GB, `fsn1`), **Rocky Linux 10** — §4.3, §7, §8.1, `runbook-server.md`, `infra/server/`. Сервер пересоздаётся с SSH-ключом Ganjali; IP Ganjali передаёт напрямую, в репозиторий IP не пишем.
- **Hetzner Firewall `firewall-1`:** входящие — **только ICMP** (22/tcp удалён 22.12 после проверки входа через Tailscale). **Публичных входящих портов нет.** На хосте — firewalld (§8.1).
- **Вариант C:** медиа — **R2** (как было: `cdn.*` custom domain, Worker `media.*` + HMAC, HLS, presign для restricted); бэкапы — **restic → B2** (ключ без `deleteFiles`, prune только Ganjali) — §4.4, §6, §8.4, `runbook-backup-restore.md`.
- **Деплой:** Environment `production` с обязательным подтверждением Ganjali; `docker compose pull` по digest из публичного GHCR — §8.3, §5.
- **Память:** бюджет EM, ClamAV ≤ 1,5 GB через helper на хосте, swap 2 GB, staging 320 MB — §7.1.
- **Порядок:** I1 — как только Ganjali пришлёт IP; I2 — после статуса Active зоны.

### 14.2. Отклонённая альтернатива — Hetzner Object Storage и Storage Box
Записано в `docs/em/DECISIONS.md` (22.12). Кратко: у бакета Object Storage нельзя задать свой домен; Cloudflare не раздаёт видео и большие файлы с внешнего origin (условия CDN); HLS не работает с presigned URL без переписывания плейлистов; бюджет ≈ 393–408 ₼/год (выше лимита 300 ₼); сервер, медиа и бэкапы оказались бы у одного провайдера.

### 14.3. Публичный репозиторий
- IP сервера, личные адреса и любые ключи — никогда в репозиторий, issues и логи Actions. В документах — плейсхолдеры (`<SERVER_IP>`).
- Пакеты GHCR публичные → сервер тянет образы без кредов (8.3).
