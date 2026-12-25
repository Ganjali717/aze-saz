package cms

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
)

// RightsChange is a file whose rights followed those of its publication.
type RightsChange struct {
	MediaID  string
	Was, Now domain.Rights
}

// applyPDF checks fields["pdfMediaId"]: a document of the library.
func (s *Service) applyPDF(ctx context.Context, kind domain.Kind, fields map[string]any) error {
	raw, sent := fields["pdfMediaId"]
	if !sent {
		return nil
	}
	if kind != domain.KindPublication {
		return ValidationError{"unknown fields: pdfMediaId"}
	}
	if raw == nil || raw == "" {
		fields["pdfMediaId"] = nil
		return nil
	}
	id, ok := raw.(string)
	if !ok {
		return ValidationError{"fields do not match the item type"}
	}
	m, err := s.content.Get(ctx, domain.KindMedia, id)
	if err != nil {
		return ValidationError{fmt.Sprintf("no media with id %s", id)}
	}
	var mf struct {
		Kind domain.MediaKind `json:"kind"`
	}
	if json.Unmarshal(m.Fields, &mf) != nil || mf.Kind != domain.MediaDocument {
		return ValidationError{"pdf: only a PDF file"}
	}
	return nil
}

// followPDF gives the PDF the rights of its publication at once; the media
// worker does the same for changes that came another way (CSV, a restored
// version). The reader looks at both rights anyway, see domain.PDFRights.
func (s *Service) followPDF(ctx context.Context, p Principal, doc ItemDoc) error {
	if doc.Kind != domain.KindPublication {
		return nil
	}
	changes, err := s.content.FollowPublicationRights(ctx, doc.ID)
	if err != nil {
		return err
	}
	for _, c := range changes {
		if s.rightsQueue != nil {
			if err := s.rightsQueue(ctx, c.MediaID); err != nil {
				s.logger.WarnContext(ctx, "files not queued after a change of rights", "media", c.MediaID, "err", err)
			}
		}
		if err := s.acc.Audit(ctx, AuditEntry{ActorID: p.UserID, ActorEmail: p.Email, IPKey: p.IPKey, Action: "item_updated",
			EntityKind: string(domain.KindMedia), EntityID: c.MediaID, Diff: c.diff()}); err != nil {
			return err
		}
	}
	return nil
}

func (c RightsChange) diff() map[string]any {
	return map[string]any{"rights": []any{c.Was, c.Now}}
}

// Entry is the journal entry of a change made by the media worker.
func (c RightsChange) Entry() AuditEntry {
	return AuditEntry{ActorEmail: "system", Action: "item_updated", EntityKind: string(domain.KindMedia), EntityID: c.MediaID, Diff: c.diff()}
}
