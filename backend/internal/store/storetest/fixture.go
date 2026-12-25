// Package storetest holds the store contract tests. Every adapter runs the
// same suite: memory in M1, postgres from M1.5.
package storetest

import (
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

var fixtureTime = time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC)

func ed(w domain.Workflow) domain.Editorial {
	return domain.Editorial{
		Workflow: w, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen,
		SourceIDs: []string{"src-1"}, IsSample: true, UpdatedAt: fixtureTime,
	}
}

func ptr[T any](v T) *T { return &v }

func sourced(r domain.Relation) domain.Relation {
	r.SourceID = ptr("src-1")
	return r
}

func ashiq(id, display string, role domain.AshiqRole, period string, place *string, genres []string, w domain.Workflow) domain.Ashiq {
	name := search.StripAshiqPrefix(display)
	return domain.Ashiq{
		Editorial: ed(w), ID: id, Slug: search.Slug(display), DisplayName: display, Name: name,
		SortKey: search.SortKey(name), Letter: search.Letter(name), AltNames: []string{},
		Role: role, Period: period, PlaceID: place, Genres: genres, Glyph: search.Letter(name),
	}
}

func hava(id, name string, alt []string, group string, w domain.Workflow) domain.Hava {
	return domain.Hava{
		Editorial: ed(w), ID: id, Slug: search.Slug(name), Name: name, SortKey: search.SortKey(name),
		AltNames: alt, Group: group, Features: []domain.HavaFeature{domain.FeatAudio},
	}
}

func rel(id string, t domain.RelationType, from, to domain.Ref) domain.Relation {
	return domain.Relation{ID: id, Type: t, From: from, To: to, SourceID: ptr("src-1"), Status: domain.SrcChecking}
}

// otherTerms adds the "Digər" term every reference list must end with; the
// poem_genre one is part of the fixture itself.
func otherTerms() []domain.Taxonomy {
	var out []domain.Taxonomy
	for _, k := range domain.TaxonomyKinds {
		if k != domain.TaxPoemGenre {
			out = append(out, domain.Taxonomy{Kind: k, Slug: "diger", Label: domain.LocalizedText{AZ: "Digər"}, Order: 99, IsOther: true})
		}
	}
	return out
}

// Fixture is the dataset the contract tests load. It mixes published and
// unpublished items so visibility rules can be checked.
func Fixture() store.Dataset {
	mahal := domain.Place{Editorial: ed(domain.WfPublished), ID: "pl-goyce", Slug: "goyce", Name: "Göyçə", SortKey: search.SortKey("Göyçə"), Level: domain.LevelMahal}
	village := domain.Place{Editorial: ed(domain.WfPublished), ID: "pl-a", Slug: "kend-a", Name: "Kənd A", SortKey: search.SortKey("Kənd A"), Level: domain.LevelKend, ParentID: ptr("pl-goyce")}

	a := func(id string) domain.Ref { return domain.Ref{Kind: domain.KindAshiq, ID: id} }
	h := func(id string) domain.Ref { return domain.Ref{Kind: domain.KindHava, ID: id} }

	return store.Dataset{
		Taxonomies: append([]domain.Taxonomy{
			{Kind: domain.TaxPoemGenre, Slug: "diger", Label: domain.LocalizedText{AZ: "Digər"}, Order: 0, IsOther: true},
			{Kind: domain.TaxPoemGenre, Slug: "qosma", Label: domain.LocalizedText{AZ: "Qoşma"}, Order: 2},
			{Kind: domain.TaxPoemGenre, Slug: "gerayli", Label: domain.LocalizedText{AZ: "Gəraylı"}, Order: 1},
			{Kind: domain.TaxNewsCategory, Slug: "konsertler", Label: domain.LocalizedText{AZ: "Konsertlər"}, Order: 1},
		}, otherTerms()...),
		Sources: []domain.Source{{Editorial: domain.Editorial{
			Workflow: domain.WfPublished, SourceStatus: domain.SrcChecking, Rights: domain.RightsOpen, UpdatedAt: fixtureTime,
		}, ID: "src-1", Title: "Mənbə"}},
		Places: []domain.Place{mahal, village},
		Ashiqs: []domain.Ashiq{
			ashiq("a-veli", "Aşıq Vəli", domain.RoleUstad, "XIX əsr", ptr("pl-a"), []string{"qosma"}, domain.WfPublished),
			ashiq("a-alı", "Aşıq Alı", domain.RoleUstad, "XIX əsr", ptr("pl-goyce"), []string{"qosma", "gerayli"}, domain.WfPublished),
			ashiq("a-elesger", "Aşıq Ələsgər", domain.RoleSenetkar, "XX əsr", ptr("pl-a"), []string{"gerayli"}, domain.WfPublished),
			ashiq("a-bilal", "Aşıq Bilal", domain.RoleIfaci, "XX əsr", nil, []string{"qosma"}, domain.WfPublished),
			ashiq("a-draft", "Aşıq Qaralama", domain.RoleUstad, "XX əsr", nil, []string{"qosma"}, domain.WfDraft),
			ashiq("a-review", "Aşıq Yoxlama", domain.RoleUstad, "XX əsr", nil, []string{"qosma"}, domain.WfInReview),
			ashiq("a-archived", "Aşıq Arxiv", domain.RoleUstad, "XX əsr", nil, []string{"qosma"}, domain.WfArchived),
		},
		Images: []domain.Image{{
			Editorial: ed(domain.WfDraft), ID: "img-1", Slug: "goyce-golu", Title: "Göyçə gölü", SortKey: search.SortKey("Göyçə gölü"),
			File: "Göyçə gölü.jpg", URL: "https://upload.wikimedia.org/wikipedia/commons/a/ab/G%C3%B6y%C3%A7%C9%99_g%C3%B6l%C3%BC.jpg",
			Licenses: []string{"CC BY-SA 4.0"}, Subject: ptr("place:Göyçə gölü"),
		}},
		Havas: []domain.Hava{
			hava("h-goyce", "Göyçə gülü", []string{"Göyçəgülü"}, "Qrup I", domain.WfPublished),
			hava("h-ruhani", "Ruhani", []string{}, "Qrup I", domain.WfPublished),
			hava("h-hidden", "Gizli hava", []string{}, "Qrup II", domain.WfApproved),
		},
		Relations: []domain.Relation{
			rel("r1", domain.RelTeacherOf, a("a-alı"), a("a-bilal")),
			sourced(rel("r2", domain.RelAttributed, a("a-veli"), h("h-goyce"))),
			sourced(rel("r3", domain.RelPerformed, a("a-bilal"), h("h-goyce"))),
			sourced(rel("r4", domain.RelCreated, a("a-draft"), h("h-ruhani"))),
		},
		Featured: domain.Featured{AshiqIDs: []string{"a-veli"}, HavaIDs: []string{"h-goyce", "h-hidden"}},
	}
}
