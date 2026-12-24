// Package export writes a table as a CSV, Excel or PDF file. It knows nothing
// of the lists themselves: package cms makes the table of what a user sees.
package export

import (
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// Type of the cells of a column.
type Type int

const (
	// Text is written as it is.
	Text Type = iota
	// Number holds an int.
	Number
	// Time holds a time.Time; the zero time is an empty cell.
	Time
)

// Column of a table.
type Column struct {
	Title string
	Type  Type
}

// Table is a list as it is seen, all of its pages together.
type Table struct {
	Brand   string // the name of the portal
	Title   string // the name of the list
	Filter  string // what the list is filtered by; "" when it is whole
	By      string // the name of the user
	At      time.Time
	Columns []Column
	Rows    [][]any // string, int, time.Time or nil
}

// Formats of a file.
const (
	CSV       = "csv"  // comma, RFC 4180
	CSVExcel  = "csv;" // semicolon: Excel in our locale opens it in columns
	XLSX      = "xlsx"
	PDF       = "pdf"
	timeInCSV = "2006-01-02 15:04"
	timeInPDF = "02.01.2006, 15:04"
)

// ContentType of a format and the end of its file name.
func ContentType(format string) (mime, ext string) {
	switch format {
	case CSV, CSVExcel:
		return "text/csv; charset=utf-8", "csv"
	case XLSX:
		return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"
	case PDF:
		return "application/pdf", "pdf"
	}
	return "", ""
}

// Write makes the file.
func Write(format string, t Table) ([]byte, error) {
	for i, r := range t.Rows {
		if len(r) != len(t.Columns) {
			return nil, fmt.Errorf("export: row %d has %d cells of %d", i, len(r), len(t.Columns))
		}
	}
	switch format {
	case CSV:
		return writeCSV(t, ',')
	case CSVExcel:
		return writeCSV(t, ';')
	case XLSX:
		return writeXLSX(t)
	case PDF:
		return writePDF(t)
	}
	return nil, fmt.Errorf("export: unknown format %q", format)
}

// plain is a cell in words; layout is that of a time.
func plain(v any, layout string) string {
	switch x := v.(type) {
	case nil:
		return ""
	case string:
		return clean(x)
	case int:
		return strconv.Itoa(x)
	case time.Time:
		if x.IsZero() {
			return ""
		}
		return x.Format(layout)
	}
	return clean(fmt.Sprint(v))
}

// clean drops what no file may hold: control characters other than the new
// line, which XML forbids and a printer cannot draw.
func clean(s string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r == '\n':
			return r
		case r == '\t':
			return ' '
		case unicode.IsControl(r) || r == '\ufeff' || r == unicode.ReplacementChar:
			return -1
		}
		return r
	}, s)
}
