# M3 — вход, CMS, формы: план (Developer, 2026-12-21)

План по требованиям EM от 2026-12-21. Где требования EM расходятся с `docs/SECURITY.md` §4, работаем по EM, а расхождения перечислены в конце с пометкой «[Dev, ждёт EM]». Работа идёт без остановки после плана.

## 1. Схема БД (миграция `00003_cms.sql`)

| Таблица | Назначение | Ключевые поля |
|---|---|---|
| `users` | редакторы | `id uuid`, `email citext unique`, `password_hash` (argon2id, PHC-строка), `totp_secret` (bytea: AES-256-GCM, ключ `AUTH_KEY` из env), `totp_last_step bigint` (защита от повтора кода), `role` ∈ super_admin / science_editor / content_editor / media_archivist, `active`, `failed_logins`, `locked_until`, `created_at`, `last_login_at` |
| `sessions` | серверные сессии | `token_hash bytea pk` (SHA-256 токена, сам токен только в cookie), `user_id → users ON DELETE CASCADE`, `csrf_token text`, `created_at`, `last_seen_at`, `expires_at` (абсолютный срок) |
| `login_throttle` | блокировка по IP | `ip_key text pk` (HMAC-SHA256 IP по `AUTH_KEY`, сам IP не хранится), `failures`, `window_start`, `locked_until` |
| `audit_log` | журнал только на дописывание | `id bigserial`, `at`, `actor_id`, `actor_email`, `action`, `entity_kind`, `entity_id`, `ip_hash`, `diff jsonb`. Роли `goyce_app` отозваны `UPDATE`, `DELETE` и `TRUNCATE` |
| `submissions` | заявки «Material təqdim et» и «Əlaqə» | `id uuid`, `form` ∈ material / contact, `name`, `email`, `subject`, `message`, `material_type`, `consent bool`, `status` ∈ yeni / baxilir / qebul / redd, `created_at`, `updated_at`. IP не хранится |

Для удаления связей из CMS добавляются sqlc-запросы `DeleteRelation` и `ListRelationsOf`. Сохранение контента идёт через существующий `postgres.Load` (upsert одного элемента в транзакции вместе с index и `item_fields`).

## 2. Аутентификация

- **Пароль.** argon2id (`golang.org/x/crypto/argon2`): m = 64 MiB, t = 3, p = 2, соль 16 байт. Хранится в PHC-строке, поэтому параметры можно повысить без миграции. Длина 12–256 символов. Сравнение в постоянное время. Для несуществующего e-mail тоже считается хэш (выравнивание по времени).
- **TOTP.** RFC 6238 (SHA-1, 6 цифр, шаг 30 с, окно ±1), своя реализация на HMAC из stdlib, около 60 строк, проверяется тест-векторами RFC. Обязателен для всех ролей: без TOTP вход невозможен. Один и тот же шаг дважды не принимается (`totp_last_step`).
- **Вход за один запрос.** `POST /api/v1/cms/login {email, password, totp}`. Любая ошибка даёт один и тот же ответ `401 invalid_credentials`. По нему не понять, что именно неверно и существует ли пользователь.
- **Блокировка.**
  - Аккаунт: после 5 неудач за 15 минут — пауза 1 → 2 → 4 … до 60 минут; во время паузы `429 locked`, пароль не проверяется.
  - IP: тот же счётчик по `ip_key`.
  - Каждая неудача, блокировка и успех пишутся в аудит.
- **Сессия.**
  - cookie `__Host-goyce_session` (в dev на http — `goyce_session` без Secure): HttpOnly, SameSite=Strict, Path=/;
  - токен 32 байта из crypto/rand;
  - неактивность 8 ч, абсолютный срок 7 дней;
  - после входа выдаётся новый токен (ротация), logout удаляет строку на сервере;
  - смена роли или деактивация удаляет все сессии пользователя.
- **CSRF.** Токен сессии (32 байта) приходит в ответе `POST /cms/login` и `GET /cms/session`. Все `POST/PUT/PATCH/DELETE` под `/api/v1/cms/` требуют заголовок `X-CSRF-Token` (сравнение в постоянное время) и `Origin` (если есть) = `BASE_URL` или origin dev-сервера. Без токена — 403.
- **Первый админ — только CLI.**
  - Команда: `api user create --email a@b --role super_admin`. Пароль вводится скрыто (`golang.org/x/term`) дважды.
  - Секрет TOTP показывается один раз: строкой base32 и ссылкой `otpauth://`. Её можно вставить в Aegis или Google Authenticator («ввести ключ вручную»).
  - Ещё команды: `api user reset-totp`, `api user set-password`, `api user list`.
  - Дефолтных паролей нет нигде: ни в seed, ни в compose, ни в тестах (в тестах пароль генерируется).

## 3. Эндпоинты

Все под `/api/v1/cms/`, ответы `Cache-Control: no-store`. Роль проверяет `service`, хендлер — нет (SECURITY §4).

| Метод и путь | Что делает | Роли |
|---|---|---|
| `POST /cms/login`, `POST /cms/logout`, `GET /cms/session` | вход, выход, текущий пользователь + CSRF | все (login — без сессии) |
| `GET /cms/items?kind=&q=&workflow=&cursor=` | список с поиском и фильтром статуса, включая черновики | все |
| `GET /cms/items/{kind}/{id}` | элемент + `editorNote` + связи | все |
| `POST /cms/items/{kind}` / `PUT /cms/items/{kind}/{id}` | создать / сохранить (кроме workflow) | super_admin, science_editor, content_editor (media — ещё media_archivist) |
| `POST /cms/items/{kind}/{id}/workflow {to}` | переход по workflow | см. матрицу |
| `DELETE /cms/items/{kind}/{id}` | удаление (только draft и archived) | super_admin |
| `PUT /cms/items/{kind}/{id}/relations` | набор связей элемента (Relation.Valid) | как сохранение |
| `GET/PUT /cms/featured` | подборка главной | GET — все, PUT — super_admin, science_editor |
| `GET /cms/audit?entity=&cursor=` | журнал с diff | super_admin, science_editor |
| `GET /cms/users`, `POST /cms/users`, `PUT /cms/users/{id}` | управление редакторами | super_admin |
| `GET /cms/submissions?form=&status=`, `PUT /cms/submissions/{id} {status}` | входящие заявки | super_admin, science_editor, content_editor |
| `POST /api/v1/submissions`, `POST /api/v1/contact` | публичные формы | без входа |

Страницы «Haqqında» и «Göyçə» — это элементы `kind=page`, их редактирует тот же редактор.

## 4. Матрица ролей и workflow

| Действие | super_admin | science_editor | content_editor | media_archivist |
|---|---|---|---|---|
| читать CMS, черновики | ✔ | ✔ | ✔ | ✔ |
| создать / изменить контент | ✔ | ✔ | ✔ | только `media` |
| draft → in_edit → in_review | ✔ | ✔ | ✔ | только `media` |
| in_review → approved, approved → published, → archived, вернуть в draft | ✔ | ✔ | ✗ | ✗ |
| удалить | ✔ | ✗ | ✗ | ✗ |
| featured PUT | ✔ | ✔ | ✗ | ✗ |
| пользователи | ✔ | ✗ | ✗ | ✗ |
| аудит | ✔ | ✔ | ✗ | ✗ |
| заявки | ✔ | ✔ | ✔ | ✗ |

Допустимые переходы:
- draft → in_edit → in_review → approved → published;
- published → archived;
- любой статус, кроме published → draft (вернуть на доработку);
- archived → draft.

Публикация (→ published) возможна только из approved и только ролями super_admin и science_editor. Сменить свою роль нельзя. Тест-матрица в CI перебирает каждую роль × каждый эндпоинт: без сессии → 401, чужая роль → 403.

## 5. CMS UI (`/cms`, отдельный lazy-чанк)

- `/cms/login`: e-mail, пароль, 6-значный код.
- Сайдбар: Kontent (по видам), Seçilmişlər, Səhifələр, Daxil olanlar, Audit, İstifadəçilər.
- **Список:** поиск, фильтр по статусу и виду, бейджи workflow, sourceStatus, rights.
- **Форма:** поля вида собираются из схемы полей на клиенте (строка, текст, число, список строк, выбор из таксономии). Плюс блок «Redaksiya»:
  - sourceStatus, rights;
  - editor_note — сюда попадает импортированный `_research`;
  - связи;
  - кнопки переходов, доступные роли.
- **Аудит:** список событий, diff «было / стало» по полям.
- **Адаптивность (M2.9, правило 13):** ≥1024 полная версия; 768–1023 — свёрнутый сайдбар; <768 — просмотр и простые правки с предупреждением «Daha geniş ekranda redaktə edin».

## 6. Формы (SECURITY §5a)

- **Turnstile.** siteverify, ключи `TURNSTILE_SECRET` и `TURNSTILE_SITEKEY`. В dev — тестовые ключи Cloudflare (публичные, документированные), вписываются в `.env.example`.
- **Honeypot** `website`: если заполнен, ответ 202 как при успехе, но запись не сохраняется.
- **Rate limit:** 5 заявок в 10 минут с IP.
- **Лимиты:**
  - тело ≤ 32 KB;
  - name ≤ 120, email ≤ 254, subject ≤ 200, message ≤ 5000;
  - без `consent=true` → 422.
- **Очистка.** Задача в `api serve` раз в сутки и команда `api cleanup` удаляют заявки старше 12 месяцев. В аудит идёт только их число.
- **Файлы.** Не принимаются до M3.5 (карантин).

## 7. Обязательные тесты безопасности (CI)

1. Вход без TOTP или с неверным кодом → 401. Повтор кода → 401. Перебор: 6-я попытка → 429 даже с верным паролем.
2. Каждый `/api/v1/cms/*`: без сессии → 401, роль без права → 403 (табличный тест по матрице).
3. Мутация без `X-CSRF-Token` или с чужим токеном → 403.
4. На конфиге production (без preview-обёртки) черновик и restricted не видны ни в одном публичном эндпоинте, включая поиск, sitemap и связи.
5. Заглушка до M3.5: `restricted` media не отдаётся. Presigned на 5 минут — в M3.5.
6. Формы: без Turnstile → 400; honeypot → 202 без записи; 6-я заявка → 429; без согласия → 422; превышение длины → 413/422 без эха.
7. Логи: перехват slog в тестах входа, CLI и форм. В выводе нет пароля, токена сессии, CSRF, секрета TOTP, DSN, подписанных URL.

## 8. Отклонения от SECURITY.md §4 — [Dev, ждёт EM]

- argon2id вместо bcrypt — требование EM.
- Сессия 8 ч / 7 дней вместо 30 мин / 12 ч — требование EM.
- TOTP обязателен для всех ролей, а не только для двух — требование EM.
- Новые runtime-зависимости `golang.org/x/crypto` (argon2) и `golang.org/x/term` (скрытый ввод пароля) — это официальные модули Go. Без них argon2id и скрытый ввод требовали бы своей криптографии, а это небезопаснее.
- QR в терминале не рисуется: для этого нужна ещё одна зависимость. Секрет показывается строкой и ссылкой `otpauth://`.
- Правку SECURITY.md (§4 под решения EM) предлагаю EM. Сам файл без согласия EM не меняю.
