package export

import (
	"strings"
	"time"
	"unicode/utf8"

	"github.com/xuri/excelize/v2"
)

const (
	minWidth, maxWidth = 8, 60 // of a column, characters
	maxCell            = 32767 // of Excel
)

// sheetName is the name of the list within the limits of Excel.
func sheetName(s string) string {
	s = strings.Map(func(r rune) rune {
		if strings.ContainsRune(`[]:*?/\`, r) {
			return ' '
		}
		return r
	}, clean(s))
	if r := []rune(s); len(r) > 31 {
		s = string(r[:31])
	}
	return strings.Trim(s, "' ")
}

func writeXLSX(t Table) (_ []byte, err error) {
	f := excelize.NewFile()
	defer func() {
		if e := f.Close(); err == nil {
			err = e
		}
	}()
	sheet := sheetName(t.Title)
	if err := f.SetSheetName("Sheet1", sheet); err != nil {
		return nil, err
	}
	when := t.At.UTC().Format(time.RFC3339)
	if err := f.SetDocProps(&excelize.DocProperties{Title: clean(t.Title), Subject: clean(t.Filter), Creator: clean(t.By), LastModifiedBy: clean(t.By), Category: clean(t.Brand), Created: when, Modified: when}); err != nil {
		return nil, err
	}
	head, err := f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true}, Alignment: &excelize.Alignment{Vertical: "center"}})
	if err != nil {
		return nil, err
	}
	layout := "yyyy-mm-dd hh:mm"
	at, err := f.NewStyle(&excelize.Style{CustomNumFmt: &layout})
	if err != nil {
		return nil, err
	}
	last, err := excelize.CoordinatesToCellName(len(t.Columns), len(t.Rows)+1)
	if err != nil {
		return nil, err
	}
	if err := f.AutoFilter(sheet, "A1:"+last, nil); err != nil {
		return nil, err
	}
	w, err := f.NewStreamWriter(sheet)
	if err != nil {
		return nil, err
	}
	for i, c := range t.Columns {
		width := utf8.RuneCountInString(c.Title) + 4 // the arrow of the filter
		for _, r := range t.Rows {
			for line := range strings.SplitSeq(plain(r[i], timeInCSV), "\n") {
				width = max(width, utf8.RuneCountInString(line)+2)
			}
		}
		if err := w.SetColWidth(i+1, i+1, float64(min(max(width, minWidth), maxWidth))); err != nil {
			return nil, err
		}
	}
	if err := w.SetPanes(&excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"}); err != nil {
		return nil, err
	}
	row := make([]any, len(t.Columns))
	for i, c := range t.Columns {
		row[i] = excelize.Cell{StyleID: head, Value: clean(c.Title)}
	}
	if err := w.SetRow("A1", row); err != nil {
		return nil, err
	}
	for n, r := range t.Rows {
		for i, v := range r {
			switch x := v.(type) {
			case string:
				// A cell of text is never run as a formula, whatever it starts with.
				s := clean(x)
				if utf8.RuneCountInString(s) > maxCell {
					s = string([]rune(s)[:maxCell])
				}
				row[i] = s
			case time.Time:
				row[i] = nil
				if !x.IsZero() {
					// A cell has no time zone: it shows the hour on the clock here.
					y, m, d := x.Date()
					row[i] = excelize.Cell{StyleID: at, Value: time.Date(y, m, d, x.Hour(), x.Minute(), x.Second(), 0, time.UTC)}
				}
			default:
				row[i] = v
			}
		}
		cell, err := excelize.CoordinatesToCellName(1, n+2)
		if err != nil {
			return nil, err
		}
		if err := w.SetRow(cell, row); err != nil {
			return nil, err
		}
	}
	if err := w.Flush(); err != nil {
		return nil, err
	}
	b, err := f.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}
