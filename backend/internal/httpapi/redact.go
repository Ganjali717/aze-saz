package httpapi

import (
	"context"
	"fmt"
	"log/slog"
	"regexp"
)

// Signed media URLs are credentials while they are valid, so they never reach
// the logs (DECISIONS, M1 acceptance §5):
//   - goyce-media-v1 paths /v1/<depth>/<exp>/<rights>/<sig>/<key>
//     (docs/infra/media-url-signing.md): the 43-character signature segment;
//   - R2/S3 presigned URLs: the value of every X-Amz-* query parameter.
//
// Database passwords never reach the logs either (DECISIONS, M1.5 plan):
//   - URL DSNs (scheme postgres or postgresql): the password between the
//     user name and the host;
//   - keyword DSNs host=… password=…: the password value.
var (
	mediaSignature = regexp.MustCompile(`(/v1/\d{1,2}/\d{10}/[A-Za-z_]+/)[A-Za-z0-9_-]{43}(/|$)`)
	amzParam       = regexp.MustCompile(`(?i)(X-Amz-[A-Za-z-]+=)[^&\s"']*`)
	dsnURLPassword = regexp.MustCompile(`(?i)(postgres(?:ql)?://[^:/@\s"']*:)[^@\s"']*@`)
	dsnKVPassword  = regexp.MustCompile(`(?i)(\bpassword\s*=\s*)('[^']*'|[^\s"']+)`)
)

const redacted = "[REDACTED]"

// Redact masks media signatures, presigned parameters and database
// passwords in s.
func Redact(s string) string {
	s = mediaSignature.ReplaceAllString(s, "${1}"+redacted+"${2}")
	s = amzParam.ReplaceAllString(s, "${1}"+redacted)
	s = dsnURLPassword.ReplaceAllString(s, "${1}"+redacted+"@")
	return dsnKVPassword.ReplaceAllString(s, "${1}"+redacted)
}

// redactingHandler applies Redact to the message and every string-like
// attribute, including errors, Stringers and nested groups.
type redactingHandler struct{ slog.Handler }

// WithRedaction wraps h so no record it handles can carry a signed media URL
// or a database password.
func WithRedaction(h slog.Handler) slog.Handler { return redactingHandler{h} }

func (h redactingHandler) Handle(ctx context.Context, r slog.Record) error {
	out := slog.NewRecord(r.Time, r.Level, Redact(r.Message), r.PC)
	r.Attrs(func(a slog.Attr) bool {
		out.AddAttrs(redactAttr(a))
		return true
	})
	return h.Handler.Handle(ctx, out)
}

func (h redactingHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	clean := make([]slog.Attr, len(attrs))
	for i, a := range attrs {
		clean[i] = redactAttr(a)
	}
	return redactingHandler{h.Handler.WithAttrs(clean)}
}

func (h redactingHandler) WithGroup(name string) slog.Handler {
	return redactingHandler{h.Handler.WithGroup(name)}
}

func redactAttr(a slog.Attr) slog.Attr {
	v := a.Value.Resolve()
	switch v.Kind() {
	case slog.KindString:
		return slog.String(a.Key, Redact(v.String()))
	case slog.KindGroup:
		group := v.Group()
		clean := make([]any, len(group))
		for i, g := range group {
			clean[i] = redactAttr(g)
		}
		return slog.Group(a.Key, clean...)
	case slog.KindAny:
		switch x := v.Any().(type) {
		case error:
			return slog.String(a.Key, Redact(x.Error()))
		case fmt.Stringer:
			return slog.String(a.Key, Redact(x.String()))
		}
	}
	return slog.Attr{Key: a.Key, Value: v}
}
