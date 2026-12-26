package cms

import (
	_ "embed"
	"encoding/json"
	"strings"
	"sync"
)

// The words of the letters to editors, by letter and language. goyce-mail
// makes its letters from a copy of this file (infra/cloudflare/mail-worker/
// src/letters.json; a test compares the two); the api itself writes only the
// plain text for SMTP and for the log of development.
//
//go:embed letters.json
var lettersJSON []byte

type letterWords struct {
	Subject string   `json:"subject"`
	Title   string   `json:"title"`
	Body    []string `json:"body"`
	Button  string   `json:"button"`
	Terms   string   `json:"terms"`
	NotYou  string   `json:"not_you"`
}

var allLetters = sync.OnceValue(func() map[string]map[string]letterWords {
	var m map[string]map[string]letterWords
	if err := json.Unmarshal(lettersJSON, &m); err != nil {
		panic("cms: letters.json: " + err.Error())
	}
	return m
})

// The letters.
const (
	letterReset    = "reset"
	letterPassword = "password"
	letterTOTP     = "totp"
)

// letterLang is the language of the letters: that of the panel, which is in
// Azerbaijani only.
const letterLang = "az"

// renderLetter writes a letter as plain text. link may be "".
func renderLetter(name, lang, site, link string) (subject, text string) {
	brand, w := exportWords()["brand"], allLetters()[name][lang]
	parts := append([]string{}, w.Body...)
	for _, p := range []string{link, w.Terms, w.NotYou, brand + "\n" + site} {
		if p != "" {
			parts = append(parts, p)
		}
	}
	return brand + ": " + w.Subject, strings.Join(parts, "\n\n") + "\n"
}
