# Runbook: сервер (I1)

Как поднять и обслуживать VPS портала с нуля. Написано так, чтобы его выполнил человек без Infra-агента (ТЗ §20.10).
Скрипты: `infra/server/`. План и решения: `docs/infra/PLAN.md` §8.1.

## 0. Что получится

| Что | Состояние |
|---|---|
| ОС | **Rocky Linux 10**, **SELinux Enforcing**, часовой пояс UTC, NTP (chrony), swap 2 GB (метка `swapfile_t`) |
| Вход | Только по SSH-ключу. Пользователь `ganjali` (группа `wheel`), root-вход и пароли выключены |
| Пользователь `deploy` | Без sudo, группа `docker`. Ключ CI с forced command добавляется на I3 |
| Сеть | **Публичных входящих портов нет** (с 22.12.2026). **Hetzner Firewall** снаружи (только ICMP) + **firewalld** на хосте: зона `public` без сервисов и портов (`ssh` — только на время первичной настройки), `tailscale0` — в зоне `trusted`. 80/443 закрыты: веб идёт через Cloudflare Tunnel (I2) |
| Защита | fail2ban (sshd, recidive; баны через firewalld), **dnf-automatic** (только security-обновления, ежедневно в 04:30 UTC, перезагрузка только когда нужна), sysctl-hardening, journald ≤ 500 MB |
| Docker | Docker CE + Compose v2 из репозитория Docker для RHEL (ключ проверяется по отпечатку), `container-selinux`, `selinux-enabled`. Логи ротируются (10 MB × 5); порты по умолчанию публикуются только на 127.0.0.1; `no-new-privileges`, `live-restore` |
| Tailscale, cloudflared | Из RPM-репозиториев производителей (ключи по отпечатку). cloudflared — systemd-юнит `goyce-cloudflared` от отдельного пользователя, стартует после I2 |

## 1. Первичная настройка (≈ 30 минут)

Нужно: Hetzner CAX11 (Arm64) с **Rocky Linux 10** и ключом Ganjali у root (PLAN §4.3), **Hetzner Firewall `firewall-1`** (Inbound только `TCP 22` и `ICMP`), аккаунт Tailscale с ACL из шага 1.1. IP сервера в командах ниже — `<SERVER_IP>`; **в репозиторий, PR и issues IP не записывать** (репозиторий публичный).

**Порядок — сначала Tailscale** (решение EM 22.12): если сеть блокирует исходящий 22 (например, рабочий Wi-Fi), публичный SSH нужен только для первых минут — с мобильной сети. Всё остальное делается через tailnet.

### 1.1. ACL Tailscale (один раз, в админке Tailscale → Access controls)
```json
"tagOwners": { "tag:server": ["autogroup:admin"], "tag:ci": ["autogroup:admin"] },
"acls": [
  { "action": "accept", "src": ["autogroup:admin"], "dst": ["tag:server:*"] },
  { "action": "accept", "src": ["tag:ci"],          "dst": ["tag:server:22"] }
]
```
(Если в tailnet используется новый синтаксис `grants`, — то же самое через `grants`.)

### 1.2. С мобильной сети: копия репозитория и только Tailscale
```bash
ssh root@<SERVER_IP>                       # ключ, выбранный при создании сервера
dnf -y install git
git clone https://github.com/Ganjali717/goyche-ashig.git /opt/goyce/repo   # публичный — креды не нужны
cd /opt/goyce/repo && git log -1 --format='%H %s'                    # сверить коммит с отчётом Infra
install -d -m 755 /etc/goyce
install -m 600 infra/server/config.env.example /etc/goyce/infra.env  # SSH_PUBLIC=1 на этом этапе
infra/server/bootstrap.sh 50-tailscale                               # только репозиторий + пакет Tailscale
tailscale up --advertise-tags=tag:server --hostname=goyce-prod --ssh=false
```
Откройте ссылку из вывода в браузере и подтвердите. В админке Tailscale у устройства `goyce-prod` выключите **Key expiry** (иначе через 180 дней сервер выпадет из tailnet).
Проверка с компьютера (Tailscale включён, **можно уже с рабочего Wi-Fi**):
```bash
ssh root@goyce-prod 'tailscale ip -4'
```
После этого мобильная сеть больше не нужна.

### 1.3. Через tailnet: полный прогон
```bash
ssh root@goyce-prod
/opt/goyce/repo/infra/server/bootstrap.sh
```
В конце: `[main] done: changed=N`. Скрипт:
- откажется работать не на Rocky Linux / RHEL 10;
- откажется продолжать, если SELinux не Enforcing;
- откажется создавать пользователя без ключа в `/root/.ssh/authorized_keys`, чтобы не оставить вас без доступа;
- проверит конфиг sshd (`sshd -t`) до перезагрузки sshd.

**Не закрывая текущую сессию**, во втором терминале проверьте:
```bash
ssh ganjali@goyce-prod 'sudo -n true && echo OK'     # должно вывести OK
ssh root@goyce-prod                                   # должно быть: Permission denied
```
Если вход `ganjali` не работает — исправляйте в первой (root) сессии, она ещё открыта.

### 1.4. Закрыть публичный SSH
**Подключитесь через tailnet** (`ssh ganjali@goyce-prod`) и в этой сессии:
```bash
sudo sed -i 's/^SSH_PUBLIC=.*/SSH_PUBLIC=0/' /etc/goyce/infra.env
sudo /opt/goyce/repo/infra/server/bootstrap.sh 60-firewall
sudo firewall-cmd --zone=public --list-all       # services: (пусто), ports: (пусто)
```
Модуль откажется закрывать `ssh`, если tailscale не поднят или **нет открытой SSH-сессии с адреса tailnet** — это защита от потери доступа.
Затем — **после подтверждения EM** — в **Hetzner Console → Firewalls → `firewall-1`** удалить правило `TCP 22`; `ICMP` можно оставить (этап 2, PLAN §4.3).

Проверка снаружи (с компьютера, **с выключенным** Tailscale, из сети, где 22 не блокируется):
```bash
nc -vz -w 5 <SERVER_IP> 22     # timeout — порт закрыт
nc -vz -w 5 <SERVER_IP> 443    # timeout — веб только через Cloudflare Tunnel
```

### 1.5. Проверка
```bash
sudo /opt/goyce/repo/infra/server/bootstrap.sh   # повторный прогон: changed=0
getenforce                                        # Enforcing
sudo firewall-cmd --get-active-zones              # public (eth0), trusted (tailscale0)
sudo fail2ban-client status sshd
ssh-audit -n 127.0.0.1 | grep -c '\[fail\]'       # 0
swapon --show; timedatectl | grep -E 'Time zone|synchronized'
systemctl list-timers dnf-automatic.timer         # следующий запуск 04:30 UTC
docker info --format '{{.LoggingDriver}} {{.LiveRestoreEnabled}} {{.SecurityOptions}}'   # json-file true [... selinux ...]
sudo ausearch -m avc -ts boot | tail              # отказов SELinux нет
```
Результаты (без IP) записываются в отчёт этапа: `changed=0`, `ssh-audit`, `firewall-cmd --list-all`, `getenforce`.

### 1.6. Строгая политика Tailscale (после первого автодеплоя)
Файл — `docs/infra/tailscale-policy.hujson`. Ноутбуки Ganjali и CI (`tag:ci`) могут подключаться только к `tag:server` и только на tcp:22. Сервер внутрь tailnet не ходит никуда. Раздела `ssh` нет.
1. Админка Tailscale → **Access controls → JSON editor**. Сохраните текущий текст к себе: это откат.
2. Вставьте файл целиком и замените `GANJALI_LOGIN` (3 раза, в `tests`) на e-mail входа в Tailscale. В репозиторий адрес не коммитить.
3. **Save.** Консоль сначала прогоняет `tests` и не сохранит политику, если хоть один тест не прошёл.
4. Проверка:
   - с ноутбука — `ssh ganjali@goyce-prod true`;
   - CI — Actions → deploy-staging → Re-run последнего успешного запуска;
   - с сервера — `tailscale ping <ноутбук>` по-прежнему отвечает (ping идёт мимо ACL), а `ssh` или `nc` с сервера на ноутбук — нет.
5. Если что-то сломалось — вставьте сохранённый текст обратно. Вход по ключу через консоль Hetzner остаётся крайним средством.

## 2. Повседневные операции

| Задача | Команда |
|---|---|
| Применить изменения из git | `cd /opt/goyce/repo && git pull && sudo infra/server/bootstrap.sh` |
| Один модуль | `sudo infra/server/bootstrap.sh 30-ssh` |
| Кто забанен | `sudo fail2ban-client status sshd` |
| Разбанить IP | `sudo fail2ban-client set sshd unbanip <IP>` |
| Журнал автообновлений | `journalctl -u dnf-automatic.service --since -7d` |
| Нужна ли перезагрузка | `sudo dnf needs-restarting -r` |
| Отказы SELinux | `sudo ausearch -m avc -ts recent` (метки томов: `:Z`/`:z` в compose, не `setenforce 0`) |
| Файрвол | `sudo firewall-cmd --list-all-zones \| less` |

**Правило:** на сервере ничего не правится руками. Изменение → коммит в `infra/server/` → PR → `git pull` + `bootstrap.sh`. Файлы, которыми управляют скрипты, начинаются со строки «Managed by infra/server/…».

### Обновления
- **Security-обновления** (Rocky, EPEL, Docker, Tailscale, cloudflared — по мере выхода advisories) ставит dnf-automatic в 04:30 UTC (`REBOOT_TIME`); если обновлению нужна перезагрузка — перезагрузка через 5 минут. Контейнеры поднимаются сами (`restart: unless-stopped`).
- **Прочие обновления** (не security) — вручную раз в месяц, под присмотром:
  ```bash
  sudo dnf upgrade --refresh && sudo dnf needs-restarting -r || sudo systemctl reboot
  ```
  Затем проверить сайт и `docker ps`.

## 3. Аварийный доступ

| Ситуация | Что делать |
|---|---|
| Tailscale не работает, порт 22 закрыт | Hetzner Console → сервер → **Console** (веб-консоль). Пароля у root нет, поэтому: **Rescue** → включить Rescue-систему с SSH-ключом Ganjali → временно добавить в Hetzner Firewall правило `TCP 22` с IP Ganjali → загрузиться в Rescue, смонтировать диск, в `/etc/goyce/infra.env` выставить `SSH_PUBLIC=1` и `touch /.autorelabel` (Rescue-система не сохраняет метки SELinux) → перезагрузка в систему → `bootstrap.sh 60-firewall` → починить Tailscale → снова шаг 1.4 и удалить правило 22 из Hetzner Firewall |
| Потерян ключ Ganjali | Hetzner Console → **Rescue** с новым ключом (+ временное правило `TCP 22` в Hetzner Firewall) → смонтировать диск → добавить новый публичный ключ в `/home/ganjali/.ssh/authorized_keys`, `touch /.autorelabel` → перезагрузка → убрать правило 22 |
| Сломан sshd | Скрипт не перезагружает sshd при ошибке `sshd -t`. Если всё же сломан — веб-консоль или Rescue в Hetzner Console, как выше |

## 4. Решения и почему так

- **Почему NOPASSWD для `ganjali`.** Пароля у пользователя нет: вход только по ключу. Пароль sudo добавил бы ещё один секрет, который пришлось бы хранить и передавать, а при компрометации ключа давал бы мало защиты: у пользователя всё равно доступ к Docker. Защита — ключ, доступ только через tailnet, алерт на каждый вход (I5).
- **Почему `deploy` без sudo, но в группе `docker`.** Это фактически root-доступ, поэтому ключ `deploy` ограничен forced command (I3): он может только запустить деплой по digest и посмотреть статус, shell не даёт.
- **Ключи хоста.** sshd предлагает только ed25519 и RSA (`HostKey` в drop-in `10-goyce-hardening.conf`, он читается раньше `50-redhat.conf` и crypto-policies); `ssh-audit` без замечаний.
- **Два файрвола.** Hetzner Firewall отбрасывает трафик до сервера, firewalld — на сервере. Порт доступен, только если его разрешают оба; правила не дублируют друг друга и не конфликтуют.
- **SELinux не выключается.** Отказ SELinux чинится меткой (`:Z`/`:z` у тома, `semanage fcontext` + `restorecon`), а не `setenforce 0`. `bootstrap.sh` падает, если режим не Enforcing.
- **Docker и firewalld.** Docker пишет свои правила в обход зон firewalld. Поэтому в `daemon.json` стоит `"ip": "127.0.0.1"`: порт, опубликованный без явного адреса, доступен только локально. `40-docker` предупреждает, если какой-то контейнер всё же опубликован на `0.0.0.0`.

## 5. Проверка скриптов без сервера
```bash
infra/server/test/container-test.sh          # rockylinux:10: два прогона, SSH, ssh-audit, fail2ban, firewalld
```
Ограничения контейнерного теста: нет systemd и ядра — не проверяются swap, `sysctl`, SELinux, запуск firewalld и сервисов (firewalld проверяется по постоянной конфигурации через `firewall-offline-cmd`). Это проверяется на реальной VPS по шагу 1.5.
