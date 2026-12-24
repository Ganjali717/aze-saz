package cms

import (
	"context"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// BoardStages are the columns of the editorial board, in order.
var BoardStages = []domain.Workflow{domain.WfDraft, domain.WfInEdit, domain.WfInReview, domain.WfApproved}

// LateAfter is how long an item may wait in a stage of work. Drafts are
// never late: many of them are imports nobody has begun.
const LateAfter = 3 * 24 * time.Hour

// boardCards is how many cards a column shows; the rest is in the list.
const boardCards = 20

// BoardCard is an item on the board.
type BoardCard struct {
	ItemSummary
	Comments int               `json:"comments"` // open ones
	Late     bool              `json:"late"`
	Next     []domain.Workflow `json:"next"` // where this editor may move it
}

// BoardColumn is a stage with its newest cards.
type BoardColumn struct {
	Workflow domain.Workflow `json:"workflow"`
	Total    int             `json:"total"`
	Items    []BoardCard     `json:"items"`
}

// Board is the start page of the CMS (mockup V2Lovhe).
type Board struct {
	Columns       []BoardColumn `json:"columns"`
	PublishedWeek int           `json:"publishedWeek"`
	Online        []Person      `json:"online"`
}

// Board returns the four stages of work under a filter: mine (the editor's
// own items) or late.
func (s *Service) Board(ctx context.Context, p Principal, mine, late bool) (Board, error) {
	if err := Require(p, ActRead); err != nil {
		return Board{}, err
	}
	if err := s.contentOK(); err != nil {
		return Board{}, err
	}
	now := s.now()
	out := Board{Columns: make([]BoardColumn, 0, len(BoardStages))}
	var refs []domain.Ref
	for _, wf := range BoardStages {
		col := BoardColumn{Workflow: wf, Items: []BoardCard{}}
		if !late || wf != domain.WfDraft {
			lp := ListParams{Workflow: wf, Limit: boardCards}
			if mine {
				lp.Assignee = FilterMe
			}
			lp, err := normList(p, lp)
			if err != nil {
				return Board{}, err
			}
			if late {
				lp.StageBefore = now.Add(-LateAfter)
			}
			page, err := s.content.List(ctx, lp)
			if err != nil {
				return Board{}, err
			}
			for _, n := range page.Counts {
				col.Total += n
			}
			for _, it := range page.Items {
				next := NextStates(p.Role, it.Kind, wf)
				if next == nil {
					next = []domain.Workflow{}
				}
				col.Items = append(col.Items, BoardCard{ItemSummary: it, Next: next, Late: wf != domain.WfDraft && now.Sub(it.StageAt) > LateAfter})
				refs = append(refs, domain.Ref{Kind: it.Kind, ID: it.ID})
			}
		}
		out.Columns = append(out.Columns, col)
	}
	if s.team != nil && len(refs) > 0 {
		n, err := s.team.OpenComments(ctx, refs)
		if err != nil {
			return Board{}, err
		}
		for i := range out.Columns {
			for j := range out.Columns[i].Items {
				c := &out.Columns[i].Items[j]
				c.Comments = n[domain.Ref{Kind: c.Kind, ID: c.ID}]
			}
		}
	}
	var err error
	if out.PublishedWeek, err = s.content.PublishedSince(ctx, now.AddDate(0, 0, -7)); err != nil {
		return Board{}, err
	}
	out.Online, err = s.onlineNow(ctx, p, now)
	return out, err
}

// onlineFor is how long an editor counts as online after a request.
const onlineFor = 5 * time.Minute

// online remembers the last request of every editor. In memory, as presence.
type online struct {
	mu   sync.Mutex
	seen map[string]time.Time // user id
}

func (o *online) touch(id string, now time.Time) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.seen == nil {
		o.seen = map[string]time.Time{}
	}
	o.seen[id] = now
}

func (o *online) is(id string, now time.Time) bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	at, ok := o.seen[id]
	if ok && now.Sub(at) > onlineFor {
		delete(o.seen, id)
		return false
	}
	return ok
}

// onlineNow lists the other editors who are at work.
func (s *Service) onlineNow(ctx context.Context, p Principal, now time.Time) ([]Person, error) {
	users, err := s.acc.ListUsers(ctx)
	if err != nil {
		return nil, err
	}
	users = slices.DeleteFunc(users, func(u UserInfo) bool { return u.ID == p.UserID || !u.Active || !s.online.is(u.ID, now) })
	if users, err = s.named(ctx, users); err != nil {
		return nil, err
	}
	out := make([]Person, 0, len(users))
	for _, u := range users {
		out = append(out, Person{ID: u.ID, Email: u.Email, Name: u.Name, Avatar: u.Avatar})
	}
	slices.SortFunc(out, func(a, b Person) int { return strings.Compare(a.Email, b.Email) })
	return out, nil
}
