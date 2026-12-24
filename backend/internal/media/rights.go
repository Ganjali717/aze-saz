package media

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

// FitRights brings the stored files of an item in line with its rights
// (Ganjali 24.12): copies for visitors that the rights no longer allow are
// deleted, those that are missing are made from the original. The original
// itself never moves.
func (p *Pipeline) FitRights(ctx context.Context, m domain.MediaAsset, have []domain.MediaFile) (err error) {
	defer func() {
		status, msg := "ready", ""
		if err != nil && ctx.Err() != nil { // the server is stopping
			status = "queued"
		} else if err != nil {
			status, msg = "failed", publicError(err)
		}
		if jerr := p.Repo.SetJob(context.WithoutCancel(ctx), m.ID, status, msg, "", ""); jerr != nil && err == nil {
			err = jerr
		}
	}()
	web := WebBucket(p.Buckets, m.Rights)
	var kept, stale []domain.MediaFile
	var original *domain.MediaFile
	made := false
	for i, f := range have {
		switch {
		case f.Bucket == p.Buckets.Masters:
			kept = append(kept, f)
			if f.Role == "original" {
				original = &have[i]
			}
		case f.Bucket == web:
			kept = append(kept, f)
			made = made || !IsYouTubePoster(f)
		default:
			stale = append(stale, f)
		}
	}
	// First what must not be seen any more; a failure is tried again.
	if len(stale) > 0 {
		if err := p.deleteCopies(ctx, m.ID, stale); err != nil {
			return err
		}
		if err := p.Repo.ReplaceFiles(ctx, m.ID, kept); err != nil {
			return err
		}
	}
	if web == "" || made || original == nil {
		return nil
	}
	set := &fileSet{p: p}
	if err := p.fromOriginal(ctx, set, web, *original); err != nil {
		return err
	}
	for _, f := range set.files {
		f.MediaID = m.ID
		kept = append(kept, f)
	}
	if err := p.Repo.ReplaceFiles(ctx, m.ID, kept); err != nil {
		return err
	}
	p.Logger.InfoContext(ctx, "web versions made from the original", "media", m.ID, "rights", m.Rights, "files", len(set.files))
	return nil
}

// fromOriginal makes the web versions of a stored original.
func (p *Pipeline) fromOriginal(ctx context.Context, set *fileSet, web string, original domain.MediaFile) error {
	work, err := os.MkdirTemp(p.Quarantine, "work-")
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(work) }()
	src := filepath.Join(work, "original"+path.Ext(original.Key))
	if err := p.download(ctx, original.Bucket, original.Key, src); err != nil {
		return err
	}
	typ, format, err := Detect(src)
	if err != nil {
		return err
	}
	typ, probe, err := p.probe(ctx, src, typ, format)
	if err != nil || typ == TypePDF {
		return err
	}
	return p.webVersions(ctx, set, web, path.Dir(original.Key), src, work, typ, probe)
}

func (p *Pipeline) download(ctx context.Context, bucket, key, to string) error {
	body, info, err := p.Store.Get(ctx, bucket, key, "")
	if err != nil {
		return fmt.Errorf("media: read the original: %w", err)
	}
	defer func() { _ = body.Close() }()
	f, err := os.OpenFile(to, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o600) // #nosec G304 -- in our own temporary directory
	if err != nil {
		return err
	}
	n, err := io.Copy(f, body)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil && n != info.Size {
		err = io.ErrUnexpectedEOF
	}
	return err
}

// deleteCopies removes the objects of web versions, with the parts of a
// video that are not listed, except those another item shows.
func (p *Pipeline) deleteCopies(ctx context.Context, mediaID string, files []domain.MediaFile) error {
	byBucket := map[string][]string{}
	for _, f := range files {
		byBucket[f.Bucket] = append(byBucket[f.Bucket], f.Key)
	}
	for bucket, listed := range byBucket {
		used, err := p.Repo.InUse(ctx, bucket, listed, mediaID)
		if err != nil {
			return err
		}
		for _, key := range listed {
			if used[key] {
				continue
			}
			keys := []string{key}
			if strings.HasSuffix(key, ".m3u8") {
				// The list goes last: it knows the parts, should this stop halfway.
				if keys, err = p.playlist(ctx, bucket, key, 0); err != nil {
					return err
				}
			}
			for _, k := range keys {
				if err := p.Store.Delete(ctx, bucket, k); err != nil {
					return fmt.Errorf("media: delete a copy: %w", err)
				}
			}
		}
	}
	return nil
}

// playlist returns the objects of an HLS playlist, itself last.
func (p *Pipeline) playlist(ctx context.Context, bucket, key string, depth int) ([]string, error) {
	body, _, err := p.Store.Get(ctx, bucket, key, "")
	if errors.Is(err, storage.ErrNotFound) {
		return nil, nil // deleted before
	}
	if err != nil {
		return nil, fmt.Errorf("media: read a playlist: %w", err)
	}
	defer func() { _ = body.Close() }()
	var out []string
	lines := bufio.NewScanner(io.LimitReader(body, 8<<20))
	for lines.Scan() {
		l := strings.TrimSpace(lines.Text())
		if l == "" || strings.HasPrefix(l, "#") {
			continue
		}
		part := path.Join(path.Dir(key), l)
		if !strings.HasPrefix(part, path.Dir(key)+"/") {
			return nil, errors.New("media: a playlist points outside its directory")
		}
		if strings.HasSuffix(part, ".m3u8") && depth == 0 {
			sub, err := p.playlist(ctx, bucket, part, 1)
			if err != nil {
				return nil, err
			}
			out = append(out, sub...)
			continue
		}
		out = append(out, part)
	}
	return append(out, key), lines.Err()
}
