package auth

import (
	"strings"
	"testing"
	"time"
)

func TestPasswordRoundTrip(t *testing.T) {
	pw, _ := NewToken() // generated: tests never carry a fixed password
	h, err := HashPassword(pw)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(h, "$argon2id$v=19$m=65536,t=3,p=2$") {
		t.Fatalf("unexpected hash format %q", h)
	}
	if strings.Contains(h, pw) {
		t.Fatal("hash contains the password")
	}
	if !VerifyPassword(h, pw) {
		t.Fatal("right password refused")
	}
	foreign := strings.Join([]string{"", "bcrypt", "x"}, "$") // a hash of another scheme
	if VerifyPassword(h, pw+"x") || VerifyPassword("", pw) || VerifyPassword(foreign, pw) {
		t.Fatal("wrong password accepted")
	}
	h2, _ := HashPassword(pw)
	if h == h2 {
		t.Fatal("salt is not random")
	}
}

func TestPasswordPolicy(t *testing.T) {
	if _, err := HashPassword("short"); err == nil {
		t.Fatal("short password accepted")
	}
	if _, err := HashPassword(strings.Repeat("a", MaxPasswordLen+1)); err == nil {
		t.Fatal("long password accepted")
	}
}

// RFC 6238 appendix B, SHA-1, 8 digits truncated to our 6.
func TestTOTPVectors(t *testing.T) {
	secret := []byte("12345678901234567890")
	for _, c := range []struct {
		unix int64
		code string
	}{{59, "287082"}, {1111111109, "081804"}, {1111111111, "050471"}, {1234567890, "005924"}, {2000000000, "279037"}} {
		if got := TOTPCode(secret, time.Unix(c.unix, 0)); got != c.code {
			t.Errorf("t=%d: got %s, want %s", c.unix, got, c.code)
		}
	}
}

func TestVerifyTOTPWindowAndReplay(t *testing.T) {
	secret, _ := NewTOTPSecret()
	now := time.Unix(1_800_000_000, 0)
	code := TOTPCode(secret, now)
	step, ok := VerifyTOTP(secret, code, now, 0)
	if !ok || step != TOTPStep(now) {
		t.Fatal("current code refused")
	}
	if _, ok := VerifyTOTP(secret, code, now, step); ok {
		t.Fatal("replayed code accepted")
	}
	if _, ok := VerifyTOTP(secret, TOTPCode(secret, now.Add(-30*time.Second)), now, 0); !ok {
		t.Fatal("previous step refused")
	}
	if _, ok := VerifyTOTP(secret, TOTPCode(secret, now.Add(-90*time.Second)), now, 0); ok {
		t.Fatal("old code accepted")
	}
	if _, ok := VerifyTOTP(secret, "", now, 0); ok {
		t.Fatal("empty code accepted")
	}
}

func TestOTPAuthURI(t *testing.T) {
	secret, _ := NewTOTPSecret()
	u := OTPAuthURI("Göyçə Aşıq Məktəbi", "a@b.az", secret)
	if !strings.HasPrefix(u, "otpauth://totp/") || !strings.Contains(u, "secret="+SecretString(secret)) || !strings.Contains(u, "period=30") {
		t.Fatal(u)
	}
}

func TestSealAndIPKey(t *testing.T) {
	k, err := ParseKeys(strings.Repeat("ab", 32))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ParseKeys("short"); err == nil {
		t.Fatal("short key accepted")
	}
	s, err := k.Seal([]byte("secret"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(s), "secret") {
		t.Fatal("not encrypted")
	}
	p, err := k.Open(s)
	if err != nil || string(p) != "secret" {
		t.Fatal("round trip failed")
	}
	s[len(s)-1] ^= 1
	if _, err := k.Open(s); err == nil {
		t.Fatal("tampered value opened")
	}
	if k.IPKey("192.0.2.4") == k.IPKey("192.0.2.5") || strings.Contains(k.IPKey("192.0.2.4"), "192.0.2.4") {
		t.Fatal("bad ip key")
	}
}

func TestTokens(t *testing.T) {
	a, _ := NewToken()
	b, _ := NewToken()
	if a == b || len(a) < 40 {
		t.Fatal("weak token")
	}
	if string(TokenHash(a)) == a {
		t.Fatal("hash equals token")
	}
}
