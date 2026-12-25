package config

import (
	"fmt"
	"strings"
	"testing"
)

// Test DSNs are assembled at run time: a literal user:password@host would be
// reported by the secret scanners even though it is fake.
func dsnWith(user, pw string) string { return "postgres://" + user + ":" + pw + "@db:5432/goyce" }

// Test DSNs carry only the *** placeholder as the password (EM, M2.7).
var testDSN = dsnWith("goyce_app", "***")

func TestFromLookup(t *testing.T) {
	tests := []struct {
		name    string
		env     map[string]string
		want    Config
		wantErr bool
	}{
		{
			name: "defaults",
			env:  map[string]string{},
			want: Config{Addr: ":8080", Env: EnvDevelopment, BaseURL: "https://goycheashig.az", LogFormat: LogText, MediaDir: "/srv/media", TrustedProxy: ProxyNone},
		},
		{
			name: "explicit values",
			env: map[string]string{
				"API_ADDR":     "127.0.0.1:9000",
				"APP_ENV":      "production",
				"BASE_URL":     "https://staging.goycheashig.az",
				"DATABASE_URL": testDSN,
			},
			want: Config{Addr: "127.0.0.1:9000", Env: EnvProduction, BaseURL: "https://staging.goycheashig.az", LogFormat: LogJSON, MediaDir: "/srv/media", TrustedProxy: ProxyNone, DatabaseURL: testDSN},
		},
		{
			name: "empty values fall back to defaults",
			env:  map[string]string{"API_ADDR": "", "APP_ENV": "", "BASE_URL": ""},
			want: Config{Addr: ":8080", Env: EnvDevelopment, BaseURL: "https://goycheashig.az", LogFormat: LogText, MediaDir: "/srv/media", TrustedProxy: ProxyNone},
		},
		{
			name: "trailing slash is trimmed",
			env:  map[string]string{"BASE_URL": "http://localhost:5173/"},
			want: Config{Addr: ":8080", Env: EnvDevelopment, BaseURL: "http://localhost:5173", LogFormat: LogText, MediaDir: "/srv/media", TrustedProxy: ProxyNone},
		},
		{
			name: "explicit log format overrides the environment default",
			env:  map[string]string{"APP_ENV": "production", "LOG_FORMAT": "text", "DATABASE_URL": testDSN},
			want: Config{Addr: ":8080", Env: EnvProduction, BaseURL: "https://goycheashig.az", LogFormat: LogText, MediaDir: "/srv/media", TrustedProxy: ProxyNone, DatabaseURL: testDSN},
		},
		{
			name: "json logs in development",
			env:  map[string]string{"LOG_FORMAT": "json"},
			want: Config{Addr: ":8080", Env: EnvDevelopment, BaseURL: "https://goycheashig.az", LogFormat: LogJSON, MediaDir: "/srv/media", TrustedProxy: ProxyNone},
		},
		{name: "unknown log format", env: map[string]string{"LOG_FORMAT": "xml"}, wantErr: true},
		{
			name: "staging with media dir and cloudflare proxy",
			env:  map[string]string{"APP_ENV": "staging", "MEDIA_DIR": "/data", "TRUSTED_PROXY": "cloudflare"},
			want: Config{Addr: ":8080", Env: EnvStaging, BaseURL: "https://goycheashig.az", LogFormat: LogText, MediaDir: "/data", TrustedProxy: ProxyCloudflare},
		},
		{name: "production needs a database", env: map[string]string{"APP_ENV": "production"}, wantErr: true},
		{
			name: "both DSNs",
			env:  map[string]string{"DATABASE_URL": "postgres://a@h/d", "MIGRATE_DATABASE_URL": "postgres://m@h/d"},
			want: Config{Addr: ":8080", Env: EnvDevelopment, BaseURL: "https://goycheashig.az", LogFormat: LogText, MediaDir: "/srv/media", TrustedProxy: ProxyNone, DatabaseURL: "postgres://a@h/d", MigrateDatabaseURL: "postgres://m@h/d"},
		},
		{name: "unknown environment", env: map[string]string{"APP_ENV": "qa"}, wantErr: true},
		{name: "unknown proxy", env: map[string]string{"TRUSTED_PROXY": "nginx"}, wantErr: true},
		{name: "base url without scheme", env: map[string]string{"BASE_URL": "goycheashig.az"}, wantErr: true},
		{name: "base url with path", env: map[string]string{"BASE_URL": "https://goycheashig.az/az"}, wantErr: true},
		{name: "base url with other scheme", env: map[string]string{"BASE_URL": "ftp://goycheashig.az"}, wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := FromLookup(func(k string) (string, bool) {
				v, ok := tt.env[k]
				return v, ok
			})
			if tt.wantErr {
				if err == nil {
					t.Fatalf("expected error, got config %+v", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			// Media defaults (M3.5) follow MediaDir.
			if tt.want.S3Region == "" {
				tt.want.S3Region = "auto"
			}
			if tt.want.QuarantineDir == "" {
				tt.want.QuarantineDir = tt.want.MediaDir + "/quarantine"
			}
			// Bucket defaults: production names; staging overrides them.
			if tt.want.S3BucketPublic == "" {
				tt.want.S3BucketPublic, tt.want.S3BucketProtected, tt.want.S3BucketMasters = "goyce-public", "goyce-protected", "goyce-masters"
			}
			if tt.want.Env == EnvDevelopment { // elsewhere: off until it is named
				tt.want.S3QuarantineBucket = "goyce-quarantine"
			}
			if got != tt.want {
				t.Fatalf("got %+v, want %+v", got, tt.want)
			}
		})
	}
}

func TestConfigStringHidesDSNs(t *testing.T) {
	c := Config{DatabaseURL: testDSN, MigrateDatabaseURL: dsnWith("goyce_migrator", "***")}
	for _, out := range []string{c.String(), fmt.Sprintf("%v", c), fmt.Sprintf("%+v", c)} {
		if strings.Contains(out, "***") || strings.Contains(out, "postgres://") {
			t.Errorf("config printed a DSN: %s", out)
		}
	}
}

// In docker compose, DB_HOST and the role passwords are enough; explicit
// DSNs win; the password is escaped.
func TestDSNFromDBVars(t *testing.T) {
	env := map[string]string{"DB_HOST": "postgres", "DB_APP_PASSWORD": "a/b@c", "DB_MIGRATOR_PASSWORD": "m1"}
	cfg, err := FromLookup(func(k string) (string, bool) { v, ok := env[k]; return v, ok })
	if err != nil {
		t.Fatal(err)
	}
	if cfg.DatabaseURL != "postgres://goyce_app:a%2Fb%40c@postgres:5432/goyce?sslmode=disable" ||
		cfg.MigrateDatabaseURL != "postgres://goyce_migrator:m1@postgres:5432/goyce?sslmode=disable" {
		t.Fatalf("dsn: %s / %s", cfg.DatabaseURL, cfg.MigrateDatabaseURL)
	}
	env["DATABASE_URL"] = "postgres://x@h/db"
	if cfg, _ = FromLookup(func(k string) (string, bool) { v, ok := env[k]; return v, ok }); cfg.DatabaseURL != "postgres://x@h/db" {
		t.Fatalf("explicit DSN lost: %s", cfg.DatabaseURL)
	}
}

// The site key is public, so the secret must never stand in its place.
func TestTurnstileKeys(t *testing.T) {
	env := func(site, secret string) func(string) (string, bool) {
		m := map[string]string{"TURNSTILE_SITEKEY": site, "TURNSTILE_SECRET": secret}
		return func(k string) (string, bool) { v, ok := m[k]; return v, ok }
	}
	c, err := FromLookup(env(" 0xSITE ", "0xSECRET"))
	if err != nil || c.TurnstileSiteKey != "0xSITE" {
		t.Fatalf("%q %v", c.TurnstileSiteKey, err)
	}
	if _, err := FromLookup(env("0xSECRET", "0xSECRET")); err == nil || strings.Contains(err.Error(), "0xSECRET") {
		t.Fatalf("the secret as the site key: %v", err)
	}
	if c, err := FromLookup(env("", "")); err != nil || c.TurnstileSiteKey != "" {
		t.Fatalf("without keys: %v", err)
	}
}

func TestSMTPSettings(t *testing.T) {
	env := func(kv ...string) (Config, error) {
		m := map[string]string{"SMTP_HOST": "smtp.example.az", "SMTP_PASS": "gizli-parol", "MAIL_FROM": "Göyçə <portal@example.az>"}
		for i := 0; i < len(kv); i += 2 {
			m[kv[i]] = kv[i+1]
		}
		return FromLookup(func(k string) (string, bool) { v, ok := m[k]; return v, ok })
	}
	if c, err := env(); err != nil || c.SMTPPort != "587" || strings.Contains(c.String(), "gizli") {
		t.Errorf("%v %v", c, err)
	}
	for _, bad := range [][2]string{{"MAIL_FROM", ""}, {"MAIL_FROM", "portal"}, {"SMTP_PORT", "abc"}, {"SMTP_PORT", "70000"}} {
		if _, err := env(bad[0], bad[1]); err == nil {
			t.Errorf("%v is accepted", bad)
		}
	}
}
