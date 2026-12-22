# Runbook: сервер (I1)

Как поднять и обслуживать VPS портала с нуля. Написано так, чтобы его выполнил человек без Infra-агента (ТЗ §20.10).
Скрипты: `infra/server/`. План и решения: `docs/infra/PLAN.md` §8.1.

## 0. Что получится

| Что | Состояние |
|---|---|
| ОС | Debian 13 (trixie), часовой пояс UTC, NTP (systemd-timesyncd), swap 2 GB |
| Вход | Только по SSH-ключу. Пользователь `ganjali` (sudo), root-вход и пароли выключены |
| Пользователь `deploy` | Без sudo, группа `docker`. Ключ CI с forced command добавляется на I3 |
| Сеть | UFW: входящие запрещены. Разрешены только интерфейс `tailscale0` и `41641/udp`. Порт 22 открыт **только на время первичной настройки**. 80/443 закрыты: веб идёт через Cloudflare Tunnel (I2) |
| Защита | fail2ban (sshd, recidive), unattended-upgrades (безопасность Debian + Tailscale, перезагрузка в 04:30 UTC при обновлении ядра), sysctl-hardening, journald ≤ 500 MB |
| Docker | Engine + Compose v2 из официального репозитория (ключ проверяется по отпечатку). Логи ротируются (10 MB × 5); порты по умолчанию публикуются только на 127.0.0.1; `no-new-privileges`, `live-restore` |

## 1. Первичная настройка (≈ 30 минут)

Нужно: Hetzner CAX11 (Arm64) с Debian 13 и ключом Ganjali у root (PLAN §4.3), **Hetzner Firewall этапа 1** (Inbound только `TCP 22`), аккаунт Tailscale, ACL с тегом `tag:server` (шаг 1.4). IP сервера в командах ниже — `<SERVER_IP>`; **в репозиторий и чаты IP не записывать** (репозиторий публичный).

### 1.1. Первый вход и копия репозитория
```bash
ssh root@<SERVER_IP>                       # ключ, указанный при заказе
apt-get update && apt-get install -y git
git clone https://github.com/Ganjali717/aze-saz.git /opt/goyce/repo   # репозиторий публичный — креды не нужны
```

### 1.2. Настройки
```bash
install -d -m 755 /etc/goyce
install -m 600 /opt/goyce/repo/infra/server/config.env.example /etc/goyce/infra.env
# проверьте ADMIN_USER (по умолчанию ganjali), SSH_PUBLIC=1 на этом этапе
```

### 1.3. Первый прогон
```bash
/opt/goyce/repo/infra/server/bootstrap.sh
```
В конце: `[main] done: changed=N`. Скрипт:
- откажется работать не на Debian 13;
- откажется создавать пользователя без ключа в `/root/.ssh/authorized_keys`, чтобы не оставить вас без доступа;
- проверит конфиг sshd (`sshd -t`) до перезагрузки sshd.

**Не закрывая текущую сессию**, во втором терминале проверьте:
```bash
ssh ganjali@<SERVER_IP> 'sudo -n true && echo OK'     # должно вывести OK
ssh root@<SERVER_IP>                                   # должно быть: Permission denied
```
Если вход `ganjali` не работает — исправляйте в первой (root) сессии, она ещё открыта.

### 1.4. Tailscale
1. В админке Tailscale → Access controls добавьте (если ещё нет):
   ```json
   "tagOwners": { "tag:server": ["autogroup:admin"], "tag:ci": ["autogroup:admin"] },
   "acls": [
     { "action": "accept", "src": ["autogroup:admin"], "dst": ["tag:server:*"] },
     { "action": "accept", "src": ["tag:ci"],          "dst": ["tag:server:22"] }
   ]
   ```
2. На сервере (под `ganjali`):
   ```bash
   sudo tailscale up --advertise-tags=tag:server --hostname=goyce-prod
   ```
   Откройте ссылку из вывода в браузере и подтвердите. В админке Tailscale для этого устройства выключите **Key expiry** (иначе через 180 дней сервер выпадет из tailnet).
3. Проверка с вашего компьютера (Tailscale включён):
   ```bash
   ssh ganjali@goyce-prod 'tailscale ip -4'
   ```

### 1.5. Закрыть публичный SSH
**Подключитесь через tailnet** (`ssh ganjali@goyce-prod`) и в этой сессии:
```bash
sudo sed -i 's/^SSH_PUBLIC=.*/SSH_PUBLIC=0/' /etc/goyce/infra.env
sudo /opt/goyce/repo/infra/server/bootstrap.sh 60-firewall
```
Затем в **Hetzner Console → Firewalls** удалить правило `TCP 22`: Inbound-правил не остаётся (этап 2, PLAN §4.3).
Модуль откажется закрывать порт 22, если tailscale не поднят или **нет открытой SSH-сессии с адреса tailnet** — это защита от потери доступа.

Проверка снаружи (с компьютера, **с выключенным** Tailscale):
```bash
nc -vz -w 5 <SERVER_IP> 22     # timeout — порт закрыт
nc -vz -w 5 <SERVER_IP> 443    # timeout — веб только через Cloudflare Tunnel
```

### 1.6. Проверка
```bash
sudo /opt/goyce/repo/infra/server/bootstrap.sh   # повторный прогон: changed=0
sudo ufw status verbose                           # Default: deny (incoming); правила goyce-*
sudo fail2ban-client status sshd
sudo ssh-audit -n 127.0.0.1 | grep -c '\[fail\]'  # 0
swapon --show; timedatectl | grep -E 'Time zone|synchronized'
docker info --format '{{.LoggingDriver}} {{.LiveRestoreEnabled}}'   # json-file true
```
Результаты записываются в отчёт этапа (`ssh-audit`, `ufw status`, `changed=0`).

## 2. Повседневные операции

| Задача | Команда |
|---|---|
| Применить изменения из git | `cd /opt/goyce/repo && git pull && sudo infra/server/bootstrap.sh` |
| Один модуль | `sudo infra/server/bootstrap.sh 30-ssh` |
| Кто забанен | `sudo fail2ban-client status sshd` |
| Разбанить IP | `sudo fail2ban-client set sshd unbanip <IP>` |
| Журнал автообновлений | `less /var/log/unattended-upgrades/unattended-upgrades.log` |
| Нужна ли перезагрузка | `ls /var/run/reboot-required` |

**Правило:** на сервере ничего не правится руками. Изменение → коммит в `infra/server/` → PR → `git pull` + `bootstrap.sh`. Файлы, которыми управляют скрипты, начинаются со строки «Managed by infra/server/…».

### Обновления
- **Безопасность Debian и Tailscale** ставятся автоматически; при обновлении ядра — перезагрузка в 04:30 UTC (`REBOOT_TIME`). Контейнеры поднимаются сами (`restart: unless-stopped`).
- **Docker** обновляется вручную раз в месяц (чтобы не перезапускать контейнеры днём без присмотра):
  ```bash
  sudo apt-get update && sudo apt-get install --only-upgrade docker-ce docker-ce-cli containerd.io docker-compose-plugin docker-buildx-plugin
  ```
  Затем проверить сайт и `docker ps`.

## 3. Аварийный доступ

| Ситуация | Что делать |
|---|---|
| Tailscale не работает, порт 22 закрыт | Hetzner Console → сервер → **Console** (веб-консоль). Пароля у root нет, поэтому: **Rescue** → включить Rescue-систему с SSH-ключом Ganjali → временно добавить в Hetzner Firewall правило `TCP 22` с IP Ganjali → загрузиться в Rescue, смонтировать диск, в `/etc/goyce/infra.env` выставить `SSH_PUBLIC=1` → перезагрузка в систему → починить Tailscale → снова шаг 1.5 и удалить правило 22 из Hetzner Firewall |
| Потерян ключ Ganjali | Hetzner Console → **Rescue** с новым ключом (+ временное правило `TCP 22` в Hetzner Firewall) → смонтировать диск → добавить новый публичный ключ в `/home/ganjali/.ssh/authorized_keys` → перезагрузка → убрать правило 22 |
| Сломан sshd | Скрипт не перезагружает sshd при ошибке `sshd -t`. Если всё же сломан — веб-консоль или Rescue в Hetzner Console, как выше |

## 4. Решения и почему так

- **Почему NOPASSWD для `ganjali`.** Пароля у пользователя нет: вход только по ключу. Пароль sudo добавил бы ещё один секрет, который пришлось бы хранить и передавать, а при компрометации ключа давал бы мало защиты: у пользователя всё равно доступ к Docker. Защита — ключ, доступ только через tailnet, алерт на каждый вход (I5).
- **Почему `deploy` без sudo, но в группе `docker`.** Это фактически root-доступ, поэтому ключ `deploy` ограничен forced command (I3): он может только загрузить образ и запустить деплой, shell не даёт.
- **Почему ECDSA-ключ хоста удалён.** Оставлены ed25519 и RSA (для старых клиентов); `ssh-audit` без замечаний.
- **Почему Docker не обновляется автоматически.** Обновление демона может перезапустить контейнеры; `live-restore` это смягчает, но обновление под присмотром надёжнее.
- **Docker и UFW.** Docker пишет свои правила iptables в обход UFW. Поэтому в `daemon.json` стоит `"ip": "127.0.0.1"`: порт, опубликованный без явного адреса, доступен только локально. `40-docker` предупреждает, если какой-то контейнер всё же опубликован на `0.0.0.0`.

## 5. Проверка скриптов без сервера
```bash
infra/server/test/container-test.sh          # debian:13: два прогона, SSH, ssh-audit, fail2ban, UFW
```
Ограничения контейнерного теста: нет systemd и ядра — не проверяются swap, `sysctl`, включение UFW, запуск сервисов. Это проверяется на реальной VPS по шагу 1.6.
