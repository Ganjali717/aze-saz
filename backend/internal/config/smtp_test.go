package config

import (
	"strings"
	"testing"
)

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
