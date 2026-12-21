// Package config loads runtime settings from environment variables.
package config

import (
	"fmt"
	"net/url"
	"os"
	"strings"
)

// Env is the deployment environment the process runs in.
type Env string

const (
	EnvDevelopment Env = "development"
	EnvProduction  Env = "production"
	EnvTest        Env = "test"
)

// DefaultBaseURL is the public origin of the portal. It is the only place the
// domain lives in the backend; deployments override it with BASE_URL.
const DefaultBaseURL = "https://goycheashig.az"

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
	case EnvDevelopment, EnvProduction, EnvTest:
	default:
		return Config{}, fmt.Errorf("config: APP_ENV must be development, production or test, got %q", cfg.Env)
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
