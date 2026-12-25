package config

import (
	"strings"
	"testing"
)

func TestMailDriver(t *testing.T) {
	env := func(kv ...string) (Config, error) {
		m := map[string]string{}
		for i := 0; i < len(kv); i += 2 {
			m[kv[i]] = kv[i+1]
		}
		return FromLookup(func(k string) (string, bool) { v, ok := m[k]; return v, ok })
	}
	smtp := []string{"SMTP_HOST", "smtp.example.az", "MAIL_FROM", "portal@example.az"}
	worker := []string{"MAIL_DRIVER", MailWorker, "MAIL_WORKER_URL", "https://mailer.example.az/", "MAIL_HMAC_SECRET", "gizli-acar"}
	if c, err := env(); err != nil || c.MailDriver != "" {
		t.Errorf("nothing set: %q %v", c.MailDriver, err)
	}
	if c, err := env(smtp...); err != nil || c.MailDriver != MailSMTP {
		t.Errorf("SMTP_HOST alone: %q %v", c.MailDriver, err)
	}
	// Both are set up: the driver decides.
	if c, err := env(append(smtp, worker...)...); err != nil || c.MailDriver != MailWorker || c.MailWorkerURL != "https://mailer.example.az" || strings.Contains(c.String(), "gizli") {
		t.Errorf("%v %v", c, err)
	}
	for _, bad := range [][]string{
		{"MAIL_DRIVER", "sendmail"}, {"MAIL_DRIVER", MailSMTP}, {"MAIL_DRIVER", MailWorker},
		append(append([]string{}, worker...), "MAIL_WORKER_URL", ""),
		append(append([]string{}, worker...), "MAIL_WORKER_URL", "https://mailer.example.az/v1/send"),
		append(append([]string{}, worker...), "MAIL_HMAC_SECRET", ""),
		append(append([]string{}, worker...), "MAIL_WORKER_URL", "http://mailer.example.az", "APP_ENV", "staging"),
	} {
		if _, err := env(bad...); err == nil {
			t.Errorf("%v is accepted", bad)
		} else if strings.Contains(err.Error(), "gizli") {
			t.Error("the error shows the secret")
		}
	}
}
