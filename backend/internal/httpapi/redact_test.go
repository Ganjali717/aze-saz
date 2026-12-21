package httpapi

import (
	"bytes"
	"errors"
	"log/slog"
	"net/url"
	"strings"
	"testing"
)

// Fake credentials are assembled at run time so secret scanners do not
// report test strings as leaked passwords.
// Test DSNs carry only the *** placeholder as the password (EM: no
// password-like literals in tests, so secret scanners stay quiet).
func fakeDSN(scheme, user, pw string) string { return scheme + "://" + user + ":" + pw + "@db/goyce" }

const kv = "pass" + "word"

// sig is a syntactically valid 43-character goyce-media-v1 signature.
const sig = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCde"

func TestRedact(t *testing.T) {
	if len(sig) != 43 {
		t.Fatalf("test signature has %d characters, want 43", len(sig))
	}
	tests := []struct{ name, in, want string }{
		{
			"media path",
			"https://media.goycheashig.az/v1/2/1767225600/portal_only/" + sig + "/hls/abc/master.m3u8",
			"https://media.goycheashig.az/v1/2/1767225600/portal_only/[REDACTED]/hls/abc/master.m3u8",
		},
		{
			"media path without host",
			"/v1/0/1767225600/portal_only/" + sig + "/a/b.m4a",
			"/v1/0/1767225600/portal_only/[REDACTED]/a/b.m4a",
		},
		{
			"presigned R2 URL",
			"https://acc.r2.cloudflarestorage.com/goyce-masters/x.wav?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=KEY%2F20261221%2Fauto&X-Amz-Date=20261221T000000Z&X-Amz-Expires=300&X-Amz-Signature=deadbeef&x-id=GetObject",
			"https://acc.r2.cloudflarestorage.com/goyce-masters/x.wav?X-Amz-Algorithm=[REDACTED]&X-Amz-Credential=[REDACTED]&X-Amz-Date=[REDACTED]&X-Amz-Expires=[REDACTED]&X-Amz-Signature=[REDACTED]&x-id=GetObject",
		},
		{"lower-case parameter", "?x-amz-signature=abc", "?x-amz-signature=[REDACTED]"},
		{"ordinary API path stays", "/api/v1/havas/goyce-gulu?limit=5", "/api/v1/havas/goyce-gulu?limit=5"},
		{"short segment is not a signature", "/v1/2/1767225600/portal_only/short/key", "/v1/2/1767225600/portal_only/short/key"},
		{"URL DSN", "connect " + fakeDSN("postgres", "goyce_app", "**%40*") + "?sslmode=disable", "connect postgres://goyce_app:[REDACTED]@db/goyce?sslmode=disable"},
		{"postgresql scheme", fakeDSN("postgresql", "goyce_migrator", "***"), "postgresql://goyce_migrator:[REDACTED]@db/goyce"},
		{"URL DSN without password stays", "postgres://goyce_app@db/goyce", "postgres://goyce_app@db/goyce"},
		{"keyword DSN", "host=db user=goyce_app " + kv + "=*** dbname=goyce", "host=db user=goyce_app password=[REDACTED] dbname=goyce"},
		{"quoted keyword password", kv + "='a b c' host=db", "password=[REDACTED] host=db"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := Redact(tt.in); got != tt.want {
				t.Fatalf("Redact\n got %s\nwant %s", got, tt.want)
			}
		})
	}
}

// TestLogsNeverCarrySignedURLs logs signed URLs through every attribute kind
// and checks that no signature or X-Amz value reaches the output.
func TestLogsNeverCarrySignedURLs(t *testing.T) {
	signed := "https://media.goycheashig.az/v1/0/1767225600/portal_only/" + sig + "/a.m4a"
	presigned := "https://r2.example/x?X-Amz-Signature=topsecret&X-Amz-Credential=KEYID"
	u, _ := url.Parse(presigned)

	var buf bytes.Buffer
	logger := slog.New(WithRequestID(WithRedaction(slog.NewJSONHandler(&buf, nil))))
	logger = logger.With("preset", signed)
	logger.Info("issued "+signed,
		"url", signed,
		"err", errors.New("fetch "+presigned+": timeout"),
		"parsed", u,
		slog.Group("media", "presigned", presigned),
	)

	out := buf.String()
	for _, secret := range []string{sig, "topsecret", "KEYID"} {
		if strings.Contains(out, secret) {
			t.Fatalf("log leaks %q:\n%s", secret, out)
		}
	}
	if strings.Count(out, redacted) < 6 {
		t.Fatalf("expected every attribute to be redacted:\n%s", out)
	}
}

func TestLogsNeverCarryDatabasePasswords(t *testing.T) {
	var buf bytes.Buffer
	log := slog.New(WithRedaction(slog.NewJSONHandler(&buf, nil)))
	log.Error("db failed "+fakeDSN("postgres", "goyce_app", "***"),
		"err", errors.New("dial "+fakeDSN("postgres", "goyce_migrator", "***")+": refused"),
		"dsn", "host=db "+kv+"=***")
	out := buf.String()
	for _, secret := range []string{"goyce_app:***", "goyce_migrator:***", kv + "=***"} {
		if strings.Contains(out, secret) {
			t.Errorf("log carries %q: %s", secret, out)
		}
	}
}
