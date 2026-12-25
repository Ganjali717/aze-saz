package storetest

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/search"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// Open builds an adapter loaded with d.
type Open func(t *testing.T, d store.Dataset) store.Store

// Run executes the store contract against an adapter.
func Run(t *testing.T, open Open) {
	ctx := context.Background()
	s := open(t, Fixture())

	t.Run("fields match the contract", func(t *testing.T) {
		got := map[string][]string{
			"ashiq": s.Ashiqs().Fields(), "hava": s.Havas().Fields(), "poem": s.Poems().Fields(),
			"publication": s.Publications().Fields(), "media": s.Media().Fields(),
			"notation": s.Notations().Fields(), "place": s.Places().Fields(), "archive": s.Archive().Fields(),
			"lesson": s.Lessons().Fields(), "news": s.News().Fields(), "page": s.Pages().Fields(),
			"source": s.Sources().Fields(), "glossary": s.Glossary().Fields(), "instrument": s.Instruments().Fields(),
			"image": s.Images().Fields(),
		}
		for kind, want := range store.CollectionFields {
			if !slices.Equal(got[kind], want) {
				t.Errorf("%s fields = %v, want %v", kind, got[kind], want)
			}
		}
	})

	t.Run("preview shows every state but archived and marks drafts", func(t *testing.T) {
		page, err := s.Ashiqs().List(ctx, store.Query{Visibility: store.Preview})
		mustNoErr(t, err)
		if got, want := ashiqNames(page.Items), []string{"Alı", "Bilal", "Ələsgər", "Qaralama", "Vəli", "Yoxlama"}; !slices.Equal(got, want) {
			t.Fatalf("preview list = %v, want %v", got, want)
		}
		for _, a := range page.Items {
			if a.IsDraft != (a.Workflow != domain.WfPublished) {
				t.Errorf("%s: IsDraft = %v in workflow %s", a.ID, a.IsDraft, a.Workflow)
			}
		}
		if _, err := s.Ashiqs().BySlug(ctx, "asiq-arxiv", store.Preview); !errors.Is(err, store.ErrNotFound) {
			t.Errorf("archived ashiq in preview: err = %v", err)
		}
		got, err := s.Ashiqs().ByIDs(ctx, []string{"a-draft", "a-archived", "a-veli"}, store.Preview)
		mustNoErr(t, err)
		if len(got) != 2 || got[0].ID != "a-draft" || !got[0].IsDraft || got[1].IsDraft {
			t.Errorf("preview ByIDs = %+v", got)
		}
		wrapped := store.WithPreview(s)
		if _, err := wrapped.Ashiqs().BySlug(ctx, "asiq-qaralama", store.PublicOnly); err != nil {
			t.Errorf("WithPreview hides a draft: %v", err)
		}
		imgs, err := wrapped.Images().List(ctx, store.Query{Filters: map[string]string{store.FieldSubject: "place"}})
		mustNoErr(t, err)
		if len(imgs.Items) != 1 || imgs.Items[0].URL == "" || !imgs.Items[0].IsDraft {
			t.Errorf("images = %+v", imgs.Items)
		}
		if p, err := s.Images().List(ctx, store.Query{}); err != nil || p.Total != 0 {
			t.Errorf("public images = %d, %v; drafts must stay hidden", p.Total, err)
		}
	})

	t.Run("public list hides unpublished and sorts by the Azerbaijani alphabet", func(t *testing.T) {
		page, err := s.Ashiqs().List(ctx, store.Query{})
		mustNoErr(t, err)
		if got, want := ashiqNames(page.Items), []string{"Alı", "Bilal", "Ələsgər", "Vəli"}; !slices.Equal(got, want) {
			t.Fatalf("items = %v, want %v", got, want)
		}
		if page.Total != 4 || page.Next != nil {
			t.Fatalf("total = %d, next = %v", page.Total, page.Next)
		}
	})

	t.Run("all states include drafts", func(t *testing.T) {
		page, err := s.Ashiqs().List(ctx, store.Query{Visibility: store.AllStates})
		mustNoErr(t, err)
		if page.Total != 7 {
			t.Fatalf("total = %d, want 7 (archived included)", page.Total)
		}
	})

	t.Run("filters", func(t *testing.T) {
		tests := []struct {
			name    string
			filters map[string]string
			want    []string
		}{
			{"role", map[string]string{store.FieldRole: "ustad"}, []string{"Alı", "Vəli"}},
			{"genre and period", map[string]string{store.FieldGenre: "gerayli", store.FieldPeriod: "XX əsr"}, []string{"Ələsgər"}},
			{"letter Ə is not E", map[string]string{store.FieldLetter: "Ə"}, []string{"Ələsgər"}},
			{"village", map[string]string{store.FieldPlace: "kend-a"}, []string{"Ələsgər", "Vəli"}},
			{"mahal matches its villages", map[string]string{store.FieldPlace: "goyce"}, []string{"Alı", "Ələsgər", "Vəli"}},
			{"no match", map[string]string{store.FieldRole: "nobody"}, nil},
		}
		for _, tt := range tests {
			t.Run(tt.name, func(t *testing.T) {
				page, err := s.Ashiqs().List(ctx, store.Query{Filters: tt.filters})
				mustNoErr(t, err)
				if got := ashiqNames(page.Items); !slices.Equal(got, tt.want) {
					t.Fatalf("items = %v, want %v", got, tt.want)
				}
			})
		}
	})

	t.Run("unknown filter or facet is rejected", func(t *testing.T) {
		_, err := s.Ashiqs().List(ctx, store.Query{Filters: map[string]string{"workflow": "draft"}})
		if !errors.Is(err, store.ErrBadQuery) {
			t.Fatalf("filter err = %v, want ErrBadQuery", err)
		}
		_, err = s.Ashiqs().List(ctx, store.Query{Facets: []string{"nope"}})
		if !errors.Is(err, store.ErrBadQuery) {
			t.Fatalf("facet err = %v, want ErrBadQuery", err)
		}
	})

	t.Run("facets ignore their own filter and count only published", func(t *testing.T) {
		page, err := s.Ashiqs().List(ctx, store.Query{
			Filters: map[string]string{store.FieldRole: "ustad"},
			Facets:  []string{store.FieldRole, store.FieldPeriod},
		})
		mustNoErr(t, err)
		wantRole := []store.FacetValue{{Value: "ustad", Count: 2}, {Value: "ifaci", Count: 1}, {Value: "senetkar", Count: 1}}
		if !slices.Equal(page.Facets[store.FieldRole], wantRole) {
			t.Errorf("role facet = %v, want %v", page.Facets[store.FieldRole], wantRole)
		}
		wantPeriod := []store.FacetValue{{Value: "XIX əsr", Count: 2}}
		if !slices.Equal(page.Facets[store.FieldPeriod], wantPeriod) {
			t.Errorf("period facet = %v, want %v", page.Facets[store.FieldPeriod], wantPeriod)
		}
	})

	t.Run("text search is folded and covers alternative names", func(t *testing.T) {
		for _, q := range []string{"goycegulu", "GÖYÇƏ", "gulu goyce"} {
			page, err := s.Havas().List(ctx, store.Query{Text: search.Fold(q)})
			mustNoErr(t, err)
			if page.Total != 1 || page.Items[0].Slug != "goyce-gulu" {
				t.Errorf("query %q: got %d items", q, page.Total)
			}
		}
	})

	t.Run("relation based filter", func(t *testing.T) {
		page, err := s.Havas().List(ctx, store.Query{Filters: map[string]string{store.FieldPerformer: "asiq-bilal"}})
		mustNoErr(t, err)
		if page.Total != 1 || page.Items[0].ID != "h-goyce" {
			t.Fatalf("performer filter: %+v", page.Items)
		}
	})

	t.Run("keyset pagination walks every item once", func(t *testing.T) {
		var got []string
		q := store.Query{Limit: 3}
		for pages := 0; ; pages++ {
			if pages > 3 {
				t.Fatal("pagination does not terminate")
			}
			page, err := s.Ashiqs().List(ctx, q)
			mustNoErr(t, err)
			if page.Total != 4 {
				t.Fatalf("total = %d on every page, want 4", page.Total)
			}
			got = append(got, ashiqNames(page.Items)...)
			if page.Next == nil {
				break
			}
			q.After = page.Next
		}
		if want := []string{"Alı", "Bilal", "Ələsgər", "Vəli"}; !slices.Equal(got, want) {
			t.Fatalf("walked %v, want %v", got, want)
		}
	})

	t.Run("by slug hides unpublished", func(t *testing.T) {
		if _, err := s.Ashiqs().BySlug(ctx, "asiq-qaralama", store.PublicOnly); !errors.Is(err, store.ErrNotFound) {
			t.Fatalf("draft by slug: err = %v, want ErrNotFound", err)
		}
		if _, err := s.Ashiqs().BySlug(ctx, "asiq-qaralama", store.AllStates); err != nil {
			t.Fatalf("draft with AllStates: %v", err)
		}
		if _, err := s.Ashiqs().BySlug(ctx, "missing", store.AllStates); !errors.Is(err, store.ErrNotFound) {
			t.Fatalf("missing: err = %v", err)
		}
	})

	t.Run("by ids keeps order and drops unpublished", func(t *testing.T) {
		items, err := s.Havas().ByIDs(ctx, []string{"h-ruhani", "h-hidden", "nope", "h-goyce"}, store.PublicOnly)
		mustNoErr(t, err)
		var ids []string
		for _, h := range items {
			ids = append(ids, h.ID)
		}
		if want := []string{"h-ruhani", "h-goyce"}; !slices.Equal(ids, want) {
			t.Fatalf("ids = %v, want %v", ids, want)
		}
	})

	t.Run("neighbours wrap around within published items", func(t *testing.T) {
		prev, next, err := s.Ashiqs().Neighbours(ctx, "asiq-ali", store.PublicOnly)
		mustNoErr(t, err)
		if prev.Name != "Vəli" || next.Name != "Bilal" {
			t.Fatalf("prev = %q, next = %q", prev.Name, next.Name)
		}
		if _, _, err := s.Ashiqs().Neighbours(ctx, "asiq-qaralama", store.PublicOnly); !errors.Is(err, store.ErrNotFound) {
			t.Fatalf("unpublished neighbours: err = %v", err)
		}
	})

	t.Run("relations keep the three ashiq-hava types apart", func(t *testing.T) {
		to := domain.Ref{Kind: domain.KindHava, ID: "h-goyce"}
		rels, err := s.Relations(ctx, store.RelationQuery{To: &to, Types: domain.AshiqHavaTypes})
		mustNoErr(t, err)
		var types []domain.RelationType
		for _, r := range rels {
			types = append(types, r.Type)
		}
		if want := []domain.RelationType{domain.RelAttributed, domain.RelPerformed}; !slices.Equal(types, want) {
			t.Fatalf("types = %v, want %v", types, want)
		}
	})

	t.Run("relations of many items are those of each, in the same order", func(t *testing.T) {
		havas, err := s.Havas().List(ctx, store.Query{Visibility: store.AllStates})
		if err != nil {
			t.Fatal(err)
		}
		all, err := s.Relations(ctx, store.RelationQuery{})
		if err != nil {
			t.Fatal(err)
		}
		var ids []string
		want := map[string][]string{}
		n := 0
		for _, h := range havas.Items {
			ids = append(ids, h.ID)
			one, err := s.Relations(ctx, store.RelationQuery{To: &domain.Ref{Kind: domain.KindHava, ID: h.ID}})
			if err != nil {
				t.Fatal(err)
			}
			for _, r := range one {
				want[h.ID] = append(want[h.ID], r.ID)
				n++
			}
		}
		many, err := s.Relations(ctx, store.RelationQuery{ToAny: store.Refs{Kind: domain.KindHava, IDs: ids}})
		if err != nil || len(many) != n || n == 0 {
			t.Fatalf("%d relations, want %d: %v", len(many), n, err)
		}
		got := map[string][]string{}
		for _, r := range many {
			got[r.To.ID] = append(got[r.To.ID], r.ID)
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("got %v, want %v", got, want)
		}
		none, err := s.Relations(ctx, store.RelationQuery{ToAny: store.Refs{Kind: domain.KindHava}})
		if err != nil || len(none) != 0 || len(all) == 0 {
			t.Errorf("no ids: %d relations of %d, %v", len(none), len(all), err)
		}
	})

	t.Run("totals and the tree of places agree with the lists", func(t *testing.T) {
		for _, v := range []store.Visibility{store.PublicOnly, store.AllStates, store.Preview} {
			got, err := s.Totals(ctx, []domain.Kind{domain.KindAshiq, domain.KindPlace, domain.KindLesson}, v)
			if err != nil {
				t.Fatal(err)
			}
			ashiqs, err1 := s.Ashiqs().List(ctx, store.Query{Visibility: v, Limit: 1})
			places, err2 := s.Places().List(ctx, store.Query{Visibility: v})
			lessons, err3 := s.Lessons().List(ctx, store.Query{Visibility: v})
			if err := errors.Join(err1, err2, err3); err != nil {
				t.Fatal(err)
			}
			want := map[domain.Kind]int{domain.KindAshiq: ashiqs.Total, domain.KindPlace: places.Total, domain.KindLesson: lessons.Total}
			if !reflect.DeepEqual(got, want) || places.Total != len(places.Items) {
				t.Errorf("visibility %d: totals %v, want %v", v, got, want)
			}
			tree, err := s.PlaceTree(ctx, v)
			if err != nil {
				t.Fatal(err)
			}
			nodes := map[string]store.PlaceNode{}
			for _, n := range tree {
				nodes[n.ID] = n
			}
			for _, p := range places.Items {
				if n := (store.PlaceNode{ID: p.ID, Slug: p.Slug, Name: p.Name, Level: p.Level, ParentID: p.ParentID}); !reflect.DeepEqual(nodes[p.ID], n) {
					t.Errorf("node %+v, want %+v", nodes[p.ID], n)
				}
			}
			if len(nodes) != len(places.Items) {
				t.Errorf("%d nodes of %d places", len(nodes), len(places.Items))
			}
		}
	})

	t.Run("taxonomies are ordered with Digər last", func(t *testing.T) {
		terms, err := s.Taxonomies(ctx, domain.TaxPoemGenre)
		mustNoErr(t, err)
		var slugs []string
		for _, x := range terms {
			slugs = append(slugs, x.Slug)
		}
		if want := []string{"gerayli", "qosma", "diger"}; !slices.Equal(slugs, want) {
			t.Fatalf("slugs = %v, want %v", slugs, want)
		}
	})

	t.Run("featured and ping", func(t *testing.T) {
		f, err := s.Featured(ctx)
		mustNoErr(t, err)
		if !slices.Equal(f.HavaIDs, []string{"h-goyce", "h-hidden"}) {
			t.Fatalf("featured = %+v", f)
		}
		mustNoErr(t, s.Ping(ctx))
	})

	// Ganjali 25.12: a title is no poem. Every way to a visitor, the preview
	// of staging included; the office sees it.
	// Last: it opens a second store, which on PostgreSQL replaces the first.
	t.Run("a poem without a text is for the office only", func(t *testing.T) {
		d := Fixture()
		poem := func(id string, text domain.PoemText) domain.Poem {
			return domain.Poem{ID: id, Slug: id, Title: id, SortKey: id, Genre: "qosma", Chapters: []string{}, Text: text,
				Editorial: domain.Editorial{Workflow: domain.WfPublished, SourceStatus: domain.SrcConfirmed, Rights: domain.RightsOpen}}
		}
		none := []domain.PoemVariant{}
		d.Poems = []domain.Poem{
			poem("p-1", domain.PoemText{Published: ptr("Dağlar"), Variants: none}),
			poem("p-2", domain.PoemText{Variants: none}),
			poem("p-3", domain.PoemText{Published: ptr(" \n "), Variants: []domain.PoemVariant{{Text: " "}}}),
			poem("p-4", domain.PoemText{Variants: []domain.PoemVariant{{SourceID: "src-1", Text: "Dağlar"}}}),
		}
		s := open(t, d)
		for _, c := range []struct {
			s    store.Store
			v    store.Visibility
			want []string
		}{{s, store.PublicOnly, []string{"p-1", "p-4"}}, {store.WithPreview(s), store.PublicOnly, []string{"p-1", "p-4"}}, {s, store.AllStates, []string{"p-1", "p-2", "p-3", "p-4"}}} {
			ids := func(xs []domain.Poem) []string {
				out := []string{}
				for _, x := range xs {
					out = append(out, x.ID)
				}
				return out
			}
			page, err := c.s.Poems().List(ctx, store.Query{Visibility: c.v, Limit: 10, Facets: []string{store.FieldGenre}})
			if err != nil || !slices.Equal(ids(page.Items), c.want) || page.Total != len(c.want) || page.Facets[store.FieldGenre][0].Count != len(c.want) {
				t.Errorf("list %v of %d, facets %v, %v", ids(page.Items), page.Total, page.Facets, err)
			}
			byID, err := c.s.Poems().ByIDs(ctx, []string{"p-1", "p-2", "p-3", "p-4"}, c.v)
			if err != nil || !slices.Equal(ids(byID), c.want) {
				t.Errorf("by id %v, %v", ids(byID), err)
			}
			if n, err := c.s.Totals(ctx, []domain.Kind{domain.KindPoem}, c.v); err != nil || n[domain.KindPoem] != len(c.want) {
				t.Errorf("counted %v, %v", n, err)
			}
			if _, err := c.s.Poems().BySlug(ctx, "p-2", c.v); (err == nil) != slices.Contains(c.want, "p-2") {
				t.Errorf("its page: %v", err)
			}
			if _, next, err := c.s.Poems().Neighbours(ctx, "p-1", c.v); err != nil || next.ID != c.want[1] {
				t.Errorf("after p-1: %s, %v", next.ID, err)
			}
		}
	})
}

func ashiqNames(items []domain.Ashiq) []string {
	var out []string
	for _, a := range items {
		out = append(out, a.Name)
	}
	return out
}

func mustNoErr(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
