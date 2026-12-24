package seed

import (
	"fmt"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Items returns the real records every environment starts with (the saz,
// Ganjali 24.12), with their sources. Not sample data: `api reference sync`
// adds them once, afterwards they belong to the editors.
func Items() (store.Dataset, error) {
	var l loader
	d := l.items()
	return d, l.err
}

func (l *loader) items() store.Dataset {
	var in struct {
		Sources []struct {
			ID, Title, Type, Citation, URL string
		}
		Instruments []struct {
			ID, Slug, Name, Summary, Description string
			SourceIDs                            []string
			Parts                                []domain.InstrumentPart
		}
	}
	l.read("reference_items", &in)
	e := func(sources []string) domain.Editorial {
		return domain.Editorial{
			Workflow: domain.WfPublished, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen,
			SourceIDs: orEmpty(sources), UpdatedAt: seededAt,
		}
	}
	var d store.Dataset
	for _, s := range in.Sources {
		d.Sources = append(d.Sources, domain.Source{
			Editorial: e(nil), ID: s.ID, Title: s.Title, SortKey: search.SortKey(s.Title),
			Type: &s.Type, Citation: &s.Citation, URL: &s.URL,
		})
	}
	for _, i := range in.Instruments {
		if i.Slug == "" || i.Summary == "" || i.Description == "" {
			l.err = fmt.Errorf("seed: reference item %q: empty field", i.ID)
		}
		d.Instruments = append(d.Instruments, domain.Instrument{
			Editorial: e(i.SourceIDs), ID: i.ID, Slug: i.Slug, Name: i.Name, SortKey: search.SortKey(i.Name),
			AltNames: []string{}, Summary: &i.Summary, Description: &i.Description, Parts: orEmpty(i.Parts), Images: []string{},
		})
	}
	return d
}
