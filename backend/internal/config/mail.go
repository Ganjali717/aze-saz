package config

import (
	"errors"
	"net/url"
	"strings"
)

// Mail drivers.
const (
	MailSMTP   = "smtp"
	MailWorker = "cloudflare-worker"
)

func (c *Config) setMailDriver(lookup func(string) (string, bool)) error {
	c.MailDriver = strings.TrimSpace(valueOr(lookup, "MAIL_DRIVER", ""))
	c.MailWorkerURL = strings.TrimRight(strings.TrimSpace(valueOr(lookup, "MAIL_WORKER_URL", "")), "/")
	c.MailHMAC = valueOr(lookup, "MAIL_HMAC_SECRET", "")
	switch c.MailDriver {
	case "":
		if c.SMTPHost != "" {
			c.MailDriver = MailSMTP
		}
	case MailSMTP:
		if c.SMTPHost == "" {
			return errors.New("config: MAIL_DRIVER=smtp needs SMTP_HOST")
		}
	case MailWorker:
		u, err := url.Parse(c.MailWorkerURL)
		if err != nil || u.Host == "" || u.Path != "" || u.RawQuery != "" || u.User != nil || (u.Scheme != "https" && (u.Scheme != "http" || c.Env != EnvDevelopment)) {
			return errors.New("config: MAIL_DRIVER=cloudflare-worker needs MAIL_WORKER_URL, an https address without a path")
		}
		if c.MailHMAC == "" {
			return errors.New("config: MAIL_DRIVER=cloudflare-worker needs MAIL_HMAC_SECRET")
		}
	default:
		return errors.New("config: MAIL_DRIVER must be smtp or cloudflare-worker")
	}
	return nil
}
