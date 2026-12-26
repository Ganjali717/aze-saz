package cms

import (
	"cmp"
	"context"
	_ "embed" // the words of the lists
	"encoding/json"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/export"
)

// «İxrac»: a list of the office as a file, with the rows, the order and the
// words its page shows. Each list is read by the same function as the page,
// so a role gets from a file only what it sees.

// Most rows of a file. A page holds about 25 of them, and nobody reads a PDF
// of thousands.
const (
	MaxExport    = 20_000
	MaxExportPDF = 3_000
)

// The words of the lists, written from the office strings of the site
// (frontend: exportWords.test.ts keeps them the same).
//
//go:embed exportwords.json
var exportWordsJSON []byte

var exportWords = sync.OnceValue(func() map[string]string {
	m := map[string]string{}
	if err := json.Unmarshal(exportWordsJSON, &m); err != nil {
		panic(fmt.Sprintf("exportwords.json: %v", err)) // embedded: a fault of the build
	}
	return m
})

func say(key string) string { return exportWords()["cms."+key] }

// label is a value of the API in words; an unknown one stays as it is.
func label(group, v string) string {
	if v == "" {
		return ""
	}
	return cmp.Or(say(group+"."+v), v)
}

// ExportRequest asks for a file of a list.
type ExportRequest struct {
	List   string `json:"list"`
	Format string `json:"format"`
	// Filter is the query of the page without the number of the page.
	Filter string `json:"filter"`
	// Only these rows of the list (kind/id); nil: all under the filter.
	Only []string `json:"only"`
}

// ExportFile is a file ready to be sent.
type ExportFile struct {
	Name, Mime string
	Data       []byte
	Rows       int
}

// The clock of the office: Azerbaijan has had no summer time since 2016.
var baku = time.FixedZone("+04", 4*60*60)

func local(t time.Time) time.Time {
	if t.IsZero() {
		return t
	}
	return t.In(baku)
}

type exportRow struct {
	key   string
	cells []any
}

type exportList struct {
	name    string // in the name of the file
	title   string
	columns []export.Column
	// read gives one page of rows and how many there are in all.
	read func(ctx context.Context, pg Paging) ([]exportRow, int, error)
	// filter is said on the file.
	filter []string
}

func (s *Service) exportList(ctx context.Context, p Principal, name string, q url.Values, people map[string]string) (exportList, error) {
	who := func(email string) string {
		if email == "" {
			return ""
		}
		return cmp.Or(people[strings.ToLower(email)], nameOfEmail(email))
	}
	text := func(key string) export.Column { return export.Column{Title: say(key)} }
	at := func(key string) export.Column { return export.Column{Title: say(key), Type: export.Time} }
	number := func(key string) export.Column { return export.Column{Title: say(key), Type: export.Number} }
	is := func(l *exportList, key, value string) {
		if value != "" {
			l.filter = append(l.filter, say(key)+": "+value)
		}
	}
	quoted := func(v string) string {
		if v == "" {
			return ""
		}
		return "«" + v + "»"
	}

	switch name {
	case "material":
		lp := ListParamsOf(q)
		l := exportList{name: "materiallar", title: say("nav.material"), columns: []export.Column{text("col.material"), text("export.address"), text("filter.kind"), text("filter.workflow"), number("export.percent"), text("filter.assignee"), text("filter.tag"), at("col.changed")},
			read: func(ctx context.Context, pg Paging) ([]exportRow, int, error) {
				lp := lp
				lp.Limit, lp.Offset = pg.Size, pg.Offset()
				page, err := s.List(ctx, p, lp)
				if err != nil {
					return nil, 0, err
				}
				total := page.Counts[lp.Kind]
				if lp.Kind == "" {
					for _, n := range page.Counts {
						total += n
					}
				}
				rows := make([]exportRow, len(page.Items))
				for i, it := range page.Items {
					address, ok := domain.PublicPath(it.Kind, it.Slug)
					if !ok {
						address = it.Slug
					}
					assignee := ""
					if it.Assignee != nil {
						assignee = who(it.Assignee.Email)
					}
					title := cmp.Or(it.Title, it.Slug)
					if it.IsSample {
						title += " (" + sampleWord + ")"
					}
					rows[i] = exportRow{string(it.Kind) + "/" + it.ID, []any{title, address, label("kind", string(it.Kind)), label("wf", string(it.Workflow)), it.Filled, assignee, strings.Join(it.Tags, ", "), local(it.UpdatedAt)}}
				}
				return rows, total, nil
			}}
		is(&l, "filter.kind", label("kind", string(lp.Kind)))
		is(&l, "filter.workflow", label("wf", string(lp.Workflow)))
		switch lp.Assignee {
		case FilterMe:
			is(&l, "filter.assignee", who(p.Email))
		case FilterNone:
			is(&l, "filter.assignee", say("list.nobody"))
		default:
			is(&l, "filter.assignee", people[lp.Assignee])
		}
		is(&l, "filter.source", label("src", lp.Source))
		is(&l, "filter.tag", lp.Tag)
		if lp.NoText {
			is(&l, "filter.text", say("filter.noText"))
		}
		is(&l, "filter.search", quoted(lp.Text))
		if lp.ByTitle {
			l.filter = append(l.filter, say("export.sort"))
		}
		return l, nil

	case "zibil":
		return exportList{name: "zibil", title: say("nav.trash"), columns: []export.Column{text("col.material"), text("filter.kind"), text("trash.who"), at("trash.when"), number("export.days")},
			read: func(ctx context.Context, pg Paging) ([]exportRow, int, error) {
				page, err := s.Trash(ctx, p, pg)
				if err != nil {
					return nil, 0, err
				}
				rows := make([]exportRow, len(page.Items))
				for i, e := range page.Items {
					left := max(0, int((TrashTTL-s.now().Sub(e.DeletedAt)+24*time.Hour-1)/(24*time.Hour)))
					rows[i] = exportRow{string(e.Kind) + "/" + e.ID, []any{e.Title, label("kind", string(e.Kind)), who(e.ActorEmail), local(e.DeletedAt), left}}
				}
				return rows, page.Total, nil
			}}, nil

	case "media":
		lq := LibraryQueryOf(q)
		folders := map[string]string{}
		if first, err := s.ListLibrary(ctx, p, lq, Paging{1, 1}); err != nil {
			return exportList{}, err
		} else {
			for _, f := range first.Folders {
				folders[f.ID] = f.Name
			}
		}
		l := exportList{name: "media", title: say("lib.title"), columns: []export.Column{text("export.name"), text("filter.kind"), number("export.times"), text("lib.file"), text("filter.workflow"), text("export.folder"), at("col.changed")},
			read: func(ctx context.Context, pg Paging) ([]exportRow, int, error) {
				page, err := s.ListLibrary(ctx, p, lq, pg)
				if err != nil {
					return nil, 0, err
				}
				rows := make([]exportRow, len(page.Items))
				for i, x := range page.Items {
					folder := ""
					if x.FolderID != nil {
						folder = folders[*x.FolderID]
					}
					var length any
					if x.DurationSec != nil {
						length = *x.DurationSec
					}
					rows[i] = exportRow{"media/" + x.ID, []any{x.Title, cmp.Or(say("lib.kind."+string(x.Kind)), string(x.Kind)), length, libraryState(x), label("wf", string(x.Workflow)), folder, local(x.UpdatedAt)}}
				}
				return rows, page.Total, nil
			}}
		if lq.Kind != "" {
			is(&l, "filter.kind", say("lib.kind."+string(lq.Kind)))
		}
		is(&l, "export.folder", folders[lq.Folder])
		is(&l, "filter.search", quoted(lq.Text))
		return l, nil

	case "muraciet":
		form, status := q.Get("form"), q.Get("status")
		of := func(f string) string {
			if f == FormMaterial {
				return say("inbox.material")
			}
			return contactWord
		}
		l := exportList{name: "muracietler", title: say("inbox.title"), columns: []export.Column{at("export.sent"), text("inbox.form"), text("export.name"), text("export.email"), text("export.subject"), text("export.message"), number("inbox.files"), text("filter.workflow")},
			read: func(ctx context.Context, pg Paging) ([]exportRow, int, error) {
				page, err := s.Submissions(ctx, p, form, status, pg)
				if err != nil {
					return nil, 0, err
				}
				rows := make([]exportRow, len(page.Items))
				for i, x := range page.Items {
					rows[i] = exportRow{x.ID, []any{local(x.CreatedAt), cmp.Or(x.MaterialType, of(x.Form)), x.Name, x.Email, x.Subject, x.Message, len(x.Files), label("inbox", x.Status)}}
				}
				return rows, page.Total, nil
			}}
		if form != "" {
			is(&l, "inbox.form", of(form))
		}
		is(&l, "filter.workflow", label("inbox", status))
		return l, nil

	case "komanda":
		return exportList{name: "komanda", title: say("users.title"), columns: []export.Column{text("export.name"), text("export.email"), text("users.role"), text("team.status"), at("users.lastLogin")},
			read: func(ctx context.Context, pg Paging) ([]exportRow, int, error) {
				page, err := s.Users(ctx, p, pg)
				if err != nil {
					return nil, 0, err
				}
				rows := make([]exportRow, 0, len(page.Items))
				for _, u := range page.Items {
					state, last := say("users.active"), time.Time{}
					if !u.Active {
						state = say("team.off")
					}
					if u.LastLoginAt != nil {
						last = local(*u.LastLoginAt)
					}
					rows = append(rows, exportRow{u.ID, []any{cmp.Or(u.Name, nameOfEmail(u.Email)), u.Email, label("role", string(u.Role)), state, last}})
				}
				if pg.Page*pg.Size < page.Total {
					return rows, page.Total, nil
				}
				// Open invitations stand after the last editor, as on the page.
				open, err := s.Invites(ctx, p)
				if err != nil {
					return nil, 0, err
				}
				for _, i := range open {
					state := say("team.invited")
					if !i.ExpiresAt.After(s.now()) {
						state = say("team.expired")
					}
					rows = append(rows, exportRow{i.ID, []any{cmp.Or(i.Name, nameOfEmail(i.Email)), i.Email, label("role", string(i.Role)), state, time.Time{}}})
				}
				return rows, page.Total, nil
			}}, nil

	case "tercume":
		kind, state := domain.Kind(q.Get("kind")), q.Get("state")
		of := func(v string) string { return label("tr", cmp.Or(v, "missing")) }
		l := exportList{name: "tercumeler", title: say("nav.tercume"), columns: []export.Column{text("tr.item"), text("filter.kind"), {Title: "EN"}, {Title: "RU"}},
			read: func(ctx context.Context, pg Paging) ([]exportRow, int, error) {
				page, err := s.ListTranslations(ctx, p, kind, state, pg)
				if err != nil {
					return nil, 0, err
				}
				rows := make([]exportRow, len(page.Items))
				for i, x := range page.Items {
					rows[i] = exportRow{string(x.Kind) + "/" + x.ID, []any{cmp.Or(x.Title, x.ID), label("kind", string(x.Kind)), of(x.EN), of(x.RU)}}
				}
				return rows, page.Total, nil
			}}
		is(&l, "tr.kind", label("kind", string(kind)))
		if state != "" {
			is(&l, "tr.state", of(strings.Replace(state, "none", "missing", 1)))
		}
		return l, nil

	case "yonlendirme":
		return exportList{name: "yonlendirmeler", title: say("seo.redirects"), columns: []export.Column{text("seo.from"), text("seo.to"), text("seo.reason"), text("seo.who"), at("export.added")},
			read: func(ctx context.Context, pg Paging) ([]exportRow, int, error) {
				page, err := s.Redirects(ctx, p, pg)
				if err != nil {
					return nil, 0, err
				}
				rows := make([]exportRow, len(page.Items))
				for i, r := range page.Items {
					note := ""
					if r.Note != nil {
						if note = *r.Note; strings.HasPrefix(note, "slug: ") {
							note = say("seo.slugChanged")
						}
					}
					rows[i] = exportRow{fmt.Sprint(r.ID), []any{r.From, r.To, note, who(r.ActorEmail), local(r.CreatedAt)}}
				}
				return rows, page.Total, nil
			}}, nil

	case "audit":
		f := AuditFilter{Actor: q.Get("actor"), Group: q.Get("group")}
		since := time.Time{}
		if v := q.Get("since"); v != "" {
			t, err := time.Parse(time.RFC3339, v)
			if err != nil {
				return exportList{}, ValidationError{"invalid query"}
			}
			since = t
			f.Since = &since
		}
		l := exportList{name: "audit", title: say("nav.audit"), columns: []export.Column{at("export.date"), text("team.person"), text("team.action"), text("col.material"), text("filter.kind")},
			read: func(ctx context.Context, pg Paging) ([]exportRow, int, error) {
				page, err := s.AuditLog(ctx, p, f, pg)
				if err != nil {
					return nil, 0, err
				}
				titles, err := s.auditTitles(ctx, p, page.Items)
				if err != nil {
					return nil, 0, err
				}
				rows := make([]exportRow, len(page.Items))
				for i, e := range page.Items {
					actor := who(e.ActorEmail)
					switch e.ActorEmail {
					case "", "system":
						actor = say("audit.system")
					case "cli":
						actor = "CLI"
					}
					kind := domain.Kind(e.EntityKind)
					title, kindWord := titles[domain.Ref{Kind: kind, ID: e.EntityID}], ""
					if slices.Contains(EditableKinds, kind) {
						kindWord = label("kind", e.EntityKind)
						if title == "" && e.EntityID != "" {
							title = say("audit.gone")
						}
					}
					rows[i] = exportRow{fmt.Sprint(e.ID), []any{local(e.At), actor, actionLabel(e.Action), title, kindWord}}
				}
				return rows, page.Total, nil
			}}
		is(&l, "team.person", who(f.Actor))
		if f.Group != "" {
			is(&l, "team.action", say("audit.g."+f.Group))
		}
		if !since.IsZero() {
			is(&l, "audit.date", "≥ "+local(since).Format("02.01.2006"))
		}
		return l, nil
	}
	return exportList{}, ValidationError{"unknown list"}
}

const (
	sampleWord  = "nümunə"
	contactWord = "Əlaqə"
)

// Export makes a file of a list and writes it down in the journal.
func (s *Service) Export(ctx context.Context, p Principal, in ExportRequest) (ExportFile, error) {
	mime, ext := export.ContentType(in.Format)
	if mime == "" {
		return ExportFile{}, ValidationError{"unknown format"}
	}
	q, err := url.ParseQuery(in.Filter)
	if err != nil || len(in.Filter) > 2000 {
		return ExportFile{}, ValidationError{"invalid filter"}
	}
	if len(in.Only) > MaxAll {
		return ExportFile{}, ValidationError{tooMany}
	}
	people, err := s.names(ctx, p)
	if err != nil {
		return ExportFile{}, err
	}
	l, err := s.exportList(ctx, p, in.List, q, people)
	if err != nil {
		return ExportFile{}, err
	}
	only := map[string]bool{}
	for _, k := range in.Only {
		only[k] = true
	}
	most := MaxExport
	if in.Format == export.PDF {
		most = MaxExportPDF
	}
	now := s.now()
	t := export.Table{Brand: exportWords()["brand"], Title: l.title, Filter: strings.Join(l.filter, " · "), By: cmp.Or(people[strings.ToLower(p.Email)], nameOfEmail(p.Email)), At: now.In(baku), Columns: l.columns}
	// A row that moves to another page while the pages are read stays one row.
	seen := map[string]bool{}
	for pg := (Paging{1, MaxPageSize}); ; pg.Page++ {
		rows, total, err := l.read(ctx, pg)
		if err != nil {
			return ExportFile{}, err
		}
		if in.Only == nil && total > most {
			if most == MaxExportPDF {
				return ExportFile{}, ValidationError{"too many rows for a pdf"}
			}
			return ExportFile{}, ValidationError{"too many rows"}
		}
		for _, r := range rows {
			if seen[r.key] || (in.Only != nil && !only[r.key]) {
				continue
			}
			seen[r.key] = true
			t.Rows = append(t.Rows, r.cells)
		}
		if pg.Page*pg.Size >= total || (in.Only != nil && len(t.Rows) == len(only)) {
			break
		}
	}
	data, err := export.Write(in.Format, t)
	if err != nil {
		return ExportFile{}, err
	}
	diff := map[string]any{"list": l.name, "format": in.Format, "rows": len(t.Rows)}
	if t.Filter != "" {
		diff["filter"] = t.Filter
	}
	// No file without a line in the journal.
	if err := s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "list_exported", Diff: diff}); err != nil {
		return ExportFile{}, err
	}
	return ExportFile{Name: "goyce-" + l.name + "-" + now.In(baku).Format("2006-01-02") + "." + ext, Mime: mime, Data: data, Rows: len(t.Rows)}, nil
}

// names of the editors by e-mail and by id.
func (s *Service) names(ctx context.Context, p Principal) (map[string]string, error) {
	if err := Require(p, ActRead); err != nil {
		return nil, err
	}
	users, err := s.acc.ListUsers(ctx)
	if err != nil {
		return nil, err
	}
	if users, err = s.named(ctx, users); err != nil {
		return nil, err
	}
	out := map[string]string{}
	for _, u := range users {
		n := cmp.Or(u.Name, nameOfEmail(u.Email))
		out[strings.ToLower(u.Email)], out[u.ID] = n, n
	}
	return out, nil
}

// auditTitles names the materials of the lines of the journal.
func (s *Service) auditTitles(ctx context.Context, p Principal, items []AuditEntry) (map[domain.Ref]string, error) {
	var refs []domain.Ref
	for _, e := range items {
		r := domain.Ref{Kind: domain.Kind(e.EntityKind), ID: e.EntityID}
		if r.ID != "" && slices.Contains(EditableKinds, r.Kind) && !slices.Contains(refs, r) {
			refs = append(refs, r)
		}
	}
	if len(refs) == 0 {
		return nil, nil
	}
	return s.Titles(ctx, p, refs)
}

// actionLabel says «workflow:in_edit» as the journal does.
func actionLabel(action string) string {
	base, arg, _ := strings.Cut(action, ":")
	switch {
	case base == "workflow" && arg != "":
		return label("action", base) + " → " + label("wf", arg)
	case base == "version_restored" && arg != "":
		return label("action", base) + " (№" + arg + ")"
	}
	return label("action", base)
}

// libraryState is the state of the file of a tile.
func libraryState(x LibraryItem) string {
	switch {
	case x.YouTube:
		return "YouTube"
	case x.Status == "failed":
		if why := say("jobError." + x.Error); x.Error != "" && why != "" {
			return say("job.failed") + ": " + why
		}
		return say("job.failed")
	case x.Status == "ready":
		return say("lib.ready")
	case x.Status == "":
		return say("lib.noFile")
	}
	return label("job", x.Status)
}

// nameOfEmail: «nigar.memmedova@…» → «Nigar M.», as on the pages.
func nameOfEmail(email string) string {
	local, _, _ := strings.Cut(email, "@")
	parts := strings.FieldsFunc(local, func(r rune) bool { return strings.ContainsRune("._-", r) })
	up := func(s string) string {
		r := []rune(s)
		return string(unicode.ToUpper(r[0]))
	}
	switch len(parts) {
	case 0:
		return email
	case 1:
		return up(parts[0]) + string([]rune(parts[0])[1:])
	}
	return up(parts[0]) + string([]rune(parts[0])[1:]) + " " + up(parts[1]) + "."
}
