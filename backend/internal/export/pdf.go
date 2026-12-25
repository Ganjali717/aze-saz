package export

import (
	"bytes"
	_ "embed" // the fonts and the logo
	"fmt"
	"io"
	"strings"

	"github.com/signintech/gopdf"
)

// Inter as on the site, with the Azerbaijani and Russian letters
// (scripts/pdf-fonts.py), and the mark of the portal.
var (
	//go:embed assets/inter-regular.ttf
	regular []byte
	//go:embed assets/inter-bold.ttf
	bold []byte
	//go:embed assets/logo.png
	logo []byte
)

// A4 on its side, in points.
const (
	pageW, pageH = 841.89, 595.28
	margin       = 36.0
	bottom       = pageH - margin - 16 // the number of the page stands under it
	size         = 9.0
	lead         = 12.0
	padX, padY   = 5.0, 4.0
	maxLines     = 12 // of a cell; a longer one ends with «…»
)

type doc struct {
	*gopdf.GoPdf
	style string
	size  float64
}

func (d *doc) font(style string, s float64) error {
	if d.style == style && d.size == s {
		return nil
	}
	d.style, d.size = style, s
	return d.SetFont("inter"+style, "", s)
}

func (d *doc) width(s string) float64 {
	w, err := d.MeasureTextWidth(s)
	if err != nil {
		return 0
	}
	return w
}

// wrap breaks a text into lines of at most w points, a word that is wider
// than that inside itself.
func (d *doc) wrap(s string, w float64) []string {
	var out []string
	for para := range strings.SplitSeq(s, "\n") {
		line := ""
		for word := range strings.FieldsSeq(para) {
			next := word
			if line != "" {
				next = line + " " + word
			}
			// The width of a column is worked out from this same text: a hair
			// of rounding must not break it.
			if d.width(next) <= w+0.01 {
				line = next
				continue
			}
			if line != "" {
				out = append(out, line)
			}
			line = ""
			for _, r := range word {
				if line != "" && d.width(line+string(r)) > w {
					out = append(out, line)
					line = ""
				}
				line += string(r)
			}
		}
		out = append(out, line)
	}
	if len(out) > maxLines {
		out = out[:maxLines]
		out[maxLines-1] += " …"
	}
	return out
}

// widths shares the width of the page: a column gets what its longest cell
// takes, and when that is too much, the widest ones give way evenly.
func (d *doc) widths(t Table, room float64) ([]float64, error) {
	want := make([]float64, len(t.Columns))
	least := make([]float64, len(t.Columns)) // no word of a title is broken (QA #248)
	if err := d.font("bold", size); err != nil {
		return nil, err
	}
	for i, c := range t.Columns {
		want[i] = d.width(clean(c.Title)) + 2*padX
		for word := range strings.FieldsSeq(clean(c.Title)) {
			least[i] = max(least[i], d.width(word)+2*padX)
		}
	}
	if err := d.font("", size); err != nil {
		return nil, err
	}
	for _, r := range t.Rows {
		for i, v := range r {
			for line := range strings.SplitSeq(plain(v, timeInPDF), "\n") {
				want[i] = max(want[i], d.width(line)+2*padX)
			}
		}
	}
	sum := 0.0
	for _, w := range want {
		sum += w
	}
	if sum <= room {
		// What is left goes to the first column, the name.
		if len(want) > 0 {
			want[0] += room - sum
		}
		return want, nil
	}
	if floor := sumOf(least); floor > room {
		clear(least)
	}
	// The limit under which every column fits.
	lo, hi := 0.0, room
	for range 40 {
		limit := (lo + hi) / 2
		sum = 0
		for i, w := range want {
			sum += max(least[i], min(w, limit))
		}
		if sum > room {
			hi = limit
		} else {
			lo = limit
		}
	}
	for i := range want {
		want[i] = max(least[i], min(want[i], lo))
	}
	return want, nil
}

func sumOf(xs []float64) float64 {
	sum := 0.0
	for _, x := range xs {
		sum += x
	}
	return sum
}

type pdfRow struct {
	cells [][]string
	h     float64
}

func writePDF(t Table) ([]byte, error) {
	d := &doc{GoPdf: &gopdf.GoPdf{}}
	d.Start(gopdf.Config{PageSize: gopdf.Rect{W: pageW, H: pageH}})
	d.SetInfo(gopdf.PdfInfo{Title: clean(t.Title), Author: clean(t.By), Creator: clean(t.Brand), Producer: clean(t.Brand), CreationDate: t.At})
	// In one order: the same list gives the same file.
	for _, f := range []struct {
		name string
		data []byte
	}{{"inter", regular}, {"interbold", bold}} {
		opt := gopdf.TtfOption{OnGlyphNotFoundSubstitute: func(rune) rune { return '?' }}
		if err := d.AddTTFFontDataWithOption(f.name, f.data, opt); err != nil {
			return nil, err
		}
	}
	room := pageW - 2*margin
	cols, err := d.widths(t, room)
	if err != nil {
		return nil, err
	}

	rowOf := func(cells []string) pdfRow {
		r := pdfRow{cells: make([][]string, len(cells))}
		n := 1
		for i, c := range cells {
			r.cells[i] = d.wrap(c, cols[i]-2*padX)
			n = max(n, len(r.cells[i]))
		}
		r.h = float64(n)*lead + 2*padY
		return r
	}
	if err := d.font("bold", size); err != nil {
		return nil, err
	}
	titles := make([]string, len(t.Columns))
	for i, c := range t.Columns {
		titles[i] = clean(c.Title)
	}
	head := rowOf(titles)
	if err := d.font("", size); err != nil {
		return nil, err
	}
	filter := []string{}
	if t.Filter != "" {
		filter = d.wrap(clean(t.Filter), room-52)
	}
	first := margin + 58 + float64(len(filter))*lead

	// First what goes to which page, because every page says how many there are.
	pages := [][]pdfRow{nil}
	y := first + head.h
	for _, r := range t.Rows {
		cells := make([]string, len(r))
		for i, v := range r {
			cells[i] = plain(v, timeInPDF)
		}
		row := rowOf(cells)
		if y+row.h > bottom {
			pages = append(pages, nil)
			y = margin + head.h
		}
		y += row.h
		pages[len(pages)-1] = append(pages[len(pages)-1], row)
	}

	img, err := gopdf.ImageHolderByBytes(logo)
	if err != nil {
		return nil, err
	}
	for i, rows := range pages {
		d.AddPage()
		y := margin
		if i == 0 {
			if err := d.ImageByHolder(img, margin, margin, &gopdf.Rect{W: 42, H: 42}); err != nil {
				return nil, err
			}
			if err := d.opening(t, filter); err != nil {
				return nil, err
			}
			y = first
		}
		d.SetFillColor(0x16, 0x21, 0x1f)
		d.RectFromUpperLeftWithStyle(margin, y, room, head.h, "F")
		if err := d.row(head, cols, y, "bold", [3]uint8{0xfb, 0xf7, 0xef}); err != nil {
			return nil, err
		}
		y += head.h
		for n, r := range rows {
			if n%2 == 1 {
				d.SetFillColor(0xf7, 0xf3, 0xea)
				d.RectFromUpperLeftWithStyle(margin, y, room, r.h, "F")
			}
			if err := d.row(r, cols, y, "", [3]uint8{0x1c, 0x1c, 0x1c}); err != nil {
				return nil, err
			}
			y += r.h
		}
		d.SetStrokeColor(0xd9, 0xcf, 0xba)
		d.SetLineWidth(0.6)
		d.Line(margin, y, margin+room, y)
		if err := d.font("", 8); err != nil {
			return nil, err
		}
		foot := fmt.Sprintf("səh. %d / %d", i+1, len(pages))
		if err := d.text(foot, pageW-margin-d.width(foot), pageH-margin-2, "", 8, [3]uint8{0x5c, 0x54, 0x45}); err != nil {
			return nil, err
		}
		if err := d.text(clean(t.Brand)+" · "+clean(t.Title), margin, pageH-margin-2, "", 8, [3]uint8{0x5c, 0x54, 0x45}); err != nil {
			return nil, err
		}
	}
	var b bytes.Buffer
	if _, err := d.WriteTo(&b); err != nil && err != io.EOF {
		return nil, err
	}
	return b.Bytes(), nil
}

func (d *doc) text(s string, x, y float64, style string, size float64, c [3]uint8) error {
	if err := d.font(style, size); err != nil {
		return err
	}
	d.SetTextColor(c[0], c[1], c[2])
	d.SetXY(x, y)
	return d.Text(s)
}

// opening is the head of the first page: the name, the filter, who and when.
func (d *doc) opening(t Table, filter []string) error {
	ink, soft := [3]uint8{0x16, 0x21, 0x1f}, [3]uint8{0x5c, 0x54, 0x45}
	x := margin + 52
	if err := d.text(clean(t.Title), x, margin+18, "bold", 17, ink); err != nil {
		return err
	}
	y := margin + 34.0
	for _, line := range filter {
		if err := d.text(line, x, y, "", size, ink); err != nil {
			return err
		}
		y += lead
	}
	return d.text(fmt.Sprintf("%s · %s · %d sətir", t.At.Format(timeInPDF), clean(t.By), len(t.Rows)), x, y, "", size, soft)
}

func (d *doc) row(r pdfRow, cols []float64, y float64, style string, c [3]uint8) error {
	x := margin
	for i, lines := range r.cells {
		for n, line := range lines {
			if line == "" {
				continue
			}
			if err := d.text(line, x+padX, y+padY+float64(n)*lead+size, style, size, c); err != nil {
				return err
			}
		}
		x += cols[i]
	}
	return nil
}
