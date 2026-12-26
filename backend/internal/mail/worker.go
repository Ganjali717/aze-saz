package mail

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"
)

// Worker sends through goyce-mail (infra/cloudflare/mail-worker), which has
// the right to send at Cloudflare; the api has only the key to sign with.
type Worker struct {
	URL    string // https://mailer…, without a path
	Key    []byte
	Client *http.Client
	Now    func() time.Time
}

// carried are the letters the Worker takes.
var carried = map[string]bool{"reset": true, "password": true, "totp": true}

// WorkerKey reads MAIL_HMAC_SECRET: 32 or more random bytes in base64url.
func WorkerKey(secret string) ([]byte, error) {
	key, err := base64.RawURLEncoding.DecodeString(secret)
	if err != nil || len(key) < 32 {
		return nil, errors.New("mail: MAIL_HMAC_SECRET must be 32 or more random bytes in base64url")
	}
	return key, nil
}

// signature is format v1 (infra/cloudflare/mail-worker/src/signing.ts).
func signature(key []byte, at, nonce string, body []byte) string {
	m := hmac.New(sha256.New, key)
	_, _ = m.Write([]byte("goyce-mail-v1\n" + at + "\n" + nonce + "\n"))
	_, _ = m.Write(body)
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

// OnlyVerified: Cloudflare's free plan sends to confirmed addresses only.
func (w Worker) OnlyVerified() bool { return true }

// Send implements cms.Mailer. The errors never hold the address or the text.
func (w Worker) Send(ctx context.Context, l Letter) error {
	if !carried[l.Name] {
		return ErrNotCarried
	}
	// No text and no address of a page: the Worker has the letters, and its own
	// site to link to.
	fields := map[string]string{"template": l.Name, "lang": l.Lang, "to": l.To}
	if l.Token != "" {
		fields["token"] = l.Token
	}
	body, err := json.Marshal(fields)
	if err != nil {
		return err
	}
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		return err
	}
	now := time.Now
	if w.Now != nil {
		now = w.Now
	}
	at, nonce := strconv.FormatInt(now().Unix(), 10), base64.RawURLEncoding.EncodeToString(raw)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.URL+"/v1/send", bytes.NewReader(body))
	if err != nil {
		return errors.New("mail: bad address of the Worker")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Goyce-Time", at)
	req.Header.Set("X-Goyce-Nonce", nonce)
	req.Header.Set("X-Goyce-Signature", signature(w.Key, at, nonce, body))
	client := http.Client{Timeout: 20 * time.Second}
	if w.Client != nil {
		client = *w.Client
	}
	// A letter is not carried on to wherever an answer points.
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("mail: the Worker does not answer: %w", err)
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode == http.StatusAccepted {
		return nil
	}
	var said struct{ Code string }
	_ = json.NewDecoder(io.LimitReader(res.Body, 4096)).Decode(&said)
	switch said.Code {
	case "recipient_not_verified":
		return ErrUnverified
	case "forbidden":
		return errors.New("mail: the Worker refused the signature: compare MAIL_HMAC_SECRET on both sides and the clock of the server")
	case "limit", "failed", "bad_letter", "unavailable", "error", "too_large":
		return fmt.Errorf("mail: the Worker answered %d, %s", res.StatusCode, said.Code)
	}
	return fmt.Errorf("mail: the Worker answered %d", res.StatusCode)
}
