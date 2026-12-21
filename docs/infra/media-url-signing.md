# Подпись медиа-URL `goyce-media-v1` — контракт Go API ↔ Worker

> Статус: **формат принят EM 21.12.2026** (токен в пути). Детали HLS согласуются с Developer в M3.5; общий тест-вектор — в репо.
> Реализация проверки: `infra/cloudflare/worker/src/signing.ts`. Тест-векторы: `infra/cloudflare/worker/test/vectors/media-url-v1.json`. Эталонная функция на Go ниже проверена на этих векторах (go 1.24).

## Где применяется

Только для веб-версий с `rights=portal_only` из бакета `goyce-protected`, хост `media.goycheashig.az` (staging — `media-staging.goycheashig.az`). `open` отдаётся с `cdn.goycheashig.az` без подписи; `restricted` — presigned R2 URL из CMS API (PLAN 8.7, решения EM 10.10 и 10.15).

## Формат URL

```
https://media.goycheashig.az/v1/<depth>/<exp>/<rights>/<sig>/<key>
```

| Часть | Значение |
|---|---|
| `depth` | `0` — подпись покрывает ровно `<key>`. `1…16` — подпись покрывает все ключи под первыми `depth` сегментами `<key>` (для HLS) |
| `exp` | Unix-время в секундах, 10 цифр. `now < exp ≤ now + 900 (+60 с на рассинхрон часов)` |
| `rights` | Worker отдаёт только `portal_only`. Любое другое значение — 403, даже с верной подписью |
| `sig` | base64url без `=` от HMAC-SHA256(secret, canonical), всегда 43 символа |
| `key` | Ключ объекта в R2. Сегменты по `[A-Za-z0-9][A-Za-z0-9._-]{0,127}`, длина ≤ 512, без пустых сегментов, `.` и `..` |

**Почему токен в пути, а не в query.** HLS-плейлист ссылается на вложенные плейлисты и сегменты относительными путями (`720p/index.m3u8`, `seg_00042.ts`). Браузер и hls.js разрешают их относительно URL плейлиста и **отбрасывают query**, а префикс пути сохраняют. Поэтому один токен с `depth`, указывающим на каталог ролика, открывает все его файлы без переписывания плейлистов. Query у запроса к Worker'у запрещён (403).

## Нормализация пути до проверки подписи (решение EM)

1. Рантайм Workers (как и любой WHATWG URL-парсер) **до** нашего кода схлопывает `.`/`..`, `%2e`/`%2E` и превращает `\` в `/`. Поэтому Worker видит уже нормализованный путь, а не то, что прислал атакующий.
2. В том, что осталось, Worker **отклоняет** (`hasPathTricks`): любой `%` (а значит `%2e`, `%2f`, `%5c` и двойное кодирование `%25…`), `\`, `//`, сегменты `.` и `..`. Затем — шаблон пути и набор символов сегментов.
3. **Scope вычисляется из нормализованного ключа**, а не берётся из URL как строка. Ключ вне подписанного префикса даёт другой scope → HMAC не совпадает. Сравнение префиксов «по строке» (`hls/9e8d7cX/` vs `hls/9e8d7c/`) невозможно по построению: scope всегда заканчивается на `/` и состоит из целых сегментов.
4. `depth` входит в URL, но не в подпись напрямую — он определяет scope. Изменение `depth` меняет scope → подпись не сходится (вектор «widen scope»).

Атаки в общем наборе (`attacks`, все — `reject`): выход через `../`, через `%2e%2e`, через `%252e%252e`, соседний префикс `hls/9e8d7cX/`, расширение scope через `depth`, `%2F`, `\`, `//`, `depth` = числу сегментов. Для каждой даны `path_raw` (что шлёт атакующий) и `path_seen` (что видит Worker после разбора URL); отклоняться должны обе.

## Каноническая строка

```
canonical = "goyce-media-v1" + "\n" + scope + "\n" + exp + "\n" + rights
scope     = key                                            если depth = 0
          = первые depth сегментов key, через "/", + "/"   если depth > 0
```

Секрет `MEDIA_HMAC_SECRET` — ≥ 32 случайных байта, хранится в base64url (`openssl rand 32 | basenc --base64url | tr -d '=\n'`). Свой для prod и staging. HMAC считается от **декодированных** байтов. Где лежит — PLAN §5.

## Выдача (Go API)

- Права проверяет **api** (rights, workflow `published`, для CMS — роль). Worker лишь подтверждает подпись и `rights=portal_only`.
- `exp = now + 600…900` с. Для HLS — `depth` = глубина каталога ролика (`hls/<id>/master.m3u8` → `depth=2`), `key` = мастер-плейлист.
- Ключи объектов — неизменяемые (хэш содержимого), так что кэш на краю общий для всех токенов: Worker кэширует по `key`, без токена.

```go
// SignMediaPath — reference implementation of goyce-media-v1.
func SignMediaPath(secret []byte, key string, depth int, exp int64, rights string) string {
	scope := key
	if depth > 0 {
		scope = strings.Join(strings.Split(key, "/")[:depth], "/") + "/"
	}
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte("goyce-media-v1\n" + scope + "\n" + strconv.FormatInt(exp, 10) + "\n" + rights))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return fmt.Sprintf("/v1/%d/%d/%s/%s/%s", depth, exp, rights, sig, key)
}
```

Тест в Go: прочитать `infra/cloudflare/worker/test/vectors/media-url-v1.json`, для каждого `case` сравнить `SignMediaPath(material, key, depth, exp, rights)` с полем `path`. Ключи, которые генерирует FileStore, обязаны проходить `[A-Za-z0-9][A-Za-z0-9._-]*` по сегментам — тогда ни одна строка из `attacks` не может быть результатом подписи. Материал в файле — публичное тестовое значение, нигде больше не используется.

## Ответы Worker'а

| Ситуация | Код |
|---|---|
| Любая проблема с токеном (формат, срок, подпись, rights) | 403, тело одинаковое — без подсказок |
| Токен верный, объекта нет | 404 |
| Range | 206 + `Content-Range`; неудовлетворимый — 416 |
| `If-None-Match` совпал | 304 |
| Метод не GET/HEAD/OPTIONS | 405 |

Заголовки ответа: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: same-site` (встраивание на чужих сайтах блокирует браузер), `Content-Disposition: inline`, `Cache-Control: private, max-age=300`. CORS — только для origin из `ALLOWED_ORIGINS`.

## Токен не попадает в логи (решение EM)

- **Worker:** invocation logs выключены (`observability.logs.invocation_logs: false` — они пишут полный URL); собственные строки лога содержат только вердикт и длину пути, без пути и `<sig>` (покрыто тестом).
- **Caddy и VPS:** запросы к `media.*` до VPS не доходят (Worker → R2). api отдаёт подписанные URL в **теле** ответа; Caddy логирует только метод, путь и статус, тела не логирует. **Developer:** не писать сгенерированные URL в логи api — в лог только `key` и `exp`.
- **cloudflared:** уровень логов `info` (URL запросов пишутся только на `debug`); сам `media.*` через туннель не идёт.
- **Cloudflare (дашборд):** Security Events и аналитика на Free показывают пути заблокированных запросов. Logpush на Free нет, так что наружу логи не уходят; остаточный риск — токен виден в дашборде владельцу аккаунта, живёт ≤ 15 мин и открывает один объект или один ролик. Принимаем.

## Изменение формата

Новая версия — новый префикс (`/v2/…`, `goyce-media-v2`). Worker какое-то время принимает обе, Go переключается, затем v1 удаляется. Векторы — в том же PR.
