// Package migrations embeds the goose SQL migrations into the binary, so
// `api migrate up` needs no files on the server (ADR-0002).
package migrations

import "embed"

// FS holds the *.sql migrations.
//
//go:embed *.sql
var FS embed.FS
