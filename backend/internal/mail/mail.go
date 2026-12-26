// Package mail sends letters, always encrypted: over SMTP as plain text, or
// through our Worker at Cloudflare, which makes them itself.
package mail

import (
	"bytes"
	"cmp"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"mime"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
	"time"
)

// Letter is one letter to one person.
type Letter struct {
	Name, Lang string // which of our letters it is («reset», «password», «totp»), az, en or ru
	To         string
	Token      string // of the link in «reset»
	// The letter in plain text, for whoever does not make it from the above.
	Subject, Text string
}

// ErrUnverified: the address is not confirmed at the service, which on this
// plan sends to confirmed addresses only.
var ErrUnverified = errors.New("mail: the address is not verified at Cloudflare")

// ErrNotCarried: the service does not take this kind of letter.
var ErrNotCarried = errors.New("mail: this letter is not sent through the Worker")

// SMTP is a mail server: port 465 speaks TLS from the start, any other must
// offer STARTTLS. Nothing is ever sent in the open.
type SMTP struct {
	Host, Port, User, Pass string
	From                   string // «Name <address>» or an address
	TLS                    *tls.Config
	Now                    func() time.Time
}

// ErrPlain: the server does not offer encryption.
var ErrPlain = errors.New("mail: the server offers no STARTTLS")

// Send implements cms.Mailer.
func (s SMTP) Send(ctx context.Context, l Letter) error {
	from, err := mail.ParseAddress(s.From)
	if err != nil {
		return fmt.Errorf("mail: MAIL_FROM: %w", err)
	}
	rcpt, err := mail.ParseAddress(l.To)
	if err != nil {
		return errors.New("mail: bad address of the recipient")
	}
	msg, err := message(from, rcpt, l.Subject, l.Text, cmp.Or(l.Lang, "az"), s.now())
	if err != nil {
		return err
	}
	cfg := &tls.Config{MinVersion: tls.VersionTLS12}
	if s.TLS != nil {
		cfg = s.TLS.Clone()
	}
	cfg.ServerName = s.Host
	d := net.Dialer{Timeout: 10 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(s.Host, s.Port))
	if err != nil {
		return fmt.Errorf("mail: %w", err)
	}
	defer func() { _ = conn.Close() }()
	until := s.now().Add(30 * time.Second)
	if t, ok := ctx.Deadline(); ok && t.Before(until) {
		until = t
	}
	if err := conn.SetDeadline(until); err != nil {
		return err
	}
	if s.Port == "465" {
		conn = tls.Client(conn, cfg)
	}
	c, err := smtp.NewClient(conn, s.Host)
	if err != nil {
		return fmt.Errorf("mail: %w", err)
	}
	defer func() { _ = c.Close() }()
	if s.Port != "465" {
		if ok, _ := c.Extension("STARTTLS"); !ok {
			return ErrPlain
		}
		if err := c.StartTLS(cfg); err != nil {
			return fmt.Errorf("mail: STARTTLS: %w", err)
		}
	}
	if s.User != "" {
		if err := c.Auth(smtp.PlainAuth("", s.User, s.Pass, s.Host)); err != nil {
			return errors.New("mail: the server refused the user name or password")
		}
	}
	if err := c.Mail(from.Address); err != nil {
		return fmt.Errorf("mail: from: %w", err)
	}
	if err := c.Rcpt(rcpt.Address); err != nil {
		return errors.New("mail: the server refused the recipient")
	}
	w, err := c.Data()
	if err != nil {
		return fmt.Errorf("mail: %w", err)
	}
	if _, err := w.Write(msg); err != nil {
		return fmt.Errorf("mail: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("mail: %w", err)
	}
	return c.Quit()
}

func (s SMTP) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func message(from, to *mail.Address, subject, text, lang string, at time.Time) ([]byte, error) {
	id := make([]byte, 16)
	if _, err := rand.Read(id); err != nil {
		return nil, err
	}
	_, domain, _ := strings.Cut(from.Address, "@")
	var b bytes.Buffer
	for _, h := range [][2]string{
		{"From", from.String()}, {"To", to.String()},
		// One line, encoded: a subject cannot add a header.
		{"Subject", mime.BEncoding.Encode("utf-8", strings.Join(strings.Fields(subject), " "))},
		{"Date", at.Format(time.RFC1123Z)}, {"Message-ID", "<" + hex.EncodeToString(id) + "@" + domain + ">"},
		{"Auto-Submitted", "auto-generated"},
		{"MIME-Version", "1.0"}, {"Content-Type", "text/plain; charset=utf-8"}, {"Content-Language", lang}, {"Content-Transfer-Encoding", "base64"},
	} {
		b.WriteString(h[0] + ": " + h[1] + "\r\n")
	}
	b.WriteString("\r\n")
	body := base64.StdEncoding.EncodeToString([]byte(text))
	for len(body) > 76 {
		b.WriteString(body[:76] + "\r\n")
		body = body[76:]
	}
	b.WriteString(body + "\r\n")
	return b.Bytes(), nil
}

// Log writes letters to the log instead of sending them: APP_ENV=development
// only, since a letter may hold a link that works.
type Log struct{ Logger *slog.Logger }

// Send implements cms.Mailer.
func (l Log) Send(ctx context.Context, x Letter) error {
	l.Logger.InfoContext(ctx, "letter (development: not sent)", "letter", x.Name, "to", x.To, "subject", x.Subject, "text", x.Text)
	return nil
}
