package cms

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// The materials list as CSV: the export follows the list's filter, the
// import creates drafts and changes fields. The stage is never changed by a
// file, so nothing can be published past the checks.

const (
	// MaxImportRows is how many materials one file may hold.
	MaxImportRows = 1000
	// MaxImportBytes is the largest file.
	MaxImportBytes = 5 << 20
	listSep        = " | "
	// unknownCell marks a date nobody knows (Editorial.Unknown).
	unknownCell = "naməlum"
)

var kindTypes = map[domain.Kind]reflect.Type{
	domain.KindAshiq: reflect.TypeFor[domain.Ashiq](), domain.KindHava: reflect.TypeFor[domain.Hava](),
	domain.KindPoem: reflect.TypeFor[domain.Poem](), domain.KindPublication: reflect.TypeFor[domain.Publication](),
	domain.KindMedia: reflect.TypeFor[domain.MediaAsset](), domain.KindNotation: reflect.TypeFor[domain.Notation](),
	domain.KindPlace: reflect.TypeFor[domain.Place](), domain.KindSource: reflect.TypeFor[domain.Source](),
	domain.KindNews: reflect.TypeFor[domain.News](), domain.KindLesson: reflect.TypeFor[domain.Lesson](),
	domain.KindArchive: reflect.TypeFor[domain.ArchiveItem](), domain.KindPage: reflect.TypeFor[domain.Page](),
	domain.KindInstrument: reflect.TypeFor[domain.Instrument](), domain.KindGlossary: reflect.TypeFor[domain.GlossaryTerm](),
}

// csvField is a field of a kind that fits one cell. The layers of a poem's
// text are "text.original" and so on; lists and tables of objects stay out.
type csvField struct {
	name string       // the column
	path string       // in the item's fields
	typ  reflect.Kind // String, Int, Float64, Bool or Slice (of strings)
}

func csvFields(kind domain.Kind) []csvField {
	var out []csvField
	var walk func(t reflect.Type, prefix string)
	walk = func(t reflect.Type, prefix string) {
		for i := range t.NumField() {
			f := t.Field(i)
			name, _, _ := strings.Cut(f.Tag.Get("json"), ",")
			if f.Anonymous || name == "" || name == "-" || name == "id" {
				continue
			}
			ft := f.Type
			if ft.Kind() == reflect.Pointer {
				ft = ft.Elem()
			}
			switch k := ft.Kind(); {
			case k == reflect.String, k == reflect.Int, k == reflect.Float64, k == reflect.Bool,
				k == reflect.Slice && ft.Elem().Kind() == reflect.String:
				col := prefix + name
				if col == "kind" { // of a media item; «kind» is the type column
					col = "mediaKind"
				}
				out = append(out, csvField{col, prefix + name, k})
			case ft == reflect.TypeFor[domain.PoemText]():
				walk(ft, name+".")
			}
		}
	}
	walk(kindTypes[kind], "")
	return out
}

// emptyFields is a new item of a kind: every field, nothing filled.
func emptyFields(kind domain.Kind) map[string]any {
	raw, _ := json.Marshal(reflect.New(kindTypes[kind]).Interface()) // a plain struct always marshals
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	for _, f := range csvFields(kind) {
		if f.typ == reflect.Slice {
			setPath(m, f.path, []any{})
		}
	}
	return m
}

func getPath(m map[string]any, path string) any {
	a, b, nested := strings.Cut(path, ".")
	if !nested {
		return m[a]
	}
	sub, _ := m[a].(map[string]any)
	return sub[b]
}

func setPath(m map[string]any, path string, v any) {
	a, b, nested := strings.Cut(path, ".")
	if !nested {
		m[a] = v
		return
	}
	sub, ok := m[a].(map[string]any)
	if !ok {
		sub = map[string]any{}
		m[a] = sub
	}
	sub[b] = v
}

// Columns every file may have besides the fields. title, workflow and
// updatedAt are for reading; an import ignores them (a kind with a field
// "title" uses it).
var (
	leadColumns  = []string{"kind", "id"}
	workColumns  = []string{"sourceStatus", "rights", "sourceIds", "assignee", "tags"}
	readColumns  = []string{"workflow", "updatedAt"}
	shortColumns = []string{"slug", "title"}
)

func csvColumns(kind domain.Kind) []string {
	fields := shortColumns
	if kind != "" {
		fields = nil
		for _, f := range csvFields(kind) {
			fields = append(fields, f.name)
		}
	}
	return slices.Concat(leadColumns, fields, workColumns, readColumns)
}

func cell(v any) string {
	switch x := v.(type) {
	case nil:
		return ""
	case string:
		// A spreadsheet runs a cell that starts like a formula.
		if x != "" && strings.ContainsRune("=+-@\t\r", rune(x[0])) {
			return "'" + x
		}
		return x
	case bool:
		return strconv.FormatBool(x)
	case float64:
		return strconv.FormatFloat(x, 'f', -1, 64)
	case []any:
		parts := make([]string, len(x))
		for i, y := range x {
			parts[i] = fmt.Sprint(y)
		}
		return cell(strings.Join(parts, listSep))
	}
	return fmt.Sprint(v)
}

// ExportCSV writes every item under the filter, with the fields of the kind
// when the filter names one. headerOnly gives an empty form to fill in.
func (s *Service) ExportCSV(ctx context.Context, p Principal, lp ListParams, headerOnly bool, w io.Writer) error {
	if err := Require(p, ActRead); err != nil {
		return err
	}
	if err := s.contentOK(); err != nil {
		return err
	}
	lp.Limit, lp.ByTitle, lp.After = 100, true, nil
	lp, err := normList(p, lp)
	if err != nil {
		return err
	}
	// Excel needs the mark to read UTF-8, and «;» in our locale.
	if _, err := io.WriteString(w, "\ufeff"); err != nil {
		return err
	}
	out := csv.NewWriter(w)
	out.Comma, out.UseCRLF = ';', true
	cols := csvColumns(lp.Kind)
	if err := out.Write(cols); err != nil {
		return err
	}
	n := 0
	for !headerOnly {
		page, err := s.content.List(ctx, lp)
		if err != nil {
			return err
		}
		for _, it := range page.Items {
			rec := make([]string, len(cols))
			for i, c := range cols {
				rec[i] = exportCell(it, c)
			}
			if err := out.Write(rec); err != nil {
				return err
			}
			n++
		}
		if lp.After = page.Next; lp.After == nil {
			break
		}
	}
	out.Flush()
	if err := out.Error(); err != nil || headerOnly {
		return err
	}
	return s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "items_exported",
		Diff: map[string]any{"items": n, "kind": string(lp.Kind)}})
}

func exportCell(it ItemSummary, col string) string {
	switch col {
	case "kind":
		return string(it.Kind)
	case "id":
		return cell(it.ID)
	case "sourceStatus":
		return string(it.SourceStatus)
	case "rights":
		return string(it.Rights)
	case "sourceIds":
		return cell(strings.Join(it.SourceIDs, listSep))
	case "assignee":
		if it.Assignee == nil {
			return ""
		}
		return cell(it.Assignee.Email)
	case "tags":
		return cell(strings.Join(it.Tags, listSep))
	case "workflow":
		return string(it.Workflow)
	case "updatedAt":
		return it.UpdatedAt.UTC().Format(time.RFC3339)
	case "slug":
		return cell(it.Slug)
	case "title":
		return cell(it.Title)
	}
	if slices.Contains(it.Unknown, col) {
		return unknownCell
	}
	if col == "mediaKind" {
		col = "kind"
	}
	return cell(getPath(it.Fields, col))
}

// Import row states.
const (
	RowCreate = "create"
	RowUpdate = "update"
	RowSame   = "same"
	RowError  = "error"
)

// ImportRow is the report about one material of the file.
type ImportRow struct {
	Line    int         `json:"line"`
	Kind    domain.Kind `json:"kind"`
	ID      string      `json:"id"`
	Title   string      `json:"title"`
	Status  string      `json:"status"`
	Changes []string    `json:"changes"` // field names
	Code    string      `json:"code,omitempty"`
	Message string      `json:"message,omitempty"`
}

// ImportReport is the answer to a preview or an import.
type ImportReport struct {
	Rows  []ImportRow `json:"rows"`
	Total int         `json:"total"` // rows in the file
}

// ImportCSV reads a file and reports what each row does. With apply it also
// does it, for the rows [from, to) of the file: the editor's page sends a
// long file in parts and shows the progress. A wrong row never stops the
// others. An empty cell changes nothing.
func (s *Service) ImportCSV(ctx context.Context, p Principal, file []byte, apply bool, from, to int) (ImportReport, error) {
	rep := ImportReport{Rows: []ImportRow{}}
	if err := Require(p, ActEdit); err != nil {
		return rep, err
	}
	if err := s.contentOK(); err != nil {
		return rep, err
	}
	header, rows, err := readCSV(file)
	if err != nil {
		return rep, err
	}
	rep.Total = len(rows)
	users, err := s.acc.ListUsers(ctx)
	if err != nil {
		return rep, err
	}
	seen := map[string]bool{}
	for i, r := range rows {
		get := func(col string) string {
			if j := slices.Index(header, col); j >= 0 && j < len(r.cells) {
				return r.cells[j]
			}
			return ""
		}
		row := ImportRow{Line: r.line, Kind: domain.Kind(get("kind")), ID: get("id"), Changes: []string{}}
		if row.ID == "" && get("slug") != "" {
			row.ID = string(row.Kind) + "-" + get("slug")
		}
		key := string(row.Kind) + "/" + row.ID
		twice := seen[key]
		seen[key] = true
		if apply && (i < from || i >= to) {
			continue
		}
		var err error
		if twice {
			err = ValidationError{"this item is in the file twice"}
		} else {
			err = s.importRow(ctx, p, header, get, users, apply, &row)
		}
		if err != nil {
			row.Status, row.Changes = RowError, []string{}
			var ok bool
			if row.Code, row.Message, ok = itemError(err); !ok {
				return rep, err
			}
		}
		rep.Rows = append(rep.Rows, row)
	}
	if !apply {
		return rep, nil
	}
	done := 0
	for _, r := range rep.Rows {
		if r.Status == RowCreate || r.Status == RowUpdate {
			done++
		}
	}
	return rep, s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "items_imported",
		Diff: map[string]any{"items": done, "rows": len(rep.Rows)}})
}

type csvRow struct {
	line  int
	cells []string
}

func readCSV(file []byte) (header []string, rows []csvRow, err error) {
	file = bytes.TrimPrefix(file, []byte("\ufeff"))
	if len(file) > MaxImportBytes {
		return nil, nil, ValidationError{"file: at most 5 MB"}
	}
	if !utf8.Valid(file) {
		return nil, nil, ValidationError{"file: save it as CSV UTF-8"}
	}
	first, _, _ := bytes.Cut(file, []byte("\n"))
	comma := ';'
	for _, c := range ",\t" {
		if bytes.Count(first, []byte(string(c))) > bytes.Count(first, []byte(string(comma))) {
			comma = c
		}
	}
	rd := csv.NewReader(bytes.NewReader(file))
	rd.Comma, rd.FieldsPerRecord = comma, -1
	for {
		rec, err := rd.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			var pe *csv.ParseError
			line := 0
			if errors.As(err, &pe) {
				line = pe.Line
			}
			return nil, nil, ValidationError{fmt.Sprintf("file: line %d cannot be read", line)}
		}
		for i, c := range rec {
			c = strings.TrimSpace(c)
			if len(c) > 1 && c[0] == '\'' && strings.ContainsRune("=+-@", rune(c[1])) {
				c = c[1:]
			}
			rec[i] = c
		}
		if header == nil {
			header = rec
			continue
		}
		if strings.Join(rec, "") == "" {
			continue
		}
		line, _ := rd.FieldPos(0)
		rows = append(rows, csvRow{line, rec})
	}
	known := slices.Concat(leadColumns, workColumns, readColumns, shortColumns)
	for _, k := range EditableKinds {
		for _, f := range csvFields(k) {
			known = append(known, f.name)
		}
	}
	for i, h := range header {
		if h == "" {
			continue
		}
		at := slices.IndexFunc(known, func(k string) bool { return strings.EqualFold(k, h) })
		if at < 0 {
			return nil, nil, ValidationError{fmt.Sprintf("file: unknown column %q", h)}
		}
		if slices.Contains(header[:i], known[at]) {
			return nil, nil, ValidationError{fmt.Sprintf("file: column %q is there twice", h)}
		}
		header[i] = known[at]
	}
	if !slices.Contains(header, "kind") || (!slices.Contains(header, "id") && !slices.Contains(header, "slug")) {
		return nil, nil, ValidationError{"file: the columns kind and slug (or id) are required"}
	}
	if len(rows) == 0 {
		return nil, nil, ValidationError{"file: no rows"}
	}
	if len(rows) > MaxImportRows {
		return nil, nil, ValidationError{fmt.Sprintf("file: at most %d rows", MaxImportRows)}
	}
	return header, rows, nil
}

func splitList(s string) []string {
	out := []string{}
	for _, x := range strings.Split(s, "|") {
		if x = strings.TrimSpace(x); x != "" {
			out = append(out, x)
		}
	}
	return out
}

func parseCell(f csvField, c string) (any, error) {
	switch f.typ {
	case reflect.Int:
		n, err := strconv.Atoi(c)
		if err != nil {
			return nil, ValidationError{f.name + ": a whole number"}
		}
		return n, nil
	case reflect.Float64:
		n, err := strconv.ParseFloat(strings.Replace(c, ",", ".", 1), 64)
		if err != nil {
			return nil, ValidationError{f.name + ": a number"}
		}
		return n, nil
	case reflect.Bool:
		switch strings.ToLower(c) {
		case "true", "1", "bəli":
			return true, nil
		case "false", "0", "xeyr":
			return false, nil
		}
		return nil, ValidationError{f.name + ": true or false"}
	case reflect.Slice:
		list := []any{}
		for _, x := range splitList(c) {
			list = append(list, x)
		}
		return list, nil
	}
	return c, nil
}

// importRow checks one row, and with apply saves it.
func (s *Service) importRow(ctx context.Context, p Principal, header []string, get func(string) string, users []UserInfo, apply bool, row *ImportRow) error {
	if !slices.Contains(EditableKinds, row.Kind) {
		return ValidationError{"unknown kind"}
	}
	create := get("id") == ""
	old := ItemDoc{Kind: row.Kind, Editorial: EditorialDoc{SourceStatus: domain.SrcChecking, Rights: domain.RightsUnknown, SourceIDs: []string{}}}
	fields := emptyFields(row.Kind)
	if !create {
		var err error
		if old, err = s.load(ctx, row.Kind, row.ID); errors.Is(err, ErrNotFound) {
			return ValidationError{fmt.Sprintf("no %s with id %s", row.Kind, row.ID)}
		} else if err != nil {
			return err
		}
		fields = map[string]any{}
		if err := json.Unmarshal(old.Fields, &fields); err != nil {
			return err
		}
	}
	doc := old
	doc.SEO, doc.Work = nil, nil
	own := csvFields(row.Kind)
	for _, col := range header {
		c := get(col)
		if c == "" || slices.Contains(leadColumns, col) || slices.Contains(workColumns, col) || slices.Contains(readColumns, col) {
			continue
		}
		at := slices.IndexFunc(own, func(f csvField) bool { return f.name == col })
		if at < 0 {
			// The short export has slug and title for every kind.
			if slices.Contains(shortColumns, col) {
				continue
			}
			return ValidationError{col + ": this type has no such field"}
		}
		if strings.EqualFold(c, unknownCell) && slices.Contains(UnknownFields[row.Kind], col) {
			setPath(fields, own[at].path, nil)
			doc.Editorial.Unknown = append(slices.Clone(doc.Editorial.Unknown), col)
			continue
		}
		v, err := parseCell(own[at], c)
		if err != nil {
			return err
		}
		// The same text keeps its formatting: an export read back changes nothing.
		if s, ok := v.(string); ok && fields[col] != any(s) {
			dropRich(fields, col)
		}
		setPath(fields, own[at].path, v)
	}
	if create && row.Kind == domain.KindSource {
		fields["slug"] = get("slug") // becomes the id
	}
	if c := get("sourceStatus"); c != "" {
		doc.Editorial.SourceStatus = domain.SourceStatus(c)
	}
	if c := get("rights"); c != "" {
		doc.Editorial.Rights = domain.Rights(c)
	}
	if c := get("sourceIds"); c != "" {
		doc.Editorial.SourceIDs = splitList(c)
	}
	work := Work{}
	if old.Work != nil {
		work = *old.Work
	}
	if c := get("assignee"); c != "" {
		at := slices.IndexFunc(users, func(u UserInfo) bool { return u.Active && strings.EqualFold(u.Email, c) })
		if at < 0 {
			return ValidationError{"unknown editor"}
		}
		work.Assignee = &Person{ID: users[at].ID, Email: users[at].Email}
	}
	if c := get("tags"); c != "" {
		tags, err := normTags(splitList(c))
		if err != nil {
			return err
		}
		if len(tags) > maxTags {
			return ValidationError{fmt.Sprintf("tags: up to %d", maxTags)}
		}
		work.Tags = tags
	}
	raw, err := json.Marshal(fields)
	if err != nil {
		return err
	}
	doc.Fields = raw
	if doc.Editorial.Unknown, err = normUnknown(row.Kind, fields, doc.Editorial.Unknown); err != nil {
		return err
	}
	if row.Title = TitleOfFields(fields); row.Title == "" {
		return ValidationError{"title is required"}
	}
	oldWork := Work{}
	if old.Work != nil {
		oldWork = *old.Work
	}
	if !create {
		doc.SEO = old.SEO
		for k := range Diff(old, doc) {
			row.Changes = append(row.Changes, strings.TrimPrefix(k, "editorial."))
		}
		doc.SEO = nil
	}
	fieldChanges := create || len(row.Changes) > 0
	if (work.Assignee == nil) != (oldWork.Assignee == nil) || (work.Assignee != nil && work.Assignee.ID != oldWork.Assignee.ID) {
		row.Changes = append(row.Changes, "assignee")
	}
	if !slices.Equal(work.Tags, oldWork.Tags) {
		row.Changes = append(row.Changes, "tags")
	}
	slices.Sort(row.Changes)
	switch {
	case create:
		row.Status = RowCreate
	case len(row.Changes) > 0:
		row.Status = RowUpdate
	default:
		row.Status = RowSame
		return nil
	}
	if !apply {
		if !fieldChanges {
			if !CanEditKind(p.Role, row.Kind) {
				return ErrForbidden
			}
			return nil
		}
		checked, _, _, err := s.prepare(ctx, p, doc, create)
		if err != nil {
			return err
		}
		row.ID = checked.ID
		return s.content.Check(ctx, checked, create)
	}
	if fieldChanges {
		saved, err := s.Save(ctx, p, doc, create)
		if err != nil {
			return err
		}
		row.ID = saved.ID
	}
	cur, err := s.load(ctx, row.Kind, row.ID)
	if err != nil {
		return err
	}
	_, err = s.setWork(ctx, p, domain.Ref{Kind: row.Kind, ID: row.ID}, cur, func(w *Work) { *w = work })
	return err
}
