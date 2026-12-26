# Передача проекта

Для того, кто будет сопровождать портал. Состояние на 24.12.2026. Как пользоваться админкой — `OWNER-GUIDE.md`.

## 1. Что это

Портал наследия ашугов Гёйчи: публичный сайт, админка `/cms` и API в одном сервисе.

| Часть | Технология | Где |
|---|---|---|
| Сервер, API, раздача сайта | Go 1.26, PostgreSQL 18, sqlc, goose | `backend/` |
| Сайт и админка | React 18, TypeScript, Vite | `frontend/` |
| Обработка файлов | тот же Go-образ и ffmpeg, `api media worker` | `backend/internal/media` |
| Файлы | Cloudflare R2 (S3) | бакеты: public, protected, masters, quarantine |
| Антивирус | ClamAV | проверяет файл до попадания в публичный бакет |
| Вход снаружи | Cloudflare Tunnel → Caddy → api | `infra/` |

Подробности: `ARCHITECTURE.md`, правила безопасности — `SECURITY.md`, контракт API — `api/openapi.yaml`.

**Путь файла:** браузер → карантин → антивирус → перекодирование → публичный или закрытый бакет. Файл с ограниченным доступом публичной копии не получает.

**Права** проверяет сервер на каждый запрос: `backend/internal/cms/roles.go`. Каждое изменение пишется в журнал.

## 2. Запустить у себя

`MORNING.md`, раздел 1: клон, `scripts/dev-env`, `docker compose up -d`, сайт на `http://localhost:8080`.

| Проверка | Команда |
|---|---|
| Go | `cd backend && go test ./...` |
| PostgreSQL | `scripts/test-pg.sh` |
| Сайт: типы, стиль, unit | `cd frontend && npx tsc -b && npx eslint . && npx vitest run` |
| Браузер, API подменён | `cd frontend && npx playwright test` |
| Браузер, настоящий сервер | `scripts/e2e-cms.sh` (нужна пустая база) |
| Размер JS | `node frontend/scripts/check-bundle.mjs` |

Всё это идёт и в CI. Мержит в `main` только Ganjali или EM.

## 3. Деплой

- **Staging:** мерж в `main` выкатывает сам.
- **Prod:** тег `vX.Y.Z` → дождаться CI → Actions → **deploy-prod** → подтвердить.
- **Откат:** deploy-prod с предыдущего тега. Миграции назад не откатываются, поэтому пишутся совместимыми на один выпуск.

Полностью: `infra/runbook-deploy.md`. Сервер с нуля: `infra/runbook-server.md`. Бакеты: `infra/runbook-r2-setup.md`.

**Первый администратор** создаётся только на сервере, пароль вводится скрыто:

```bash
sudo docker exec -it goyce-prod-api-1 /usr/local/bin/api user create --email <адрес> --role super_admin
```

### Почта через Cloudflare (`goyce-mail`)

Решение Ganjali 25.12: бесплатный тариф Cloudflare. Письма доходят **только на адреса, подтверждённые** в Cloudflare → Email → Email Routing → Destination addresses.

Как устроено: `api` сообщает только, какое из трёх писем кому отправить, и подписывает запрос (HMAC, время, одноразовый номер). Письма: «новый пароль», «пароль изменён» и «2FA сброшена». Worker `goyce-mail` проверяет подпись, отклоняет запросы старше 5 минут и повторы, сам собирает письмо (HTML и текст) и отправляет его с `no-reply@goycheashig.az`. Чужой текст или ссылку через него отправить нельзя. Код и тесты: `infra/cloudflare/mail-worker`.

Слова писем лежат в `backend/internal/cms/letters.json`, копия — в `infra/cloudflare/mail-worker/src/letters.json`; тест не даёт им разойтись. Письма на азербайджанском, как и сама CMS; тексты на английском и русском готовы. Картинка в шапке — `/brand/mail-logo.png` на нашем сайте.

**`api` и Worker обновляются вместе.** Пока одна сторона старая, письма не уходят («Məktub göndərilmədi» в журнале). Staging обновляет обе сам, на prod запустите `deploy-mail-worker` с того же тега, что и сайт.

Включить на среде (сначала staging, потом prod):

1. Права токена `CF_WORKERS_TOKEN`: Account → Workers Scripts → Edit; Zone `goycheashig.az` → Workers Routes → Edit. Это те же права, с которыми выкатывается `goyce-media`. Нужно ли отдельное право для привязки `send_email`, до первого деплоя не проверено: если он ответит `Authentication error`, добавьте Account → Email Sending → Edit.
2. Создайте секрет и положите одно и то же значение в GitHub и на сервер. На экран он не выводится:

   ```bash
   S=$(openssl rand 32 | basenc --base64url | tr -d '=\n')
   printf '%s' "$S" | gh secret set MAIL_HMAC_SECRET_STAGING --repo Ganjali717/goyche-ashig
   printf '%s\n' "$S" | ssh goyce-prod 'sudo /usr/local/sbin/goyce-set-secret staging MAIL_HMAC_SECRET'; unset S
   ```

   Для prod: `MAIL_HMAC_SECRET_PROD` и `goyce-set-secret prod`, значение другое.
3. Worker staging выкатывается сам при push в `main` (`deploy-mail-worker`). Если он прошёл раньше, чем появился секрет, нажмите в этом запуске **Re-run all jobs**. Prod — Run workflow с тега `vX.Y.Z`.
4. **После** деплоя Worker'а задайте тем же `goyce-set-secret`: `MAIL_WORKER_URL` = `https://mailer-staging.goycheashig.az` (prod: `https://mailer.goycheashig.az`), затем `MAIL_DRIVER` = `cloudflare-worker`, и повторите деплой сайта. Без адреса или секрета `api` с этим драйвером не запустится и напишет почему.
5. Проверьте: `/cms/login` → «Şifrəni unutmusunuz?». Итог виден в журнале CMS: «Məktub göndərildi», «Məktub getmədi: e-poçt Cloudflare-də təsdiqlənməyib» или «Məktub göndərilmədi» с причиной.

Через SMTP уходят те же письма, но только текстом, без оформления.

### Почта (SMTP)

Нужна для «Şifrəni unutmusunuz?» и уведомлений о смене пароля и сбросе 2FA. Без неё всё остальное работает, а страница восстановления просит обратиться к главному администратору.

| Переменная | Значение |
|---|---|
| `SMTP_HOST` | сервер почты |
| `SMTP_PORT` | `587` (STARTTLS, по умолчанию) или `465` (TLS). Без шифрования письма не отправляются |
| `SMTP_USER` | логин |
| `SMTP_PASS` | пароль, **только через `goyce-set-secret`** |
| `MAIL_FROM` | `Göyçə Aşıq Məktəbi <адрес@домен>` |

1. Выберите почтового провайдера и создайте у него пароль для отправки.
2. Настройте в DNS записи SPF, DKIM и DMARC, которые он даст. Без них письма попадут в спам.
3. Задайте переменные контейнеру `api` и перезапустите его. Неверный `MAIL_FROM` или порт остановит запуск с понятной ошибкой.
4. Проверьте: `/cms/login` → «Şifrəni unutmusunuz?» → письмо приходит. Если нет, в логе `api` ищите `password reset not sent`.

В разработке письма не уходят, а пишутся в лог `api`.

## 4. Бэкапы и восстановление

План: restic → Backblaze B2, ключ сервера не умеет удалять, скрытое хранится 30 дней. Описание — `infra/runbook-backup-restore.md`.

**Внимание:** в этом документе разделы «Расписание» и «Полное восстановление сервера» пустые, помечены «I4». Я не видел подтверждения, что бэкапы идут и что восстановление проверяли. **До открытия сайта это нужно сделать и записать.**

Внутри админки есть своя страховка: версии материалов и страниц, корзина на 30 дней. Она не заменяет бэкап.

## 5. Наблюдение

| Что | Где |
|---|---|
| Жив ли сервис | `/api/v1/health`; готов ли, с базой — `/api/v1/ready` |
| Логи | JSON в stdout контейнера: `sudo docker logs --tail 100 goyce-prod-api-1` |
| Кто что менял | админка → Ayarlar → Audit tarixçəsi |
| Недоступные видео YouTube | админка, проверка раз в сутки |
| Расход R2 и Workers | `infra/runbook-media-quota.md` |

Внешние оповещения (Healthchecks) описаны в плане Infra. Включены ли они, я не проверял.

## 6. За что отвечает Infra

Нужно для работы того, что уже сделано:

- [ ] Бакеты карантина `goyce-quarantine` и `goyce-quarantine-staging`, доступ токенам, переменная `S3_QUARANTINE_BUCKET` у api **и** media-worker. Без неё загрузка частями выключена.
- [ ] Правило удаления для карантина и CORS бакета для адреса сайта.
- [ ] ClamAV: `StreamMaxLength`, `MaxFileSize`, `MaxScanSize` — 512 МБ. Иначе большие файлы останутся «Yoxlanılır».
- [ ] Caddy: тело запроса до 90 МБ для `POST /api/v1/submissions`.
- [ ] Ключи Turnstile для настоящего домена (`docs/infra/runbook-i2.md`, §7). Без них формы сайта отвечают ошибкой.
- [ ] CSP в Caddy: разрешить `frame-src https://www.youtube-nocookie.com`, если Caddy ставит свою политику.
- [ ] Миграции до 00028: деплой применяет их сам.
- [ ] DNS и домен.
- [ ] Проверить после https: загрузка файла больше 100 МБ с обрывом связи.

## 7. Известные ограничения

- **Языки.** Интерфейс на трёх языках, но отдельных адресов `/en`, `/ru` и hreflang нет: поисковики видят азербайджанскую версию. Переводы интерфейса сделаны машиной, их нужно вычитать.
- **Писем нет.** Приглашения и сбросы — ссылкой, которую передаёт администратор. О новом обращении портал не сообщает.
- **Радио скрыто,** пока нет опубликованных аудиозаписей.
- **«Sazın səsi»** нет: нет записи звучания саза.
- **PDF публикаций** нет: в базе только библиография.
- **Машинного черновика перевода** нет.
- **Из админки не меняются** название портала, логотип и favicon.
- **3D-саз** проверен в Chromium с программной отрисовкой, на настоящих телефонах — нет.
- **Lighthouse** измерен локально на демо-данных (`quality/LIGHTHOUSE.md`), на staging — нет.
- **Dependabot** в последний раз показывал 2 уязвимости среднего уровня и держит PR #129.

Решения и отступления от макетов: `em/PROGRESS.md`.

## 8. Где что менять

| Задача | Файл |
|---|---|
| Тексты сайта | `frontend/src/i18n/az.ts`, `en.ts`, `ru.ts`; админка — `azCms.ts` |
| Цвета, отступы | `frontend/src/styles/tokens.css` |
| Название, домен | `frontend/src/config/brand.ts` |
| Поля типа | `backend/internal/domain/content.go`, миграция, `frontend/src/features/cms/model.ts` |
| Что обязательно для публикации | `backend/internal/cms/completeness.go` |
| Права ролей | `backend/internal/cms/roles.go` и тест матрицы |
| Новая страница сайта | `frontend/src/app/routes.tsx` **и** `backend/cmd/api/web.go`: иначе она ответит 404 поисковику |

## Карта Göyçə

- Сёла берутся из базы (широта и долгота в редакторе места), остальное — готовые файлы в `assets/map/`.
- Обновить озеро, дороги и рельеф: команда в начале `scripts/map/build.py`. Нужен доступ в интернет, сайту он не нужен.
- Подпись «© OpenStreetMap contributors» убирать нельзя: этого требует лицензия ODbL.
