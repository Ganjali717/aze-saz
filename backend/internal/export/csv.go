package export

import (
	"bytes"
	"encoding/csv"
	"strings"
)

// Harmless keeps a spreadsheet from running a cell that starts like a formula.
func Harmless(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}

func writeCSV(t Table, comma rune) ([]byte, error) {
	var b bytes.Buffer
	b.WriteString("\ufeff") // without it Excel does not read UTF-8
	w := csv.NewWriter(&b)
	w.Comma, w.UseCRLF = comma, true
	rec := make([]string, len(t.Columns))
	for i, c := range t.Columns {
		rec[i] = Harmless(c.Title)
	}
	if err := w.Write(rec); err != nil {
		return nil, err
	}
	for _, r := range t.Rows {
		for i, v := range r {
			rec[i] = plain(v, timeInCSV)
			if _, text := v.(string); text {
				rec[i] = Harmless(rec[i])
			}
		}
		if err := w.Write(rec); err != nil {
			return nil, err
		}
	}
	w.Flush()
	return b.Bytes(), w.Error()
}
