package service

import (
	"context"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/store"
)

// AshiqOfWeek is «Həftənin aşığı» of the home page (Ganjali 25.12).
type AshiqOfWeek struct {
	// Week is the Monday it began.
	Week  string    `json:"week"`
	Ashiq AshiqCard `json:"ashiq"`
	// Bio is the beginning of the biography.
	Bio  string    `json:"bio"`
	Poem *WeekPoem `json:"poem"`
	Hava *HavaCard `json:"hava"`
	// Recording can be played here: open audio with a file of ours.
	Recording *MediaCard `json:"recording"`
}

// WeekPoem is one poem of the ashiq, or its first stanzas.
type WeekPoem struct {
	Slug  string `json:"slug"`
	Title string `json:"title"`
	Text  string `json:"text"`
	Whole bool   `json:"whole"`
}

// WeekPlan is what the CMS shows of the rotation.
type WeekPlan struct {
	Weeks []PlannedWeek `json:"weeks"`
	// Ready ashiqs are in the rotation; Waiting ones lack a photo or a
	// biography.
	Ready    int      `json:"ready"`
	Waiting  int      `json:"waiting"`
	Excluded []string `json:"excluded"`
}

// PlannedWeek is one week; Name is "" when there is nobody to show.
type PlannedWeek struct {
	domain.AshiqWeek
	Name string `json:"name"`
}

const (
	bioSentences = 3
	bioMax       = 420 // characters
	poemWhole    = 16  // lines: a poem up to this long is shown whole
	poemPart     = 12
)

// ready lists the ashiqs the rotation may choose, in the order of their
// names: visible, with a photo that can be shown and a biography.
func (c *Catalog) ready(ctx context.Context) (ready, waiting []domain.Ashiq, err error) {
	items, err := all(ctx, c.s.Ashiqs(), nil)
	if err != nil {
		return nil, nil, err
	}
	if err := withPictures(ctx, c, items); err != nil {
		return nil, nil, err
	}
	for _, a := range items {
		if a.Picture != nil && strings.TrimSpace(str(a.Bio)) != "" {
			ready = append(ready, a)
		} else {
			waiting = append(waiting, a)
		}
	}
	return ready, waiting, nil
}

// next chooses the ashiq of a week: who was never shown, by name, then the
// one shown longest ago. So nobody comes twice before everybody came once,
// and the choice depends on nothing but the weeks already chosen. A pin of a
// coming week counts as shown.
func next(ready []domain.Ashiq, weeks []domain.AshiqWeek, excluded []string, week string) (string, bool) {
	last := map[string]string{}
	for _, w := range weeks {
		if w.Week != week && (w.Week < week || w.Pinned) {
			last[w.AshiqID] = max(last[w.AshiqID], w.Week)
		}
	}
	best := ""
	for _, a := range ready {
		if slices.Contains(excluded, a.ID) {
			continue
		}
		if best == "" || last[a.ID] < last[best] {
			best = a.ID
		}
	}
	return best, best != ""
}

func weekRow(weeks []domain.AshiqWeek, week string) (domain.AshiqWeek, bool) {
	i := slices.IndexFunc(weeks, func(w domain.AshiqWeek) bool { return w.Week == week })
	if i < 0 {
		return domain.AshiqWeek{Week: week}, false
	}
	return weeks[i], true
}

// chosen returns the ashiq of the current week and remembers a new choice.
func (c *Catalog) chosen(ctx context.Context, week string) (*domain.Ashiq, error) {
	plan, err := c.s.AshiqWeeks(ctx)
	if err != nil {
		return nil, err
	}
	row, ok := weekRow(plan.Weeks, week)
	if ok {
		found, err := c.s.Ashiqs().ByIDs(ctx, []string{row.AshiqID}, pub)
		if err != nil {
			return nil, err
		}
		if err := withPictures(ctx, c, found); err != nil {
			return nil, err
		}
		// A pin holds as long as the ashiq is on the site; the choice of the
		// rotation as long as it could be chosen again.
		if len(found) == 1 && (row.Pinned || found[0].Picture != nil && str(found[0].Bio) != "" && !slices.Contains(plan.Excluded, row.AshiqID)) {
			return &found[0], nil
		}
	}
	ready, _, err := c.ready(ctx)
	if err != nil {
		return nil, err
	}
	id, ok := next(ready, plan.Weeks, plan.Excluded, week)
	if !ok {
		return nil, nil //nolint:nilnil // nobody to show: no block
	}
	if err := c.s.SetAshiqWeek(ctx, week, id); err != nil {
		return nil, err
	}
	i := slices.IndexFunc(ready, func(a domain.Ashiq) bool { return a.ID == id })
	return &ready[i], nil
}

func (c *Catalog) ashiqOfWeek(ctx context.Context, places map[string]store.PlaceNode) (*AshiqOfWeek, error) {
	week := domain.WeekOf(c.now())
	a, err := c.chosen(ctx, week)
	if err != nil || a == nil {
		return nil, err
	}
	me := ref(domain.KindAshiq, a.ID)
	out := AshiqOfWeek{Week: week, Ashiq: cards([]domain.Ashiq{*a}, places)[0], Bio: beginning(str(a.Bio))}
	rels, err := c.relations(ctx, me, nil, append([]domain.RelationType{domain.RelAuthorOf}, domain.AshiqHavaTypes...)...)
	if err != nil {
		return nil, err
	}
	poems, err := c.s.Poems().ByIDs(ctx, idsOf(ofType(rels, domain.RelAuthorOf), false), pub)
	if err != nil {
		return nil, err
	}
	poems = slices.DeleteFunc(poems, func(p domain.Poem) bool { return p.Rights != domain.RightsOpen || len(firstLines(p.Text)) < 2 })
	if len(poems) > 0 {
		at, _ := time.Parse(time.DateOnly, week)
		p := poems[int(at.Unix()/(7*86400))%len(poems)]
		text, whole := stanzas(verseText(p.Text))
		out.Poem = &WeekPoem{Slug: p.Slug, Title: p.Title, Text: text, Whole: whole}
	}
	out.Hava, out.Recording, err = c.weekHava(ctx, idsOf(ofType(rels, domain.AshiqHavaTypes...), false))
	return &out, err
}

// weekHava takes the first tune that can be heard here, else the first one.
func (c *Catalog) weekHava(ctx context.Context, ids []string) (*HavaCard, *MediaCard, error) {
	havas, err := c.s.Havas().ByIDs(ctx, ids, pub)
	if err != nil || len(havas) == 0 {
		return nil, nil, err
	}
	rels, err := c.relationsOfAll(ctx, domain.KindHava, idList(havas, havaID), false, domain.RelRecordingOf)
	if err != nil {
		return nil, nil, err
	}
	var from []domain.Relation
	for _, h := range havas {
		from = append(from, rels[h.ID]...)
	}
	media, err := c.s.Media().ByIDs(ctx, idsOf(from, true), pub)
	if err != nil {
		return nil, nil, err
	}
	recordings, err := c.mediaCards(ctx, media)
	if err != nil {
		return nil, nil, err
	}
	pick, heard := havas[0], (*MediaCard)(nil)
	for i, m := range recordings {
		if m.Files == nil || m.Files.Audio == nil {
			continue
		}
		r := slices.IndexFunc(from, func(r domain.Relation) bool { return r.From.ID == m.ID })
		h := slices.IndexFunc(havas, func(h domain.Hava) bool { return h.ID == from[r].To.ID })
		pick, heard = havas[h], &recordings[i]
		break
	}
	cs, err := c.havaCards(ctx, []domain.Hava{pick})
	if err != nil {
		return nil, nil, err
	}
	return &cs[0], heard, nil
}

// WeekPlan shows this week and the next ones as they would come now.
func (c *Catalog) WeekPlan(ctx context.Context, n int) (WeekPlan, error) {
	week := domain.WeekOf(c.now())
	if _, err := c.chosen(ctx, week); err != nil {
		return WeekPlan{}, err
	}
	plan, err := c.s.AshiqWeeks(ctx)
	if err != nil {
		return WeekPlan{}, err
	}
	ready, waiting, err := c.ready(ctx)
	if err != nil {
		return WeekPlan{}, err
	}
	out := WeekPlan{Weeks: []PlannedWeek{}, Waiting: len(waiting), Excluded: plan.Excluded}
	names := map[string]string{}
	for _, a := range slices.Concat(ready, waiting) {
		names[a.ID] = a.DisplayName
	}
	for _, a := range ready {
		if !slices.Contains(plan.Excluded, a.ID) {
			out.Ready++
		}
	}
	at, err := time.Parse(time.DateOnly, week)
	if err != nil {
		return WeekPlan{}, err
	}
	weeks := plan.Weeks
	for i := range n {
		w := at.AddDate(0, 0, 7*i).Format(time.DateOnly)
		row, ok := weekRow(weeks, w)
		// A pin of an ashiq that left the site does not hold.
		if !ok || names[row.AshiqID] == "" {
			row = domain.AshiqWeek{Week: w}
			row.AshiqID, _ = next(ready, weeks, plan.Excluded, w)
			if row.AshiqID != "" {
				weeks = append(slices.Clone(weeks), row)
			}
		}
		out.Weeks = append(out.Weeks, PlannedWeek{AshiqWeek: row, Name: names[row.AshiqID]})
	}
	return out, nil
}

// beginning returns the first sentences of a text, at most bioMax characters.
func beginning(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	end, count := 0, 0
	for i, r := range s {
		if utf8.RuneCountInString(s[:i]) >= bioMax || count == bioSentences {
			break
		}
		rest := s[i+utf8.RuneLen(r):]
		// «XIX. əsr», «A. Ələsgər»: a sentence goes on in lower case or
		// ends in more than an initial.
		if strings.ContainsRune(".!?…", r) && (rest == "" || strings.HasPrefix(rest, " ")) && !initial(s[:i]) && !lowerNext(rest) {
			end, count = i+utf8.RuneLen(r), count+1
		}
	}
	if end > 0 {
		return s[:end]
	}
	if utf8.RuneCountInString(s) <= bioMax {
		return s
	}
	cut := string([]rune(s)[:bioMax])
	if i := strings.LastIndex(cut, " "); i > 0 {
		cut = cut[:i]
	}
	return strings.TrimRight(cut, " ,;:—-") + "…"
}

func str(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func initial(before string) bool {
	word := before[strings.LastIndexAny(before, " (")+1:]
	return utf8.RuneCountInString(word) <= 1
}

func lowerNext(rest string) bool {
	r, _ := utf8.DecodeRuneInString(strings.TrimLeft(rest, " "))
	return r != utf8.RuneError && strings.ToUpper(string(r)) != string(r)
}

func verseText(t domain.PoemText) string {
	for _, s := range []*string{t.Published, t.Normalized, t.Original} {
		if str(s) != "" {
			return strings.TrimSpace(strings.ReplaceAll(*s, "\r\n", "\n"))
		}
	}
	return ""
}

// stanzas returns a short poem whole, and of a long one the first stanzas.
func stanzas(text string) (part string, whole bool) {
	lines := strings.Split(text, "\n")
	count, end := 0, 0
	for i, l := range lines {
		if strings.TrimSpace(l) != "" {
			count++
			continue
		}
		if count > 0 && count <= poemPart {
			end = i
		}
	}
	if count <= poemWhole {
		return text, true
	}
	if end == 0 { // no stanzas, or a first one that is longer
		end = min(poemPart, len(lines))
	}
	return strings.TrimSpace(strings.Join(lines[:end], "\n")), false
}
