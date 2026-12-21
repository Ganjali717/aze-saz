# Инфраструктура портала — план и чек-лист закупки (этап I0)

> Статус: **I0 принят EM 21.12.2026**. Версия 2: деплой без registry-кредов на сервере, Debian 13 (решения EM, раздел 9).
> Домен: **goycheashig.az** (prod), **staging.goycheashig.az** (staging) — решение EM от 21.12.2026.
> Цены проверены 20–21.12.2026 на сайтах провайдеров. Перед оплатой сверить с корзиной: тарифы у Netcup меняются, курс плавает.

## 0. Коротко

- Одна VPS **Netcup VPS 500 G12.5** (Вена, 64 GB) за Cloudflare Free. Бэкапы restic уходят в **Backblaze B2**: другой провайдер, ключ append-only.
- Стоимость **≈ 200–230 ₼/год** без НДС (billing address — Азербайджан). Бюджет 300 ₼ соблюдён.
- Медиа для MVP до 30 GB, хранятся на диске VPS. При заполнении диска на **70 %** приходит алерт, дальше решает EM: +100 GB у Netcup или перенос медиа в B2 через `FileStore`.
- ОС — **Debian 13 (trixie)**.
- Prod деплоится только вручную: `workflow_dispatch` существующего тега `vX.Y.Z`, запустить может только владелец репозитория. **На сервере нет кредов GHCR:** раннер скачивает образ и передаёт его на сервер по SSH (`docker save | docker load`).

## 1. Топология

```mermaid
flowchart LR
  U[Браузер] -->|HTTPS| CF[Cloudflare Free<br/>DNS · CDN · TLS · DDoS<br/>Web Analytics]
  CF -->|HTTPS, Origin cert,<br/>только IP Cloudflare| VPS

  subgraph VPS[Netcup VPS 500 G12.5 · Вена · Debian 13]
    C[Caddy :443] --> AP[api prod<br/>compose: goyce-prod]
    C --> AS[api staging<br/>compose: goyce-staging<br/>basic auth + noindex]
    AP --> PP[(postgres prod<br/>после ADR-0002)]
    AS --> PS[(postgres staging)]
    AP --> MP[/media prod/]
    AS --> MS[/media staging/]
    R[restic + cron] -.-> PP & MP
  end

  R -->|B2 API, ключ без deleteFiles,<br/>шифрование restic| B[(Backblaze B2<br/>bucket goyce-backup)]
  ADMK[Ganjali: prune раз в месяц<br/>админ-ключ из менеджера паролей] -.->|forget + prune| B
  GH[GitHub Actions<br/>pull из GHCR через GITHUB_TOKEN] -->|SSH через Tailscale, ключ deploy с forced command:<br/>docker save → gzip → docker load| VPS
  ADM[Ganjali / Infra] -->|SSH через Tailscale| VPS
  UR[UptimeRobot] -->|HTTP /api/v1/health| CF
  R -->|heartbeat| HC[Healthchecks.io]
  UR & HC -->|e-mail, Telegram| ADM
```

DNS-записи в Cloudflare (все проксируются, «оранжевое облако»):

| Имя | Тип | Значение |
|---|---|---|
| `goycheashig.az` | A (+ AAAA) | IPv4 (+ IPv6) VPS |
| `www` | CNAME | `goycheashig.az` → 301 на апекс правилом Redirect Rules |
| `staging` | A (+ AAAA) | тот же IP |

## 2. Регион

У Netcup пять ДЦ: Вена, Нюрнберг, Амстердам, Манассас (США), Сингапур. Цена везде одинаковая. **Берём Вену (VIE)**: из Европы она ближе всего к Баку. Пользователи всё равно ходят через ближайший к ним узел Cloudflare, поэтому разница между Веной и Нюрнбергом невелика, но выбираем лучший вариант.

B2: регион **EU Central (Амстердам)**. Регион выбирается при создании аккаунта B2. Это другой провайдер и другой ДЦ, и он близко к Вене.

## 3. Что купить: чек-лист для Ganjali

Порядок важен. NS Cloudflare становятся известны только после того, как зона добавлена в Cloudflare.

### 3.1. Домен `goycheashig.az` — местный регистратор
- [ ] Проверить, что имя свободно, на whois.az.
- [ ] Купить у аккредитованного местного регистратора или реселлера: ≈ 40–60 ₼/год. Регистрация по FIN физлица или VÖEN организации, **см. вопрос 9.4: на кого оформлять**.
- [ ] Срок: 1 год (можно больше, если регистратор позволяет и есть деньги).
- [ ] Перед оплатой уточнить у регистратора: можно ли **указать собственные NS** (нужно для Cloudflare), цену продления и цену трансфера.
- [ ] Включить автопродление или поставить напоминание за 30 дней до окончания.

### 3.2. Cloudflare Free
- [ ] Зарегистрировать аккаунт Cloudflare (лучше на общий почтовый ящик проекта, не на личный).
- [ ] Включить 2FA.
- [ ] Add a site → `goycheashig.az` → план **Free**.
- [ ] Cloudflare покажет **два NS вида `<имя>.ns.cloudflare.com`**. Они уникальны для аккаунта, заранее их не знает никто. Скопировать оба.
- [ ] В панели регистратора .az заменить NS домена на эти два и удалить все прочие NS.
- [ ] Дождаться статуса **Active** в Cloudflare (обычно от нескольких минут до 24 часов). Написать Infra, дальше записи и настройки делаю я по I2.

### 3.3. VPS — Netcup
- [ ] Тариф **VPS 500 G12.5** (2 vCore, 4 GB RAM, 64 GB), срок **12 месяцев**.
- [ ] Location: **Vienna (VIE)**.
- [ ] ОС: **Debian 13 (trixie)** (минимальный образ). Если образа Debian 13 в списке нет, сообщить Infra: установим с ISO Debian 13 через панель SCP.
- [ ] При заказе или первой установке добавить **публичный SSH-ключ Ganjali** (ed25519). Пароль root я не получаю и не использую.
- [ ] IPv6 включён (бесплатно).
- [ ] Прислать Infra: IPv4 и IPv6 сервера. Доступ к панели SCP не нужен.
- [ ] Включить 2FA в CCP/SCP Netcup.
- [ ] Billing address — **Азербайджан**. ⛔ **Если в корзине появился НДС (19 % или другой), не оплачивать.** Сообщить Infra/EM: бюджет считается без НДС.
- ⚠️ Netcup может попросить подтвердить личность для клиента не из ЕС. Это нормально, на это может уйти 1–2 дня.

### 3.4. Бэкапы — Backblaze B2 (решение EM)
- [ ] Аккаунт B2: регион **EU Central**, 2FA, billing address — Азербайджан (⛔ при появлении НДС — стоп, см. 3.3).
- [ ] Bucket `goyce-backup-<случайный суффикс>`: **Private**, шифрование SSE-B2 включить, **Object Lock не включать** (restic должен скрывать lock-файлы).
- [ ] Lifecycle settings bucket'а: **Custom**:
  - `fileNamePrefix`: пусто;
  - `daysFromUploadingToHiding`: **пусто (никогда)** — нельзя, чтобы B2 сам скрывал актуальные файлы, это сломает репозиторий restic;
  - `daysFromHidingToDeleting`: **30** — скрытые версии живут 30 дней. Это окно восстановления, если кто-то с ключом сервера «удалит» (скроет) бэкапы.
- [ ] **Ключ сервера** `goyce-backup-append`: доступ только к этому bucket, capabilities **`listBuckets, listFiles, readFiles, writeFiles`, без `deleteFiles`**. В веб-консоли такой набор не выбрать, поэтому создаём через CLI `b2`; команду дам на I4. Ключ сам вводишь в `/etc/goyce/backup.env` на сервере.
- [ ] **Админ-ключ** `goyce-backup-admin`: только этот bucket, все capabilities, включая `deleteFiles`. **Хранится только в менеджере паролей Ganjali, на сервер и в GitHub не попадает.**

### 3.5. Бесплатные сервисы
- [ ] **Tailscale** (бесплатный личный план): аккаунт, 2FA. Позже, на I1, понадобится OAuth-клиент для GitHub Actions с тегом `tag:ci`.
- [ ] **UptimeRobot** (Free): аккаунт, интеграция с e-mail и Telegram.
- [ ] **Healthchecks.io** (Free): аккаунт, проект `goyce`, интеграция с Telegram.
- [ ] **Telegram**: создать бота через @BotFather или использовать встроенные интеграции UptimeRobot и Healthchecks. Чат для алертов — личный или группа «goyce-alerts».

### 3.6. Секреты, которые хранит только Ganjali
- [ ] **Пароль репозитория restic** (≥ 32 символа) в менеджере паролей. Он нужен для восстановления. **Если он потерян, бэкапы не восстановить.** На сервере лежит в `/etc/goyce/restic.pass` с правами 600, вводит его Ganjali сам на I4.
- [ ] **Админ-ключ B2** (3.4) — только в менеджере паролей.

## 4. Доступы, которые нужно выдать

| Доступ | Минимальные права | Где живёт | Когда |
|---|---|---|---|
| SSH админа | Публичный ключ Ganjali в `root` до I1. После I1 — пользователь `ganjali` (sudo), root-вход и вход по паролю выключены | `~ganjali/.ssh/authorized_keys` | I1 |
| SSH деплоя | Отдельный ed25519 только для пользователя `deploy` (без sudo, группа `docker`). В `authorized_keys`: `restrict,command="/usr/local/sbin/goyce-deploy-gate"` — ключ может только загрузить образ и задеплоить, shell не даёт. Без `from=` | `~deploy/.ssh/authorized_keys` (публичная часть), приватная — GitHub secret (см. 9.5) | I3 |
| Tailscale | Сервер с тегом `tag:server`; ACL: `tag:ci` → `tag:server:22`, админ → всё | Tailscale admin | I1 |
| Cloudflare API token | Только зона `goycheashig.az`: Zone Settings Edit, DNS Edit, SSL and Certificates Edit, Cache Rules Edit. Срок действия 90 дней | Локально у Infra на время настройки, в git не попадает. После I2 отозвать | I2 |
| B2, сервер | Ключ на один bucket без `deleteFiles` | `/etc/goyce/backup.env`, 600 | I4 |
| B2, админ | Ключ с `deleteFiles` для prune | Только менеджер паролей Ganjali | I4 |
| GHCR push и pull | `GITHUB_TOKEN` в Actions (`packages: write` при сборке, `packages: read` при деплое). **На сервере кредов GHCR нет** | — | I3 |
| GitHub Secrets | `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `TS_OAUTH_CLIENT_ID/SECRET`. На GitHub Free в приватном репо это **repository secrets**, environment secrets недоступны (9.5) | Repo → Settings → Secrets | I3 |
| Права в репозитории | Infra-агенту хватает push в ветки `infra/*` и PR. Мерж в `main` делает EM или Ganjali | — | сейчас |

Ничего из этого не передаётся в чате открытым текстом. Ключи и пароли Ganjali вводит сам в GitHub Secrets или в файлы на сервере.

## 5. Стоимость (без НДС, решение EM)

Курс: **1 EUR ≈ 1,85 ₼** (справочный курс ЦБА, середина декабря 2026), 1 USD = 1,70 ₼.

| Позиция | €/год или $/год | ₼/год |
|---|---:|---:|
| Netcup VPS 500 G12.5, 12 мес (€6,94/мес) | €83,28 | 154 |
| Backblaze B2: $6.95/TB/мес, первые 10 GB бесплатно; ≤ 100 GB | ≤ $8 | 0–14 |
| Домен `goycheashig.az` (местный регистратор) | — | 45–60 |
| Cloudflare, GitHub, GHCR, Tailscale, UptimeRobot, Healthchecks | 0 | 0 |
| **Итого** | | **≈ 200–230** |
| при курсе 2,00 € / ₼ | | ≈ 212–242 |

Резерв до 300 ₼ ≈ 70 ₼. Варианты: +100 GB Block Storage у Netcup (≈ 27 ₼/год), если EM выберет его на пороге 70 %; второй домен `goycheashiq.az` (45–60 ₼). **Оба сразу в резерв не помещаются.**

## 6. Ресурсы одной VPS

### 6.1. Память (4 GB + 2 GB swap)

| Компонент | `mem_limit` | Ожидаемо |
|---|---:|---:|
| ОС, Docker, tailscaled, fail2ban | — | ~450 MB |
| Caddy | 128 MB | ~40 MB |
| api prod | 512 MB | ~100–200 MB |
| postgres prod (`shared_buffers=256MB`) | 1 GB | ~400–600 MB |
| api staging | 256 MB | ~80 MB |
| postgres staging (`shared_buffers=64MB`) | 256 MB | ~120 MB |
| restic (только во время бэкапа ночью) | 768 MB | пик ~300–500 MB |
| **Итого** | | **≈ 1,5–2,2 GB**, запас под кэш ФС |

Staging ограничен лимитами и не может вытеснить прод. `oom_score_adj` у staging выше, чем у prod.

### 6.2. Диск (64 GB)

| Что | Объём |
|---|---:|
| ОС и пакеты | ~4 GB |
| Docker-образы: последние **5 тегов** приложения + caddy и postgres | ~1–2 GB |
| Логи (ротация `max-size=10m`, `max-file=5`) и journald (лимит 500 MB) | ≤ 1 GB |
| swap-файл | 2 GB |
| Postgres (prod + staging) | ~1–2 GB |
| restic cache | ~1 GB |
| **Свободно под медиа** | **≈ 45 GB** |

Медиа MVP до 30 GB помещается. Пороги заполнения диска (cron каждые 15 минут, проверка через Healthchecks):

| Заполнение | Действие |
|---|---|
| **70 %** (~45 GB) | Алерт «плановый», **решение EM**: +100 GB Netcup Block Storage (€0,012/GB/мес, монтируется в `/srv/media`, приложение не меняется) или перенос медиа в B2 через порт `FileStore` (задача Developer) |
| 80 % | Алерт «срочно». Чистим старые образы и логи по runbook |
| 90 % | Алерт «авария». Staging останавливается, чтобы освободить место для prod |

Медиа staging — урезанный набор (≤ 2 GB), не копия prod.

## 7. Технические решения для I1–I5 (кратко, детали — в PR этапов)

### 7.1. TLS: Cloudflare Origin Certificate + Full (strict)
- Сертификат Origin CA на 15 лет для `goycheashig.az` и `*.goycheashig.az`. Caddy использует его как статический, автоматический ACME выключен.
- **Почему не Let's Encrypt:** всё равно все запросы идут через прокси Cloudflare. Origin cert не нужно продлевать, не нужен API-токен Cloudflare на сервере (для DNS-01) и не нужна своя сборка Caddy с плагином.
- Плюс **Authenticated Origin Pulls** (mTLS): Caddy принимает TLS только с клиентским сертификатом Cloudflare. UFW пускает на 80 и 443 только диапазоны IP Cloudflare, список обновляет скрипт по cron.
- Минус: если выключить прокси («серое облако»), браузеры не будут доверять origin cert. В runbook будет описан откат: включить в Caddy автоматический Let's Encrypt одной строкой.

### 7.2. SSH: Tailscale
- Публичный порт 22 **закрыт в UFW**. SSH доступен только по адресу в tailnet.
- **Почему не allowlist по IP:** у раннеров GitHub Actions и у домашнего интернета в Баку адреса динамические. **Почему не Cloudflare Tunnel:** cloudflared пришлось бы ставить и на раннер, и на машину админа, а для SSH это сложнее.
- CI подключается к tailnet через `tailscale/github-action` с эфемерным узлом `tag:ci`. ACL разрешает этому тегу только порт 22 сервера.
- Аварийный доступ, если Tailscale не работает: VNC-консоль в SCP Netcup. Она описана в runbook.

### 7.3. Конфигурация сервера: bash
Идемпотентные bash-скрипты в `infra/` (`set -euo pipefail`, перед каждым изменением проверка «уже сделано?»). Ansible для одного сервера — лишняя зависимость (control node, Python, коллекции), а bash проще передать заказчику (ТЗ §20.10). Проверка идемпотентности: второй прогон выводит `0 changed`.

### 7.4. CI/CD: без registry-кредов на сервере (решение EM)
**Сборка** (`build.yml`): push в `main` и push тега `vX.Y.Z` → сборка → GHCR `:sha-<short>` (и `:vX.Y.Z` для тега). Используется только `GITHUB_TOKEN` с `packages: write`.

**Доставка на сервер** (общий reusable workflow `_deploy.yml`, вызывается из staging и prod):
1. На раннере: `docker login ghcr.io` через `GITHUB_TOKEN` (`packages: read`) → `docker pull ghcr.io/ganjali717/aze-saz:<tag>`.
2. Раннер подключается к tailnet (`tailscale/github-action`, эфемерный узел `tag:ci`).
3. `docker save <image> | gzip | ssh deploy@<host> load`. Ключ `deploy` с forced command `goyce-deploy-gate`, который разрешает только операции `load`, `deploy <staging|prod> <tag>` и `status`.
4. `ssh deploy@<host> deploy <env> <tag>` — на сервере `goyce-deploy`: запоминает текущий тег → `docker compose up -d` с новым тегом → ждёт 200 от `/api/v1/health` до 60 секунд → при провале возвращает предыдущий тег и завершается с ненулевым кодом, workflow падает и шлёт алерт.
5. После успешного деплоя на сервере остаются **последние 5 тегов** образа приложения, более старые удаляются (`docker image rm`). Тег, который сейчас запущен в prod или staging, не удаляется никогда.

**Staging** (`deploy-staging.yml`): автоматически после успешной сборки `main`.

**Prod** (`deploy-prod.yml`): только `workflow_dispatch` со входом `tag`. Проверки до деплоя:
1. `github.triggering_actor == github.repository_owner`, иначе job падает.
2. Тег соответствует `^v[0-9]+\.[0-9]+\.[0-9]+$` и существует в репозитории.
3. Образ `:<tag>` уже есть в GHCR. Prod ничего не собирает.

### 7.5. Мониторинг и аналитика
- **UptimeRobot Free**: `https://goycheashig.az/api/v1/health` и `https://staging.goycheashig.az/api/v1/health` (staging с basic auth), интервал 5 минут, алерты на e-mail и в Telegram. ⚠️ При интервале 5 минут алерт может прийти чуть позже, чем через 5 минут после падения. Это измерю на I5. Если не уложимся, добавлю проверку через Healthchecks.
- **Healthchecks.io Free**: heartbeat ежедневного бэкапа, еженедельного `restic check`, ежемесячного prune (ожидание 35 дней, раздел 7.6) и проверки диска с порогами 70/80/90 % (раздел 6.2).
- **Аналитика: Cloudflare Web Analytics.** Не использует cookie и не занимает RAM на сервере. Umami потребовал бы ~200 MB и ещё одну БД. Статистику поиска и использования материалов (ТЗ §16) Cloudflare не даёт, нужна агрегированная статистика на стороне приложения, см. запрос к Developer.

### 7.6. Бэкапы: restic → B2 (append-only)
- restic **≥ 0.17** — официальный бинарник из GitHub releases с проверкой SHA-256 и GPG-подписи (решение EM). Примечание: в Debian 13 есть пакет restic 0.18, он подписан архивом Debian и обновляется через unattended-upgrades. Если EM захочет, можно перейти на него.
- Backend — **нативный `b2:`**. Если у ключа нет `deleteFiles`, restic вместо удаления файла скрывает его (hide). Поэтому lock-файлы снимаются, и `backup` работает штатно.
- Ежедневно (cron, 03:30 UTC): `pg_dump -Fc` (после ADR-0002) → `restic backup /srv/media /var/backups/pg` → ping в Healthchecks. С ключом сервера **`forget` и `prune` не выполняются**.
- Ежедневно после бэкапа — **`backup-integrity`**: ключом сервера (`listFiles`) ищем hide-маркеры **вне `locks/`** и сверяем число снапшотов со вчерашним. При штатной работе ключ сервера скрывает только lock-файлы, поэтому любое другое скрытие — алерт. Порядок действий — `runbook-backup-restore.md`, раздел 4.
- Еженедельно: `restic check` (без `--read-data`) с ключом сервера, раз в месяц `--read-data-subset=10%`.
- **Prune — отдельно и вручную, раз в месяц:** Ganjali на своём компьютере запускает `infra/backup-prune.sh`. Скрипт берёт админ-ключ B2 и пароль restic из менеджера паролей (через переменные окружения, не из файлов) и выполняет `restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune`. В конце он пингует Healthchecks; если prune не было 35 дней, приходит напоминание.
  - **Почему не GitHub Action:** тогда админ-ключ и пароль restic лежали бы в GitHub Secrets вместе. Компрометация аккаунта GitHub означала бы и удаление бэкапов. Вариант с GitHub Action остаётся запасным, если ручной процесс не приживётся; это решение EM.
- **Согласование с lifecycle B2:** правило только «скрытое удаляется через 30 дней». Актуальные файлы B2 сам не трогает, поэтому репозиторий restic не ломается. Prune админ-ключом удаляет файлы сразу. Скрытые lock-файлы и то, что мог «удалить» атакующий с ключом сервера, B2 удаляет через 30 дней; в этот срок их можно вернуть (unhide). Процедура — в `runbook-backup-restore.md`.
- **Object Lock не используем:** он несовместим с тем, как restic удаляет lock-файлы и выполняет prune, а защиту от удаления даёт ключ без `deleteFiles` плюс окно 30 дней.

## 8. Опционально: `goycheashiq.az` → 301 на `goycheashig.az`
- Стоимость: ещё один домен .az, ≈ 45–60 ₼/год. Помещается в резерв (раздел 5), но тогда не остаётся места на Block Storage.
- Реализация без нагрузки на сервер: отдельная зона в Cloudflare Free, фиктивная запись A `192.0.2.1` с прокси, плюс Redirect Rule `goycheashiq.az/*` и `www.goycheashiq.az/*` → `https://goycheashig.az/$1`, код 301. Трафик до VPS не доходит.
- NS для второго домена Cloudflare выдаст при добавлении зоны.

## 9. Решения EM (21.12.2026) и открытые вопросы

| # | Вопрос | Решение |
|---|---|---|
| 9.1 | Тариф VPS | **VPS 500 G12.5 (64 GB)**. Медиа на диске до 70 %, дальше решает EM |
| 9.2 | Approve prod | **`workflow_dispatch`**, только существующий тег `v*`, запуск только владельцем (7.4) |
| 9.3 | Бэкапы | **Backblaze B2**: ключ без `deleteFiles`, prune отдельным админ-ключом не с сервера, lifecycle согласован (3.4, 7.6) |
| 9.4 | НДС | Бюджет без НДС, billing address — AZ. Если появится НДС — стоп до оплаты |
| 9.5 | GHCR и деплой | Образ приватный, **на сервере кредов GHCR нет**: `docker save | ssh | docker load` (7.4). Ключ деплоя — отдельный ed25519 для `deploy`, без `from=`. ⚠️ **Отклонение:** EM решил хранить ключ в **GitHub Environment secret**, но в приватном репо на GitHub Free environment secrets недоступны (нужен Pro, Team или Enterprise). Ключ ляжет в **repository secret**: его сможет прочитать любой workflow репозитория, в том числе из ветки агента. Что снижает риск: forced command на сервере (ключ не даёт shell, только загрузку образа и деплой), доступ к серверу только через tailnet, на `main` пушит только владелец. Ждёт решения EM: принять риск, GitHub Pro ($4/мес ≈ 82 ₼/год, больше резерва) или сделать репо публичным |
| 9.7 | ОС | **Debian 13 (trixie)**; проверка скриптов в контейнере `debian:13` |
| 9.8 | Резерв ≈ 70 ₼ | Не расходуем, держим под диск до сигнала 70 %. Второй домен — только по решению Ganjali |
| 9.6 | Объём медиа | MVP — до 30 GB |

**Открыто у Ganjali:** на кого оформить домен (FIN или VÖEN заказчика); согласие на хранение данных в ЕС; подтверждение PostgreSQL (ADR-0002). До ответа: скрипты I1 в `infra/`, Postgres не поднимается.

## 10. Запросы к Developer (через EM)

- `GET /api/v1/health` должен отвечать быстро и без зависимостей. Когда появится Postgres, нужен отдельный `GET /api/v1/ready` с проверкой БД: health используем для отката, ready — для мониторинга.
- Env-переменные для путей: `MEDIA_DIR` (по умолчанию `/srv/media`), `BASE_URL`, `DATABASE_URL`, `LOG_FORMAT=json`. Список — в `.env.example`.
- Приложение пишет логи в stdout в JSON, без файлов внутри контейнера.
- Заголовок `X-Robots-Tag: noindex` на staging ставлю в Caddy, но лучше, чтобы приложение по `ENV=staging` ещё и отдавало `robots.txt` с `Disallow: /`.
- Агрегированная статистика поиска и просмотров для ТЗ §16 (без персональных данных) — со стороны приложения.
- CSP: мой черновик — `default-src 'self'; img-src 'self' data:; media-src 'self'; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; style-src 'self' 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'`. Нужно подтвердить, что шрифты будут локальными, а не с Google Fonts, и не нужен ли inline-скрипт.

## 11. Что дальше

После «принято» и закупки по разделу 3 переходим к **I1** (hardening). До закупки параллельно готовлю в ветке скрипты `infra/` и проверяю их в контейнере `debian:13`.
