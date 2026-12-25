package service

import (
	"context"
	"errors"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// ErrNoDownload: the PDF may be read on the site but not downloaded.
var ErrNoDownload = errors.New("the rights allow reading on the site only")

// readable tells of every publication whether its PDF can be read here, and
// gives it the first page as the cover when it has no picture of its own.
// The id of the file leaves the public answer in any case.
func (c *Catalog) readable(ctx context.Context, items []domain.Publication) error {
	want := map[string]int{}
	var ids []string
	for i := range items {
		id := items[i].PDFMediaID
		items[i].PDFMediaID, items[i].PDF = nil, nil
		if id != nil && c.pdfs != nil {
			want[*id] = i
			ids = append(ids, *id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	// The PDF belongs to the publication: it need not be published as a
	// record of the media archive.
	docs, err := c.s.Media().ByIDs(ctx, ids, store.AllStates)
	if err != nil {
		return err
	}
	stored, err := c.pdfs(ctx, ids)
	if err != nil {
		return err
	}
	var covers []domain.MediaAsset
	for _, m := range docs {
		p := &items[want[m.ID]]
		read, download := domain.PDFRights(*p, m)
		f, ok := stored[m.ID]
		if !read || !ok {
			continue
		}
		p.PDF = &domain.PublicationPDF{Bytes: f.Bytes, Download: download}
		if p.Image == nil {
			covers = append(covers, m)
		}
	}
	if len(covers) == 0 || c.files == nil {
		return nil
	}
	files, err := c.files(ctx, covers)
	if err != nil {
		return err
	}
	for _, m := range covers {
		if f := files[m.ID]; f != nil && len(f.Images) > 0 {
			p := &items[want[m.ID]]
			p.Picture = &domain.Picture{Srcs: f.Images, Alt: p.Title}
		}
	}
	return nil
}

// PublicationPDF finds the PDF of a publication for one request: the rights
// are looked up now, not when the page was opened. ErrNotFound: there is
// none, or the rights do not let it be read.
func (c *Catalog) PublicationPDF(ctx context.Context, slug string, download bool) (PDFFile, error) {
	p, err := c.s.Publications().BySlug(ctx, slug, pub)
	if err != nil {
		return PDFFile{}, mapErr(err)
	}
	if p.PDFMediaID == nil || c.pdfs == nil {
		return PDFFile{}, ErrNotFound
	}
	docs, err := c.s.Media().ByIDs(ctx, []string{*p.PDFMediaID}, store.AllStates)
	if err != nil {
		return PDFFile{}, err
	}
	if len(docs) != 1 {
		return PDFFile{}, ErrNotFound
	}
	read, may := domain.PDFRights(p, docs[0])
	if !read {
		return PDFFile{}, ErrNotFound
	}
	if download && !may {
		return PDFFile{}, ErrNoDownload
	}
	files, err := c.pdfs(ctx, []string{*p.PDFMediaID})
	if err != nil {
		return PDFFile{}, err
	}
	f, ok := files[*p.PDFMediaID]
	if !ok {
		return PDFFile{}, ErrNotFound
	}
	return f, nil
}
