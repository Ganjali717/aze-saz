package auth

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
)

// Keys are derived from AUTH_KEY (32 random bytes, hex or base64, generated
// by scripts/dev-env.*). One key seals TOTP secrets at rest, another keys the
// HMAC that pseudonymises IP addresses for the login throttle and audit.
type Keys struct {
	seal [32]byte
	mac  [32]byte
	code [32]byte
}

// ErrNoKey is returned when AUTH_KEY is missing or too short.
var ErrNoKey = errors.New("AUTH_KEY must be 32 random bytes (64 hex characters)")

// ParseKeys decodes AUTH_KEY.
func ParseKeys(s string) (Keys, error) {
	raw, err := hex.DecodeString(s)
	if err != nil {
		raw, err = base64.StdEncoding.DecodeString(s)
	}
	if err != nil || len(raw) < 32 {
		return Keys{}, ErrNoKey
	}
	var k Keys
	k.seal = derive(raw, "goyce totp seal v1")
	k.mac = derive(raw, "goyce ip mac v1")
	k.code = derive(raw, "goyce recovery code v1")
	return k, nil
}

func derive(master []byte, label string) [32]byte {
	m := hmac.New(sha256.New, master)
	m.Write([]byte(label))
	var out [32]byte
	copy(out[:], m.Sum(nil))
	return out
}

// Seal encrypts plaintext with AES-256-GCM; the nonce is prepended.
func (k Keys) Seal(plaintext []byte) ([]byte, error) {
	gcm, err := k.gcm()
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, plaintext, nil), nil
}

// Open reverses Seal.
func (k Keys) Open(sealed []byte) ([]byte, error) {
	gcm, err := k.gcm()
	if err != nil {
		return nil, err
	}
	if len(sealed) < gcm.NonceSize() {
		return nil, errors.New("auth: sealed value too short")
	}
	out, err := gcm.Open(nil, sealed[:gcm.NonceSize()], sealed[gcm.NonceSize():], nil)
	if err != nil {
		return nil, fmt.Errorf("auth: open sealed value: %w", err)
	}
	return out, nil
}

func (k Keys) gcm() (cipher.AEAD, error) {
	block, err := aes.NewCipher(k.seal[:])
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// IPKey pseudonymises an IP address (the address itself is never stored).
func (k Keys) IPKey(ip string) string {
	m := hmac.New(sha256.New, k.mac[:])
	m.Write([]byte(ip))
	return hex.EncodeToString(m.Sum(nil)[:16])
}

// NewToken returns 32 random bytes, base64url, for session and CSRF tokens.
func NewToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// TokenHash is what the database stores instead of a session token.
func TokenHash(token string) []byte {
	h := sha256.Sum256([]byte(token))
	return h[:]
}

// RecoveryHash is what the database stores of a recovery code: keyed, so a
// copy of the database alone is no use for guessing.
func (k Keys) RecoveryHash(userID, code string) []byte {
	m := hmac.New(sha256.New, k.code[:])
	m.Write([]byte(userID + "\x00" + NormalRecovery(code)))
	return m.Sum(nil)
}
