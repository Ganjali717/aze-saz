package export

import (
	"bytes"
	"compress/zlib"
	"crypto/sha256"
	"flag"
	"fmt"
	"io"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/signintech/gopdf"
	"github.com/xuri/excelize/v2"
)

// go test ./internal/export -update writes the golden files anew; look at the
// PDF and open the sheet before you commit them.
var update = flag.Bool("update", false, "write the golden files")

var at = time.Date(2026, 12, 24, 15, 40, 0, 0, time.FixedZone("+04", 4*60*60))

func sample(rows int) Table {
	t := Table{Brand: "Göyçə Aşıq Məktəbi", Title: "Materiallar", Filter: "Status: Dərc olunub · Axtarış: «ələsgər»", By: "Nigar Məmmədova", At: at,
		Columns: []Column{{Title: "Material"}, {Title: "Növ"}, {Title: "Doluluq, %", Type: Number}, {Title: "Dəyişib", Type: Time}},
		Rows: [][]any{
			{"Aşıq Ələsgər — «Göyçə gülü», çığırğan İşıq", "Aşıq", 83, at},
			{`O dedi: "gəl", sonra; getdi`, "Şeir", 0, at.Add(-48 * time.Hour)},
			{"=HYPERLINK(\"http://x\";\"bax\")", "+994 50", 7, time.Time{}},
			{"@SUM(A1)", "-5", nil, at},
			{"Bir sətir\nikinci sətir", "Ашыг саз №1", 100, at},
			{strings.Repeat("Çox uzun başlıq sözləri ", 9) + "son", "Nəşr\x00\x07", 55, at},
		}}
	for i := len(t.Rows); i < rows; i++ {
		t.Rows = append(t.Rows, []any{fmt.Sprintf("Nümunə %d", i+1), "Hava", i % 101, at.Add(-time.Duration(i) * time.Hour)})
	}
	return t
}

func golden(t *testing.T, name string, got []byte) {
	t.Helper()
	path := "testdata/" + name
	if *update {
		if err := os.WriteFile(path, got, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(path) //nolint:gosec // our own test data
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want) {
		t.Errorf("%s differs from the golden file (%d and %d bytes)", name, len(got), len(want))
	}
}

func write(t *testing.T, format string, table Table) []byte {
	t.Helper()
	b, err := Write(format, table)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestCSV(t *testing.T) {
	golden(t, "comma.csv", write(t, CSV, sample(0)))
	golden(t, "semicolon.csv", write(t, CSVExcel, sample(0)))
	got := string(write(t, CSV, sample(0)))
	for _, want := range []string{"\ufeffMaterial,Növ,\"Doluluq, %\",Dəyişib\r\n", `"O dedi: ""gəl"", sonra; getdi",Şeir,0,2026-12-22 15:40`, `"'=HYPERLINK(""http://x"";""bax"")",'+994 50,7,` + "\r\n", "'@SUM(A1),'-5,,2026"} {
		if !strings.Contains(got, want) {
			t.Errorf("no %q in\n%s", want, got)
		}
	}
}

func TestXLSX(t *testing.T) {
	f, err := excelize.OpenReader(bytes.NewReader(write(t, XLSX, sample(0))))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = f.Close() }()
	if s := f.GetSheetList(); len(s) != 1 || s[0] != "Materiallar" {
		t.Errorf("sheets %v", s)
	}
	p, err := f.GetDocProps()
	if err != nil || p.Title != "Materiallar" || p.Creator != "Nigar Məmmədova" || p.Created != "2026-12-24T11:40:00Z" {
		t.Errorf("properties %+v, %v", p, err)
	}
	// Every cell with its type, its number format and whether it is a formula.
	var b strings.Builder
	for r := 1; r <= 7; r++ {
		for c := 1; c <= 4; c++ {
			cell, _ := excelize.CoordinatesToCellName(c, r)
			shown, err := f.GetCellValue("Materiallar", cell)
			if err != nil {
				t.Fatal(err)
			}
			kind, _ := f.GetCellType("Materiallar", cell)
			formula, _ := f.GetCellFormula("Materiallar", cell)
			id, _ := f.GetCellStyle("Materiallar", cell)
			style, err := f.GetStyle(id)
			if err != nil {
				t.Fatal(err)
			}
			layout := ""
			if style.CustomNumFmt != nil {
				layout = *style.CustomNumFmt
			}
			fmt.Fprintf(&b, "%s\t%d\t%v\t%s\t%s\t%q\n", cell, kind, style.Font != nil && style.Font.Bold, layout, formula, shown)
		}
	}
	golden(t, "sheet.txt", []byte(b.String()))
	panes, err := f.GetPanes("Materiallar")
	if err != nil || !panes.Freeze || panes.YSplit != 1 {
		t.Errorf("the header does not stay: %+v, %v", panes, err)
	}
	raw := readPart(t, f, "xl/worksheets/sheet1.xml")
	if !strings.Contains(raw, `<autoFilter ref="A1:D7"`) && !strings.Contains(raw, `<autoFilter ref="$A$1:$D$7"`) {
		t.Errorf("no filter over the table: %.900s", raw)
	}
	if strings.Contains(raw, "<f>") {
		t.Error("a formula in the sheet")
	}
}

func readPart(t *testing.T, f *excelize.File, name string) string {
	t.Helper()
	b, ok := f.Pkg.Load(name)
	if !ok {
		t.Fatalf("no %s", name)
	}
	return string(b.([]byte))
}

var (
	streamRe = regexp.MustCompile(`(?s)stream\r?\n(.*?)\r?\nendstream`)
	lengthRe = regexp.MustCompile(`/Length1? \d+`)
)

// unpacked is what a PDF says, whatever version of Go has compressed it: the
// drawing of the pages in words, fonts and pictures by their sums.
func unpacked(t *testing.T, pdf []byte) []byte {
	t.Helper()
	body, _, _ := bytes.Cut(pdf, []byte("\nxref")) // offsets of the objects
	body = streamRe.ReplaceAllFunc(body, func(m []byte) []byte {
		data := streamRe.FindSubmatch(m)[1]
		if z, err := zlib.NewReader(bytes.NewReader(data)); err == nil {
			if data, err = io.ReadAll(z); err != nil {
				t.Fatal(err)
			}
		}
		if utf8.Valid(data) && !bytes.ContainsRune(data, 0) {
			return data
		}
		return fmt.Appendf(nil, "%d bytes, %x", len(data), sha256.Sum256(data))
	})
	return lengthRe.ReplaceAll(body, []byte("/Length"))
}

func TestPDF(t *testing.T) {
	b := write(t, PDF, sample(70))
	if *update {
		golden(t, "list.pdf", b) // to look at
	}
	golden(t, "list.pdf.txt", unpacked(t, b))
	if n := len(regexp.MustCompile(`/Type /Page\b`).FindAll(b, -1)); n != 4 {
		t.Errorf("%d pages", n)
	}
}

func TestEmptyAndWrong(t *testing.T) {
	table := sample(0)
	table.Rows = nil
	for _, f := range []string{CSV, CSVExcel, XLSX, PDF} {
		if b := write(t, f, table); len(b) == 0 {
			t.Errorf("%s: nothing", f)
		}
	}
	table.Rows = [][]any{{"one cell"}}
	if _, err := Write(CSV, table); err == nil {
		t.Error("a short row is written")
	}
	if _, err := Write("doc", sample(0)); err == nil {
		t.Error("an unknown format is written")
	}
}

// A thousand rows and more take a moment, not a minute.
func TestManyRows(t *testing.T) {
	table := sample(3000)
	for _, f := range []string{CSV, XLSX, PDF} {
		from := time.Now()
		b := write(t, f, table)
		t.Logf("%s: %d KB in %s", f, len(b)/1024, time.Since(from).Round(time.Millisecond))
		if d := time.Since(from); d > 20*time.Second {
			t.Errorf("%s takes %s", f, d)
		}
	}
}

// QA #248: «Status» of the team list was «Statu» and «s».
func TestTitlesAreNotBroken(t *testing.T) {
	long := strings.Repeat("çox uzun ad ", 12)
	for _, rows := range [][][]any{{{"Nigar", "n@example.org", "Elmi redaktor", "Aktiv", "—"}}, {{long, long, long, "Aktiv", long}}} {
		table := Table{Title: "Komanda", Rows: rows}
		for _, c := range []string{"Ad", "E-poçt", "Rol", "Status", "Son giriş"} {
			table.Columns = append(table.Columns, Column{Title: c})
		}
		d := &doc{GoPdf: &gopdf.GoPdf{}}
		d.Start(gopdf.Config{PageSize: gopdf.Rect{W: pageW, H: pageH}})
		for name, data := range map[string][]byte{"inter": regular, "interbold": bold} {
			if err := d.AddTTFFontData(name, data); err != nil {
				t.Fatal(err)
			}
		}
		cols, err := d.widths(table, pageW-2*margin)
		if err != nil {
			t.Fatal(err)
		}
		if err := d.font("bold", size); err != nil {
			t.Fatal(err)
		}
		sum := 0.0
		for i, c := range table.Columns {
			sum += cols[i]
			for _, line := range d.wrap(c.Title, cols[i]-2*padX) {
				if !slices.Contains(strings.Fields(c.Title), line) && line != c.Title {
					t.Errorf("%q is broken: %q", c.Title, line)
				}
			}
		}
		if sum > pageW-2*margin+0.5 {
			t.Errorf("the columns take %.1f", sum)
		}
	}
}
