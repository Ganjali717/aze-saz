# Runbook: деплой (I3)

Как портал попадает на сервер и как это настроить с нуля. План — `PLAN.md` §8.3.

## 0. Как устроено

```
push в main → CI собирает образы → ghcr.io/ganjali717/goyche-ashig-{api,worker}:sha-<12>
          → deploy-staging (автоматически) ─┐
тег vX.Y.Z → CI → :vX.Y.Z → deploy-prod (вручную, подтверждает Ganjali) ─┤
                                                                         ▼
   GitHub Actions → Tailscale (эфемерный узел tag:ci) → ssh deploy@goyce-prod
   → goyce-deploy-gate <env> (forced command; окружение задаёт ключ)
   → goyce-deploy: compose-файлы этого коммита → pull по digest → postgres
     → миграции (отдельный контейнер, роль goyce_migrator) → api → health → иначе откат
```

| Что | Где на сервере |
|---|---|
| Стек окружения | `docker compose -p goyce-prod` / `goyce-staging` (`infra/compose/compose.yml`) |
| Caddy для обоих окружений | `goyce-edge` (`infra/compose/edge.yml`), `127.0.0.1:8080` ← cloudflared |
| Секреты | `/etc/goyce/<env>/db.env`, `/etc/goyce/<env>/app.env`, `/etc/goyce/edge.env` (640 root:deploy) — создаёт `goyce-secrets-init` случайными, не печатает |
| Пароль staging (basic auth) | `sudo cat /etc/goyce/staging-basic-auth.txt` |
| Ключи CI (публичные) | `/etc/goyce/deploy-ci-staging.pub`, `/etc/goyce/deploy-ci-prod.pub` |
| Состояние | `/opt/goyce/deploy/<env>/current`, релизы — `/opt/goyce/deploy/releases/<sha>` |

## 1. Настройка (один раз, ≈ 20 минут)

### 1.1. Сервер
```bash
ssh ganjali@goyce-prod
cd /opt/goyce/repo && sudo git pull -q
sudo infra/server/bootstrap.sh 80-deploy     # скрипты, сети, секреты (created …)
```

### 1.2. Ключи деплоя — по одному на окружение
На своём компьютере (не на сервере):
```bash
ssh-keygen -t ed25519 -N '' -C goyce-ci-staging -f goyce-ci-staging
ssh-keygen -t ed25519 -N '' -C goyce-ci-prod    -f goyce-ci-prod
gh secret set DEPLOY_SSH_KEY --env staging    --repo Ganjali717/goyche-ashig < goyce-ci-staging
gh secret set DEPLOY_SSH_KEY --env production --repo Ganjali717/goyche-ashig < goyce-ci-prod
cat goyce-ci-staging.pub goyce-ci-prod.pub     # публичные — их можно копировать
```
На сервере положить публичные части и применить:
```bash
echo 'ssh-ed25519 AAAA… goyce-ci-staging' | sudo tee /etc/goyce/deploy-ci-staging.pub
echo 'ssh-ed25519 AAAA… goyce-ci-prod'    | sudo tee /etc/goyce/deploy-ci-prod.pub
sudo /opt/goyce/repo/infra/server/bootstrap.sh 80-deploy
```
Затем **удалить приватные файлы** `goyce-ci-staging` и `goyce-ci-prod` с компьютера: они живут только в GitHub.

### 1.3. Ключ хоста (known_hosts)
На сервере:
```bash
ssh-keyscan -t ed25519 127.0.0.1 2>/dev/null | sed 's/^127.0.0.1/goyce-prod/'
```
Вывод (публичный) — в секрет `DEPLOY_KNOWN_HOSTS` обоих окружений (`gh secret set DEPLOY_KNOWN_HOSTS --env staging` и `--env production`).

### 1.4. Tailscale для CI
1. Админка Tailscale → **Settings → OAuth clients → Generate**: scope **Auth Keys: Write**, тег `tag:ci`.
2. `TS_OAUTH_CLIENT_ID` и `TS_OAUTH_SECRET` → секреты обоих окружений.
3. В ACL ограничить CI одним портом (вместо правила «всем ко всему»):
   ```json
   { "action": "accept", "src": ["tag:ci"], "dst": ["tag:server:22"] }
   ```

### 1.5. GitHub Environments
Settings → Environments:
- **staging**: Deployment branches — `main`. Variable `DEPLOY_HOST` = `goyce-prod`.
- **production**: **Required reviewers — Ganjali**; Deployment branches and tags — только тег `v*`. Variable `DEPLOY_HOST` = `goyce-prod`.
Секреты каждого: `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET`.

### 1.6. Пакеты GHCR
Профиль GitHub → Packages → `goyche-ashig-api` и `goyche-ashig-worker` → Package settings → Visibility: **Public**. Сервер тянет образы без логина.

### 1.7. Обновить сервер после мержа инфраструктурного PR
Скрипты сервера (`infra/server/**`: модули, `goyce-deploy`, `goyce-set-secret` …) на сервер сами **не** приезжают. Деплой берёт из git только `infra/compose`, `infra/caddy`, `scripts/postgres-init` и `research/*/data` — и только для того коммита, который выкатывает. После мержа PR, который меняет `infra/server/**`:
```bash
ssh goyce-prod 'cd /opt/goyce/repo && sudo git pull -q --ff-only && git log -1 --format="%h %s" && sudo infra/server/bootstrap.sh | tail -3'
```
Полный прогон идемпотентен: меняется только то, что изменилось в git (`changed=N`), на работающие контейнеры он не влияет.
**Пути:** `sudo` на Rocky не ищет команды в `/usr/local/sbin` (там лежат наши скрипты), поэтому в командах всегда полный путь: `sudo /usr/local/sbin/goyce-…`.

## 2. Каждый день

| Задача | Как |
|---|---|
| Выкатить staging | merge в `main` → CI → `deploy-staging` сам. **Перезапускать (Re-run) можно только последний запуск deploy-staging.** Старый запуск ничего не выкатит: workflow пропускает коммит, который уже не голова `main`, а сервер отказывается откатывать staging на более старый коммит |
| Выкатить prod | `git tag v1.2.3 && git push origin v1.2.3` → дождаться CI → Actions → **deploy-prod** → Run workflow → Use workflow from: тег `v1.2.3` → подтвердить (Review deployments) |
| Что сейчас запущено | `ssh ganjali@goyce-prod sudo -u deploy /usr/local/sbin/goyce-deploy prod status` |
| Логи api | `sudo docker logs --tail 100 goyce-prod-api-1` |
| Откатить prod вручную | Actions → deploy-prod с предыдущего тега (миграции вперёд не откатываются) |
| Выкатить руками (без CI) | `sudo -u deploy /usr/local/sbin/goyce-deploy staging <sha> <api-digest> <worker-digest>` (site key остаётся от текущего релиза; digest: `docker buildx imagetools inspect ghcr.io/ganjali717/goyche-ashig-api:sha-<12> --format '{{.Manifest.Digest}}'`) |
| Команды api на живом релизе | `ssh goyce-prod 'cd / && sudo -u deploy /usr/local/sbin/goyce-deploy staging api sample check'` — любая подкоманда `api …` в работающем контейнере api; `… staging import` — повторить импорт research; `… staging sync-role` — роль DataGrip |
| Smoke при деплое | после health: `api sample check` (нет «Nümunə» вне development); не прошёл → откат. Убрать: `goyce-deploy <env> api sample purge` (не в production) |
| Первый редактор CMS | `sudo docker exec -it goyce-prod-api-1 /usr/local/bin/api user create …` |
| R2 включить | §4 (staging) / I2 (prod): ключи через `sudo /usr/local/sbin/goyce-set-secret`; со следующим деплоем стартует media-worker |
| Данные staging | каждый деплой staging импортирует `research/*/data` этого коммита как черновики (`api import`, повторный импорт не дублирует); staging показывает черновики с меткой «Yoxlanılır» |

## 3. Что проверяет `goyce-deploy`
- окружение задаёт ключ (gate), команда — только `deploy <sha> <api-digest> <worker-digest> [turnstile-site-key]` и `status`;
- staging — только коммиты из `main`, prod — только коммиты с тегом `vX.Y.Z`;
- образы только по digest из `ghcr.io/ganjali717/goyche-ashig-*`;
- compose-файлы берутся из этого же коммита (`git archive`), а не из рабочей копии;
- миграции — до запуска нового api, под ролью с DDL; api работает под `goyce_app`;
- нет health за 120 с → прежний релиз (по digest, перетягивается из GHCR при необходимости). **Миграции не откатываются** — Developer пишет их обратно совместимыми на один релиз.

## 4. R2 для staging (Ganjali, ≈ 5 минут)

Токен — **только на три staging-бакета**, без доступа к prod-бакетам и к аккаунту.
1. Cloudflare → **R2 Object Storage** → справа **Manage R2 API Tokens** (или *API → Manage API tokens*) → **Create Account API token**.
2. Token name: `goyce-staging-r2`.
3. Permissions: **Object Read & Write**.
4. Specify bucket(s): **Apply to specific buckets only** → `goyce-public-staging`, `goyce-protected-staging`, `goyce-masters-staging`. Ни одного бакета без `-staging`.
5. TTL: Forever (ротация — раз в 6 месяцев вместе с ключами деплоя). Client IP filtering — пусто.
6. **Create**. Покажутся *Access Key ID*, *Secret Access Key* и endpoint `https://<account-id>.r2.cloudflarestorage.com`. Окно не закрывать, пока ключи не на сервере: секрет показывается один раз.

Ключи на сервер — значение вводится скрыто, не попадает ни в чат, ни в историю, ни в список процессов:
```bash
ssh -t goyce-prod sudo /usr/local/sbin/goyce-set-secret staging S3_ENDPOINT          # https://<account-id>.r2.cloudflarestorage.com
ssh -t goyce-prod sudo /usr/local/sbin/goyce-set-secret staging S3_ACCESS_KEY_ID
ssh -t goyce-prod sudo /usr/local/sbin/goyce-set-secret staging S3_SECRET_ACCESS_KEY
```
Файл `/etc/goyce/staging/app.env` остаётся `640 root:deploy`: читать его должен пользователь `deploy` (docker compose), менять — только root.
Имена бакетов и endpoint — не секреты, ставятся той же командой (без `-t`, значением из stdin):
```bash
ssh goyce-prod 'for kv in S3_BUCKET_PUBLIC=goyce-public-staging S3_BUCKET_PROTECTED=goyce-protected-staging S3_BUCKET_MASTERS=goyce-masters-staging; do echo "${kv#*=}" | sudo /usr/local/sbin/goyce-set-secret staging "${kv%%=*}"; done'
```
Со следующим деплоем staging (merge в `main` или Re-run в Actions) запустится `media-worker`; api при старте только проверяет бакеты (HeadBucket, `storage ready … created:false`) и не создаёт их.

## 5. DataGrip (доступ к БД для Ganjali)

База **не видна** ни снаружи, ни в tailnet: Postgres каждого окружения опубликован только на `127.0.0.1` сервера (prod — `15432`, staging — `15433`), попасть туда можно только SSH-туннелем. Роли — личные, не роли приложения:

| Окружение | Порт на сервере | Роль | Права |
|---|---|---|---|
| staging | `127.0.0.1:15433` | `ganjali_rw` | чтение и запись данных, **без DDL** |
| prod | `127.0.0.1:15432` | `ganjali_ro` | **только чтение** (правки в prod — через CMS) |

- Роль создаёт и обновляет `goyce-deploy` при каждом деплое (после миграций — новые таблицы тоже доступны). Пароль сгенерирован на сервере (`goyce-secrets-init`) и лежит в `/etc/goyce/<env>/people-db.env` (640 root:deploy).
- `pg_hba` (`infra/compose/postgres/pg_hba.conf`): с порта на хосте пускаются **только** `ganjali_rw`/`ganjali_ro` (scram-sha-256); `goyce_app`, `goyce_migrator`, `postgres` — отказ. Приложение ходит по внутренней сети `db`.
- Каждое подключение и отключение пишется в лог Postgres: `sudo docker logs goyce-<env>-postgres-1 | grep "connection authorized"`.

- Роль появляется при деплое и при `bootstrap.sh 80-deploy` (команда `goyce-deploy <env> sync-role`, если postgres запущен). Вручную: `ssh goyce-prod 'cd / && sudo -u deploy /usr/local/sbin/goyce-deploy staging sync-role'`.
- **DataGrip пишет `password authentication failed`?** Смотрите лог postgres: `ssh goyce-prod 'sudo docker logs --tail 50 goyce-staging-postgres-1 2>&1 | grep -i ganjali'`. `Role "ganjali_rw" does not exist` → выполните `sync-role` (строка выше) или перезапустите **последний** deploy-staging. Если роль есть, значит, пароль скопирован с ошибкой: возьмите его заново из файла.

**Пароль** (читать на сервере, в чат не пересылать):
```bash
ssh goyce-prod 'sudo cat /etc/goyce/staging/people-db.env'    # staging: ganjali_rw
ssh goyce-prod 'sudo cat /etc/goyce/prod/people-db.env'       # prod: ganjali_ro (после первого деплоя prod)
```

**Настройки DataGrip** (+ → Data Source → PostgreSQL):
- вкладка **SSH/SSL** → Use SSH tunnel → `…` → новая SSH-конфигурация:
  Host `goyce-prod` (или адрес сервера в tailnet), Port `22`, User `ganjali`,
  Authentication type **Key pair**, Private key file — ваш ключ (`~/.ssh/id_ed25519_goyce`). Tailscale на ноутбуке должен быть включён.
- вкладка **General**: Host `localhost`, Port `15433` (staging) или `15432` (prod), Authentication **User & Password**, User `ganjali_rw` / `ganjali_ro`, Password — из файла выше, Database `goyce`.
- **Test Connection** → OK. Для prod в Options поставьте **Read-only** — роль и так только читает, так видно сразу.
- Без DataGrip то же самое: `ssh -N -L 15433:127.0.0.1:15433 goyce-prod`, затем `localhost:15433`.

## 6. ClamAV (host helper, scan-dir)

Воркер не сканирует сам: он кладёт файл в `/srv/goyce-scan/<env>/in/{id}` и ждёт `out/{id}.json` (контракт — `backend/internal/media/scandir.go`). На хосте:
- `goyce-clamscan@<env>.path` срабатывает, когда в `in/` что-то есть → `goyce-clamscan <env>`: **один** одноразовый контейнер `clamscan` на все ожидающие файлы (без сети, read-only, память 1,5 GB), ответы `clean` / `infected` / `error`. Одновременно идёт не больше одного скана на весь сервер (общий lock с freshclam).
- `goyce-freshclam.timer` — сигнатуры раз в сутки (03:40 UTC) в `/var/lib/goyce-clamav`. Нет сигнатур → ответ `error` (fail-closed: файл ждёт в карантине со статусом «Yoxlanılır», повтор через 10 минут).
- Большие файлы (> 512 MB) не сканируются целиком → `error`. ClamAV нужен только файлам без перекодирования (PDF, документы); видео и аудио идут через ffmpeg.

| Задача | Команда |
|---|---|
| Состояние | `ssh goyce-prod 'systemctl list-timers goyce-freshclam.timer --no-pager; systemctl status goyce-clamscan@staging.path --no-pager \| head -3; ls /var/lib/goyce-clamav'` |
| Журнал сканов | `ssh goyce-prod 'sudo journalctl -u "goyce-clamscan@*" --since -1d --no-pager \| tail -20'` |
| Обновить сигнатуры сейчас | `ssh goyce-prod 'sudo systemctl start goyce-freshclam.service'` |
| Проверка EICAR | тестовая строка EICAR в `in/` → `out/…json` = `{"status":"infected","signature":"Eicar-Test-Signature"}` |

## 7. Загрузка частями на staging (C5) — после бакетов карантина

После шагов 1–3 из `runbook-r2-setup.md` («Карантин…»):
```bash
ssh goyce-prod 'echo goyce-quarantine-staging | sudo /usr/local/sbin/goyce-set-secret staging S3_QUARANTINE_BUCKET'
```
`app.env` читают и api, и media-worker, поэтому переменная попадает в оба. Затем Actions → **последний** deploy-staging → Re-run: compose пересоздаёт контейнеры с новым окружением. Проверка:
```bash
ssh goyce-prod 'sudo docker logs goyce-staging-api-1 2>&1 | grep "storage ready"'
```
В строке должен быть `goyce-quarantine-staging` и `created:false`: api сделал HeadBucket и для бакета карантина. Если бакет недоступен, api не стартует, и деплой откатывается. Строки `uploads in parts are off` в логе быть не должно.
Сканер ClamAV проверяет файлы до 512 MB целиком (`--max-filesize/--max-scansize 512M`). Файлы крупнее получают `error`: fail-closed, файл ждёт в карантине. Временные файлы сканера лежат на диске (`/srv/goyce-scan/<env>/tmp`) и чистятся после каждого прогона.
