package service

import (
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/seed"
	"github.com/Ganjali717/aze-saz/backend/internal/store/memory"
)

// The page of an instrument shows who plays it, what is played on it and its
// sources, and nothing that is not published.
func TestInstrumentTies(t *testing.T) {
	d, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	saz := domain.Ref{Kind: domain.KindInstrument, ID: "instrument-saz"}
	tie := func(id string, typ domain.RelationType, from domain.Ref) {
		d.Relations = append(d.Relations, domain.Relation{ID: id, Type: typ, From: from, To: saz, Status: domain.SrcChecking})
	}
	d.Ashiqs[1].Workflow = domain.WfArchived
	before := len(d.Relations)
	// Only the ties of this test.
	kept := d.Relations[:0]
	for _, r := range d.Relations {
		if r.To != saz {
			kept = append(kept, r)
		}
	}
	d.Relations = kept
	t.Logf("%d relations of the seed left out", before-len(kept))
	tie("t1", domain.RelPlays, domain.Ref{Kind: domain.KindAshiq, ID: d.Ashiqs[0].ID})
	tie("t2", domain.RelPlays, domain.Ref{Kind: domain.KindAshiq, ID: d.Ashiqs[1].ID})
	tie("t3", domain.RelPlayedOn, domain.Ref{Kind: domain.KindHava, ID: d.Havas[0].ID})
	tie("t4", domain.RelPlayedOn, domain.Ref{Kind: domain.KindMedia, ID: d.Media[0].ID})

	got, err := NewCatalog(memory.New(d)).Instrument(ctx, "saz")
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Ashiqs) != 1 || got.Ashiqs[0].ID != d.Ashiqs[0].ID {
		t.Errorf("ashiqs: %+v", got.Ashiqs)
	}
	if len(got.Havas) != 1 || got.Havas[0].ID != d.Havas[0].ID {
		t.Errorf("havas: %+v", got.Havas)
	}
	if len(got.Media) != 1 || got.Media[0].ID != d.Media[0].ID {
		t.Errorf("media: %+v", got.Media)
	}
	if len(got.Sources) != 1 || got.Sources[0].URL == nil {
		t.Errorf("sources: %+v", got.Sources)
	}
}
