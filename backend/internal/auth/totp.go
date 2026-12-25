package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1" // #nosec G505 -- RFC 6238 TOTP is defined over HMAC-SHA1; authenticator apps expect it
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/url"
	"strings"
	"time"
)

// TOTP parameters (RFC 6238 defaults, supported by every authenticator app).
const (
	totpDigits = 6
	totpPeriod = 30 // seconds
	totpSkew   = 1  // steps accepted on each side of now
	secretLen  = 20 // bytes, 160 bits (RFC 4226 recommendation)
)

var b32 = base32.StdEncoding.WithPadding(base32.NoPadding)

// NewTOTPSecret returns a random secret.
func NewTOTPSecret() ([]byte, error) {
	s := make([]byte, secretLen)
	_, err := rand.Read(s)
	return s, err
}

// SecretString is the base32 form users type into an authenticator app.
func SecretString(secret []byte) string { return b32.EncodeToString(secret) }

// ParseSecret decodes a base32 setup key (case and padding ignored).
func ParseSecret(s string) ([]byte, error) {
	return b32.DecodeString(strings.TrimRight(strings.ToUpper(strings.TrimSpace(s)), "="))
}

// OTPAuthURI is the otpauth:// link authenticator apps import.
func OTPAuthURI(issuer, account string, secret []byte) string {
	v := url.Values{}
	v.Set("secret", SecretString(secret))
	v.Set("issuer", issuer)
	v.Set("algorithm", "SHA1")
	v.Set("digits", fmt.Sprint(totpDigits))
	v.Set("period", fmt.Sprint(totpPeriod))
	label := url.PathEscape(issuer) + ":" + url.PathEscape(account)
	return "otpauth://totp/" + label + "?" + v.Encode()
}

// hotp computes the RFC 4226 code for counter.
func hotp(secret []byte, counter uint64) string {
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], counter)
	mac := hmac.New(sha1.New, secret)
	mac.Write(msg[:])
	sum := mac.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	v := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	return fmt.Sprintf("%0*d", totpDigits, v%1_000_000)
}

// TOTPStep is the time step of t.
func TOTPStep(t time.Time) int64 { return t.Unix() / totpPeriod }

// TOTPCode returns the code for the step of t (used by tests and the CLI check).
func TOTPCode(secret []byte, t time.Time) string {
	return hotp(secret, uint64(TOTPStep(t))) // #nosec G115 -- time after 1970
}

// VerifyTOTP checks code against now ± one step and returns the matching
// step. A step at or before lastStep is refused, so a code works only once.
func VerifyTOTP(secret []byte, code string, now time.Time, lastStep int64) (int64, bool) {
	code = strings.TrimSpace(code)
	if len(code) != totpDigits {
		return 0, false
	}
	cur := TOTPStep(now)
	matched, found := int64(0), false
	for d := int64(-totpSkew); d <= totpSkew; d++ {
		step := cur + d
		if step <= lastStep || step < 0 {
			continue
		}
		// Compare every candidate in constant time; do not stop early.
		if hmac.Equal([]byte(hotp(secret, uint64(step))), []byte(code)) { // #nosec G115 -- step ≥ 0
			matched, found = step, true
		}
	}
	return matched, found
}

// Recovery codes: for a lost phone, each good once. 50 random bits, letters
// and digits that cannot be mixed up on paper.
const (
	recoveryAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	RecoveryLen      = 10
)

// NewRecoveryCode returns a code as it is shown: XXXXX-XXXXX.
func NewRecoveryCode() (string, error) {
	b := make([]byte, RecoveryLen)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	for i := range b {
		b[i] = recoveryAlphabet[int(b[i])%len(recoveryAlphabet)]
	}
	return string(b[:RecoveryLen/2]) + "-" + string(b[RecoveryLen/2:]), nil
}

// NormalRecovery drops what people add or leave out when they type a code.
func NormalRecovery(s string) string {
	return strings.Map(func(r rune) rune {
		if strings.ContainsRune(recoveryAlphabet, r) {
			return r
		}
		return -1
	}, strings.ToUpper(s))
}
