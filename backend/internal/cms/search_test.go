package cms_test

import (
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
)

// The exact name goes before materials that only mention it, and «Aşıq»
// before a name does not count (EM 23.12: «Ələsgər» → Aşıq Ələsgər first).
func TestRankHits(t *testing.T) {
	hits := []cms.ItemSummary{
		{Kind: domain.KindPoem, ID: "other-field", Title: "Dağlar"},
		{Kind: domain.KindPublication, ID: "middle", Title: "Aşıq Ələsgər haqqında xatirələr"},
		{Kind: domain.KindAshiq, ID: "word", Title: "Nəvə Ələsgər"},
		{Kind: domain.KindMedia, ID: "same-media", Title: "Ələsgər"},
		{Kind: domain.KindAshiq, ID: "same", Title: "Aşıq Ələsgər"},
	}
	want := []string{"same", "same-media", "middle", "word", "other-field"}
	for _, q := range []string{"Ələsgər", "elesger", "aşıq ələsgər", "ASIQ ELESGER"} {
		got := append([]cms.ItemSummary{}, hits...)
		cms.RankHits(got, search.Fold(q))
		for i, id := range want {
			if got[i].ID != id {
				t.Errorf("%q: place %d is %s, want %s", q, i, got[i].ID, id)
			}
		}
	}
}
