// Package config loads runtime settings from environment variables.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
)

// Env is the deployment environment the process runs in.
type Env string

const (
	EnvDevelopment Env = "development"
	EnvStaging     Env = "staging"
	EnvProduction  Env = "production"
	EnvTest        Env = "test"
)

// DefaultBaseURL is the public origin of the portal. It is the only place the
// domain lives in the backend; deployments override it with BASE_URL.
const DefaultBaseURL = "https://goycheashig.az"

// TrustedProxy says which proxy header carries the client IP.
type TrustedProxy string

const (
	ProxyNone       TrustedProxy = "none"       // client IP is the TCP peer
	ProxyCloudflare TrustedProxy = "cloudflare" // CF-Connecting-IP, set by Cloudflare Tunnel
)

// LogFormat selects the slog handler.
type LogFormat string

const (
	LogText LogFormat = "text"
	LogJSON LogFormat = "json"
)

// Config holds every runtime setting of the API process.
type Config struct {
	Addr      string    // API_ADDR, listen address
	Env       Env       // APP_ENV
	BaseURL   string    // BASE_URL, public origin for SEO tags and sitemap.xml, no trailing slash
	LogFormat LogFormat // LOG_FORMAT; defaults to json in production, text elsewhere
	// MediaDir is the writable data directory for local files (FileStore,
	// temporary transcoding files); /ready checks that it is writable.
	MediaDir string // MEDIA_DIR
	// TrustedProxy selects where the client IP for rate limits comes from.
	TrustedProxy TrustedProxy // TRUSTED_PROXY
	// DatabaseURL is the PostgreSQL DSN of the application role goyce_app
	// (DML only). Empty in development/staging means "serve the sample data
	// from memory"; production requires it. Never logged.
	DatabaseURL string // DATABASE_URL
	// MigrateDatabaseURL is the DSN of goyce_migrator, the schema owner; only
	// `api migrate` uses it (ADR-0002). Never logged.
	MigrateDatabaseURL string // MIGRATE_DATABASE_URL
}

// String keeps DSNs out of any accidental %v/%+v of the config.
func (c Config) String() string {
	set := func(s string) string {
		if s == "" {
			return "unset"
		}
		return "set"
	}
	return fmt.Sprintf("{Addr:%s Env:%s BaseURL:%s LogFormat:%s MediaDir:%s TrustedProxy:%s DatabaseURL:%s MigrateDatabaseURL:%s}",
		c.Addr, c.Env, c.BaseURL, c.LogFormat, c.MediaDir, c.TrustedProxy, set(c.DatabaseURL), set(c.MigrateDatabaseURL))
}

// Load reads the configuration from the process environment.
func Load() (Config, error) {
	return FromLookup(os.LookupEnv)
}

// FromLookup builds a Config from an arbitrary lookup function, which keeps
// the parsing testable without touching the real environment.
func FromLookup(lookup func(string) (string, bool)) (Config, error) {
	cfg := Config{
		Addr:    valueOr(lookup, "API_ADDR", ":8080"),
		Env:     Env(valueOr(lookup, "APP_ENV", string(EnvDevelopment))),
		BaseURL: strings.TrimRight(valueOr(lookup, "BASE_URL", DefaultBaseURL), "/"),
	}
	switch cfg.Env {
	case EnvDevelopment, EnvStaging, EnvProduction, EnvTest:
	default:
		return Config{}, fmt.Errorf("config: APP_ENV must be development, staging, production or test, got %q", cfg.Env)
	}
	defaultFormat := LogText
	if cfg.Env == EnvProduction {
		defaultFormat = LogJSON
	}
	cfg.LogFormat = LogFormat(valueOr(lookup, "LOG_FORMAT", string(defaultFormat)))
	if cfg.LogFormat != LogText && cfg.LogFormat != LogJSON {
		return Config{}, fmt.Errorf("config: LOG_FORMAT must be json or text, got %q", cfg.LogFormat)
	}
	if err := validateBaseURL(cfg.BaseURL); err != nil {
		return Config{}, err
	}
	cfg.MediaDir = valueOr(lookup, "MEDIA_DIR", "/srv/media")
	cfg.TrustedProxy = TrustedProxy(valueOr(lookup, "TRUSTED_PROXY", string(ProxyNone)))
	if cfg.TrustedProxy != ProxyNone && cfg.TrustedProxy != ProxyCloudflare {
		return Config{}, fmt.Errorf("config: TRUSTED_PROXY must be none or cloudflare, got %q", cfg.TrustedProxy)
	}
	cfg.DatabaseURL = valueOr(lookup, "DATABASE_URL", "")
	cfg.MigrateDatabaseURL = valueOr(lookup, "MIGRATE_DATABASE_URL", "")
	if cfg.Env == EnvProduction && cfg.DatabaseURL == "" {
		return Config{}, errors.New("config: DATABASE_URL is required when APP_ENV=production")
	}
	return cfg, nil
}

func validateBaseURL(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" ||
		u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
		return fmt.Errorf("config: BASE_URL must be an http(s) origin like %s, got %q", DefaultBaseURL, raw)
	}
	return nil
}

func valueOr(lookup func(string) (string, bool), key, fallback string) string {
	if v, ok := lookup(key); ok && v != "" {
		return v
	}
	return fallback
}
