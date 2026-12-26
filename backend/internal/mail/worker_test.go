package mail

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

type vectors struct {
	Material string `json:"hmac_test_material_b64url"`
	Cases    []struct {
		Name, Nonce, Body, Signature string
		Time                         json.Number
	}
}

func testVectors(t *testing.T) (vectors, []byte) {
	t.Helper()
	raw, err := os.ReadFile("../../../infra/cloudflare/mail-worker/test/vectors/mail-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var v vectors
	if err := json.Unmarshal(raw, &v); err != nil || len(v.Cases) < 2 {
		t.Fatalf("%d vectors, %v", len(v.Cases), err)
	}
	key, err := WorkerKey(v.Material)
	if err != nil {
		t.Fatal(err)
	}
	return v, key
}

// Go signs what the Worker accepts: both are tested against one file.
func TestSignatureVectors(t *testing.T) {
	v, key := testVectors(t)
	for _, c := range v.Cases {
		if got := signature(key, c.Time.String(), c.Nonce, []byte(c.Body)); got != c.Signature {
			t.Errorf("%s: %s, want %s", c.Name, got, c.Signature)
		}
		if !carried[c.Name] {
			t.Errorf("%s: the Worker takes it, but it is not sent", c.Name)
		}
	}
	if len(v.Cases) != len(carried) {
		t.Errorf("%d vectors for %d letters", len(v.Cases), len(carried))
	}
}

func TestWorkerKey(t *testing.T) {
	for _, bad := range []string{"", "c2hvcnQ", "not base64url!", strings.Repeat("a", 40)} {
		if _, err := WorkerKey(bad); err == nil {
			t.Errorf("%q is accepted", bad)
		} else if bad != "" && strings.Contains(err.Error(), bad) {
			t.Error("the error shows the secret")
		}
	}
}

func TestSendThroughWorker(t *testing.T) {
	_, key := testVectors(t)
	ctx, now := context.Background(), time.Unix(1767225600, 0)
	status, answer := http.StatusAccepted, `{"code":"sent"}`
	nonces, asked := map[string]bool{}, 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked++
		body, _ := io.ReadAll(r.Body)
		at, nonce := r.Header.Get("X-Goyce-Time"), r.Header.Get("X-Goyce-Nonce")
		if r.Method != http.MethodPost || r.URL.Path != "/v1/send" || at != "1767225600" || nonces[nonce] || len(nonce) != 22 || r.Header.Get("X-Goyce-Signature") != signature(key, at, nonce, body) {
			t.Errorf("%s %s %v", r.Method, r.URL, r.Header)
		}
		nonces[nonce] = true
		var got map[string]string
		if err := json.Unmarshal(body, &got); err != nil || len(got) != 4 || got["template"] != "reset" || got["to"] != "leyla@example.az" || got["subject"] != "Yeni parol Bcc: x@example.az" || got["text"] != "Salam!\n" {
			t.Errorf("%s", body)
		}
		w.Header().Set("Location", "https://elsewhere.example/")
		w.WriteHeader(status)
		_, _ = io.WriteString(w, answer)
	}))
	defer srv.Close()
	w := Worker{URL: srv.URL, Key: key, Now: func() time.Time { return now }}
	l := Letter{Name: "reset", To: "leyla@example.az", Subject: "Yeni parol\r\nBcc: x@example.az", Text: "Salam!\n"}
	for range 2 { // each request has a nonce of its own
		if err := w.Send(ctx, l); err != nil {
			t.Fatal(err)
		}
	}
	for _, c := range []struct {
		status int
		answer string
		want   string
	}{
		{422, `{"code":"recipient_not_verified"}`, ErrUnverified.Error()},
		{403, `{"code":"forbidden"}`, "refused the signature"},
		{429, `{"code":"limit"}`, "429, limit"},
		{502, `{"code":"leyla@example.az"}`, "answered 502"},
		{200, `<html>`, "answered 200"},
		{302, ``, "answered 302"},
	} {
		status, answer = c.status, c.answer
		err := w.Send(ctx, l)
		if err == nil || !strings.Contains(err.Error(), c.want) || strings.Contains(err.Error(), "leyla") {
			t.Errorf("%d %s: %v", c.status, c.answer, err)
		}
		if errors.Is(err, ErrUnverified) != (c.status == 422) {
			t.Errorf("%d: is it the address? %v", c.status, err)
		}
	}
	before := asked
	if err := w.Send(ctx, Letter{Name: "newsletter", To: l.To, Subject: "x", Text: "y"}); !errors.Is(err, ErrNotCarried) || asked != before {
		t.Errorf("a letter the Worker does not take: %v", err)
	}
	srv.Close()
	if err := w.Send(ctx, l); err == nil || strings.Contains(err.Error(), "leyla") {
		t.Errorf("without the Worker: %v", err)
	}
}
