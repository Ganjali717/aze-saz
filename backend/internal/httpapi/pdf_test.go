package httpapi

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/service"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
	"github.com/Ganjali717/aze-saz/backend/internal/store/storetest"
)

var pdfBytes = []byte("%PDF-1.7 0123456789 the whole text of the book %%EOF")

// pdfAPI has one publication with a PDF, both with the given rights.
func pdfAPI(t *testing.T, pub, media domain.Rights, change func(*domain.Publication, *domain.MediaAsset)) http.Handler {
	t.Helper()
	d := storetest.Fixture()
	id := "m-kitab"
	p := domain.Publication{ID: "p-kitab", Slug: "kitab-pdf", Title: "Kitab", SortKey: "kitab", Type: "kitab", Authors: []string{"M. Müəllif"}, PDFMediaID: &id}
	p.Workflow, p.Rights, p.SourceStatus = domain.WfPublished, pub, domain.SrcConfirmed
	m := domain.MediaAsset{ID: id, Slug: "kitab-fayl", Title: "Fayl", Kind: domain.MediaDocument}
	m.Workflow, m.Rights, m.SourceStatus = domain.WfDraft, media, domain.SrcConfirmed
	if change != nil {
		change(&p, &m)
	}
	d.Publications, d.Media = append(d.Publications, p), append(d.Media, m)
	d.Relations = append(d.Relations,
		domain.Relation{ID: "r-pdf-1", Type: domain.RelAbout, From: domain.Ref{Kind: domain.KindPublication, ID: p.ID}, To: domain.Ref{Kind: domain.KindAshiq, ID: d.Ashiqs[0].ID}, Status: domain.SrcConfirmed},
		domain.Relation{ID: "r-pdf-2", Type: domain.RelAuthorOf, From: domain.Ref{Kind: domain.KindAshiq, ID: d.Ashiqs[0].ID}, To: domain.Ref{Kind: domain.KindPublication, ID: p.ID}, Status: domain.SrcConfirmed})
	st := storage.NewFake()
	if err := st.Put(context.Background(), "masters", "m/x/original.pdf", bytes.NewReader(pdfBytes), int64(len(pdfBytes)), "application/pdf"); err != nil {
		t.Fatal(err)
	}
	return newTestAPIWith(t, d, func(o *Options) {
		o.Media = &MediaOptions{Store: st}
		o.Catalog = service.NewCatalog(memory.New(d)).WithPDFs(func(context.Context, []string) (map[string]service.PDFFile, error) {
			return map[string]service.PDFFile{id: {Bucket: "masters", Key: "m/x/original.pdf", Bytes: int64(len(pdfBytes))}}, nil
		})
	})
}

// Every pair of rights: who may read, who may download, who gets nothing.
func TestPDFRights(t *testing.T) {
	const url = "/api/v1/publications/kitab-pdf"
	for _, pub := range domain.AllRights {
		for _, media := range domain.AllRights {
			t.Run(fmt.Sprintf("%s/%s", pub, media), func(t *testing.T) {
				h := pdfAPI(t, pub, media, nil)
				served := func(r domain.Rights) bool { return r == domain.RightsOpen || r == domain.RightsPortalOnly }
				read := served(pub) && served(media)
				open := pub == domain.RightsOpen && media == domain.RightsOpen
				code := func(ok bool) int {
					switch {
					case ok:
						return http.StatusOK
					case read:
						return http.StatusForbidden
					}
					return http.StatusNotFound
				}
				if rec := get(h, url+"/pdf", "Sec-Fetch-Dest", "empty"); rec.Code != code(read) || (rec.Code == http.StatusOK) != bytes.Equal(rec.Body.Bytes(), pdfBytes) {
					t.Errorf("read: %d", rec.Code)
				}
				if rec := get(h, url+"/pdf?download=1"); rec.Code != code(open) {
					t.Errorf("download: %d", rec.Code)
				} else if open && rec.Header().Get("Content-Disposition") != "attachment; filename=kitab-pdf.pdf" {
					t.Errorf("download: %v", rec.Header())
				}
				// Opened in a tab or a frame of its own.
				for _, dest := range []string{"document", "iframe", "embed", "object"} {
					if rec := get(h, url+"/pdf", "Sec-Fetch-Dest", dest); rec.Code != code(open) {
						t.Errorf("as %s: %d", dest, rec.Code)
					}
				}
				pdf, _ := decode(t, get(h, url))["pdf"].(map[string]any)
				if (pdf != nil) != read || (read && pdf["download"] != open) {
					t.Errorf("the page is told %v", pdf)
				}
			})
		}
	}
}

func TestPDFOfHiddenRecords(t *testing.T) {
	for name, change := range map[string]func(*domain.Publication, *domain.MediaAsset){
		"draft":         func(p *domain.Publication, _ *domain.MediaAsset) { p.Workflow = domain.WfDraft },
		"archived file": func(_ *domain.Publication, m *domain.MediaAsset) { m.Workflow = domain.WfArchived },
		"not a PDF":     func(_ *domain.Publication, m *domain.MediaAsset) { m.Kind = domain.MediaImage },
		"no PDF":        func(p *domain.Publication, _ *domain.MediaAsset) { p.PDFMediaID = nil },
	} {
		if rec := get(pdfAPI(t, domain.RightsOpen, domain.RightsOpen, change), "/api/v1/publications/kitab-pdf/pdf"); rec.Code != http.StatusNotFound {
			t.Errorf("%s: %d", name, rec.Code)
		}
	}
}

func TestPDFRange(t *testing.T) {
	h := pdfAPI(t, domain.RightsPortalOnly, domain.RightsOpen, nil)
	const url = "/api/v1/publications/kitab-pdf/pdf"
	rec := get(h, url, "Range", "bytes=9-18")
	if rec.Code != http.StatusPartialContent || rec.Body.String() != "0123456789" || rec.Header().Get("Content-Range") != fmt.Sprintf("bytes 9-18/%d", len(pdfBytes)) {
		t.Errorf("%d %q %v", rec.Code, rec.Body, rec.Header())
	}
	for k, want := range map[string]string{"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes", "Content-Disposition": "inline"} {
		if got := rec.Header().Get(k); got != want {
			t.Errorf("%s: %q", k, got)
		}
	}
	if rec := get(h, url, "Range", "bytes=5000-"); rec.Code != http.StatusRequestedRangeNotSatisfiable {
		t.Errorf("outside the file: %d", rec.Code)
	}
	if rec := get(h, url, "Range", "bytes=0-1,4-5"); rec.Code != http.StatusOK || rec.Body.Len() != len(pdfBytes) {
		t.Errorf("many ranges: %d", rec.Code)
	}
	if rec := get(h, url+"?download=yes"); rec.Code != http.StatusBadRequest {
		t.Errorf("download=yes: %d", rec.Code)
	}
}

// Where the file lies is nobody's business, whatever list the publication is
// in; and an ashiq's own book comes once, as written by the ashiq.
func TestPDFIDStaysInside(t *testing.T) {
	h := pdfAPI(t, domain.RightsRestricted, domain.RightsRestricted, nil)
	ashiq := storetest.Fixture().Ashiqs[0].Slug
	for _, url := range []string{"/publications", "/publications?group=kitablar", "/publications/kitab-pdf", "/home", "/ashiqs/" + ashiq + "/publications", "/search?q=kitab"} {
		rec := get(h, "/api/v1"+url)
		if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "m-kitab") || strings.Contains(rec.Body.String(), "pdfMediaId") {
			t.Errorf("%s: %d %s", url, rec.Code, rec.Body)
		}
	}
	items, _ := decode(t, get(h, "/api/v1/ashiqs/"+ashiq+"/publications"))["items"].([]any)
	n := 0
	for _, x := range items {
		if m, _ := x.(map[string]any); m["slug"] == "kitab-pdf" {
			n++
			if m["relation"] != "author_of" {
				t.Errorf("relation %v", m["relation"])
			}
		}
	}
	if n != 1 {
		t.Errorf("shown %d times", n)
	}
}
