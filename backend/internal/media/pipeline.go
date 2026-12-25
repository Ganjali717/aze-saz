package media

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"os"
	"path/filepath"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

// Repo stores what the pipeline produced.
type Repo interface {
	// ReplaceFiles swaps the file set of a media item in one transaction.
	ReplaceFiles(ctx context.Context, mediaID string, files []domain.MediaFile) error
	SetJob(ctx context.Context, mediaID, status, errMsg, quarantine, originalName string) error
	// SetScan records the verdict on the original: ScanClean, ScanTooLarge
	// or "" (not scanned).
	SetScan(ctx context.Context, mediaID, verdict string) error
	// InUse returns those of the keys that other media items list in the
	// bucket: the same file uploaded twice is stored once.
	InUse(ctx context.Context, bucket string, keys []string, exceptID string) (map[string]bool, error)
}

// Scanner checks a file kept without re-encoding (ClamAV).
type Scanner interface {
	Scan(ctx context.Context, path string) error // nil = clean
}

// Pipeline turns a quarantined upload into stored web versions.
type Pipeline struct {
	Store      storage.Store
	Buckets    storage.Names
	Repo       Repo
	Scanner    Scanner // nil: files that need a virus scan are refused
	Quarantine string  // QUARANTINE_DIR
	Logger     *slog.Logger
}

// WebBucket is where the web versions of an item with these rights go; ""
// means none (restricted and undecided rights keep the master only).
func WebBucket(b storage.Names, r domain.Rights) string {
	switch r {
	case domain.RightsOpen:
		return b.Public
	case domain.RightsPortalOnly:
		return b.Protected
	}
	return ""
}

// Result summarises a processed file.
type Result struct {
	Type  Type
	Files []domain.MediaFile
}

// Process handles one quarantined file for a media item with the given
// rights. The quarantine file is removed afterwards, whatever happens.
func (p *Pipeline) Process(ctx context.Context, mediaID string, rights domain.Rights, qfile, originalName string) (res Result, err error) {
	// ref is what the job keeps; name is the local file.
	ref, name := filepath.Base(qfile), filepath.Base(qfile)
	key, remote := remoteKey(qfile)
	if remote {
		ref, name = qfile, "r-"+filepath.Base(key)
	}
	src := filepath.Join(p.Quarantine, name)
	work, err := os.MkdirTemp(p.Quarantine, "work-")
	if err != nil {
		return Result{}, err
	}
	defer func() {
		_ = os.RemoveAll(work)
		// Fail-closed (EM I3): a file the scanner has not cleared stays in
		// the quarantine as «scanning» (Yoxlanılır) and is retried; nothing
		// of it has been stored, published or served.
		if errors.Is(err, ErrScanPending) {
			if jerr := p.Repo.SetJob(context.WithoutCancel(ctx), mediaID, "scanning", publicError(err), ref, originalName); jerr != nil {
				err = jerr
			}
			return
		}
		// The server is stopping: that says nothing about the file.
		if err != nil && ctx.Err() != nil {
			if jerr := p.Repo.SetJob(context.WithoutCancel(ctx), mediaID, "queued", "", ref, originalName); jerr != nil {
				err = jerr
			}
			return
		}
		_ = os.Remove(src)
		status, msg := "ready", ""
		if err != nil {
			status, msg = "failed", publicError(err)
		}
		if jerr := p.Repo.SetJob(context.WithoutCancel(ctx), mediaID, status, msg, "", originalName); jerr != nil && err == nil {
			err = jerr
		}
		if remote {
			p.discardRemote(context.WithoutCancel(ctx), key)
		}
	}()
	if err := p.Repo.SetJob(ctx, mediaID, "processing", "", ref, originalName); err != nil {
		return Result{}, err
	}
	if err := p.Repo.SetScan(ctx, mediaID, ""); err != nil {
		return Result{}, err
	}
	if remote {
		if err := p.fetch(ctx, key, name); err != nil {
			return Result{}, err
		}
	}
	typ, format, err := Detect(src)
	if err != nil {
		return Result{}, err
	}
	// Files kept without re-encoding (PDF) are scanned before anything is
	// stored. No scanner, no answer or a scanner error: ErrScanPending.
	// So is everything from the quarantine bucket (EM 23.12).
	if typ == TypePDF || remote {
		verdict, err := p.scan(ctx, src, typ)
		if err != nil {
			return Result{}, err
		}
		if err := p.Repo.SetScan(ctx, mediaID, verdict); err != nil {
			return Result{}, err
		}
	}
	typ, probe, err := p.probe(ctx, src, typ, format)
	if err != nil {
		return Result{}, err
	}
	hash, err := fileHash(src)
	if err != nil {
		return Result{}, err
	}
	prefix := "m/" + hash[:16]
	web := WebBucket(p.Buckets, rights)
	set := &fileSet{p: p}
	// The original always goes to the masters bucket, under a content key.
	if err := set.put(ctx, p.Buckets.Masters, prefix+"/original."+format, src, "original", "", domain.MediaFile{DurationSec: probe.Duration}); err != nil {
		return Result{}, err
	}

	if web != "" {
		if err := p.webVersions(ctx, set, web, prefix, src, work, typ, probe); err != nil {
			return Result{}, err
		}
	}
	files := set.files
	for i := range files {
		files[i].MediaID = mediaID
	}
	if err := p.Repo.ReplaceFiles(ctx, mediaID, files); err != nil {
		return Result{}, err
	}
	p.Logger.InfoContext(ctx, "media processed", "media", mediaID, "type", typ, "files", len(files))
	return Result{Type: typ, Files: files}, nil
}

// probe asks ffprobe what a file really holds.
func (p *Pipeline) probe(ctx context.Context, src string, typ Type, format string) (Type, Probe, error) {
	if typ == TypePDF {
		return typ, Probe{}, nil
	}
	probe, err := ProbeFile(ctx, src)
	if err != nil {
		return typ, probe, err
	}
	if (typ == TypeAudio && format == "ogg" || typ == TypeVideo) && probe.HasVideo {
		typ = TypeVideo
	} else if typ == TypeVideo && !probe.HasVideo {
		typ = TypeAudio
	}
	return typ, probe, nil
}

// fileSet stores files and keeps the list of them.
type fileSet struct {
	p     *Pipeline
	files []domain.MediaFile
}

func (s *fileSet) put(ctx context.Context, bucket, key, path, role, variant string, f domain.MediaFile) error {
	ct := mime.TypeByExtension(filepath.Ext(path))
	switch filepath.Ext(path) {
	case ".m3u8":
		ct = "application/vnd.apple.mpegurl"
	case ".ts":
		ct = "video/mp2t"
	case ".avif":
		ct = "image/avif"
	case ".m4a":
		ct = "audio/mp4"
	}
	if ct == "" {
		ct = "application/octet-stream"
	}
	size, err := putFile(ctx, s.p.Store, bucket, key, path, ct)
	if err != nil {
		return err
	}
	if role == "" {
		return nil // a part of a set (an HLS segment): not listed
	}
	f.Role, f.Variant, f.Bucket, f.Key, f.Mime, f.Bytes = role, variant, bucket, key, ct, size
	s.files = append(s.files, f)
	return nil
}

// webVersions makes what visitors get from an original.
func (p *Pipeline) webVersions(ctx context.Context, set *fileSet, web, prefix, src, work string, typ Type, probe Probe) error {
	switch typ {
	case TypePDF:
		// The text itself is never copied out of the masters: the API sends
		// it after a look at the rights. Only the cover is a web version.
		page := filepath.Join(work, "page.png")
		if err := FirstPage(ctx, src, page); err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			p.Logger.WarnContext(ctx, "no cover from the first page", "file", prefix, "err", err)
			return nil
		}
		w, h, err := ImageSize(ctx, page)
		if err != nil {
			return err
		}
		return p.webVersions(ctx, set, web, prefix, page, work, TypeImage, Probe{Width: w, Height: h})
	case TypeAudio:
		out := filepath.Join(work, "audio.m4a")
		if err := Audio(ctx, src, out); err != nil {
			return err
		}
		peaks, err := Peaks(ctx, out, 400)
		if err != nil {
			return err
		}
		if err := set.put(ctx, web, prefix+"/audio.m4a", out, "audio", "", domain.MediaFile{DurationSec: probe.Duration, Peaks: peaks}); err != nil {
			return err
		}
	case TypeVideo:
		dir := filepath.Join(work, "hls")
		made, err := HLS(ctx, src, dir, probe.Height, probe.HasAudio)
		if err != nil {
			return err
		}
		err = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return err
			}
			rel, _ := filepath.Rel(dir, path)
			key := prefix + "/hls/" + filepath.ToSlash(rel)
			if rel == "master.m3u8" {
				top := made[len(made)-1]
				return set.put(ctx, web, key, path, "hls", "", domain.MediaFile{DurationSec: probe.Duration, Width: top.Height * 16 / 9, Height: top.Height})
			}
			return set.put(ctx, web, key, path, "", "", domain.MediaFile{})
		})
		if err != nil {
			return err
		}
		poster := filepath.Join(work, "poster.webp")
		if err := Poster(ctx, src, poster, probe.Duration); err != nil {
			return err
		}
		w, h, _ := ImageSize(ctx, poster)
		if err := set.put(ctx, web, prefix+"/poster.webp", poster, "poster", "", domain.MediaFile{Width: w, Height: h}); err != nil {
			return err
		}
	case TypeImage:
		for _, w := range ImageWidths {
			if probe.Width > 0 && w > probe.Width && w != ImageWidths[0] {
				continue
			}
			wp := filepath.Join(work, fmt.Sprintf("%d.webp", w))
			av := filepath.Join(work, fmt.Sprintf("%d.avif", w))
			if err := Image(ctx, src, wp, av, w); err != nil {
				return err
			}
			for _, f := range []string{wp, av} {
				iw, ih, _ := ImageSize(ctx, f)
				if err := set.put(ctx, web, fmt.Sprintf("%s/img-%s", prefix, filepath.Base(f)), f, "image", filepath.Base(f), domain.MediaFile{Width: iw, Height: ih}); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

// scan asks the virus scanner. A file over its limit passes only when the
// web versions are made anew from it; its original is marked.
func (p *Pipeline) scan(ctx context.Context, src string, typ Type) (string, error) {
	info, err := os.Stat(src)
	if err != nil {
		return "", err
	}
	if info.Size() > MaxScan {
		if typ == TypePDF {
			return "", ErrTooLargeToScan
		}
		return ScanTooLarge, nil
	}
	if p.Scanner == nil {
		return "", fmt.Errorf("%w: no virus scanner configured", ErrScanPending)
	}
	return ScanClean, p.Scanner.Scan(ctx, src)
}

// publicError is the part of an error that may be shown in the CMS.
func publicError(err error) string {
	switch {
	case errors.Is(err, ErrUnsupported):
		return "file type is not allowed"
	case errors.Is(err, ErrInfected):
		return "file failed the virus check"
	case errors.Is(err, ErrScanPending):
		return "waiting for the virus check"
	case errors.Is(err, ErrGone):
		return goneText
	case errors.Is(err, ErrTooLargeToScan):
		return "file is too large for the virus check"
	}
	s := err.Error()
	if i := strings.Index(s, ":"); i > 0 && len(s) > 200 {
		s = s[:200]
	}
	return s
}

func fileHash(path string) (string, error) {
	f, err := os.Open(path) // #nosec G304 -- server-generated path
	if err != nil {
		return "", err
	}
	defer func() { _ = f.Close() }()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func putFile(ctx context.Context, st storage.Store, bucket, key, path, ct string) (int64, error) {
	f, err := os.Open(path) // #nosec G304 -- server-generated path
	if err != nil {
		return 0, err
	}
	defer func() { _ = f.Close() }()
	info, err := f.Stat()
	if err != nil {
		return 0, err
	}
	return info.Size(), st.Put(ctx, bucket, key, f, info.Size(), ct)
}

// ErrScanPending: the file could not be scanned yet (no scanner, no answer,
// scanner error). It stays in the quarantine, status «scanning».
var ErrScanPending = errors.New("media: virus scan pending")

// ErrInfected is returned by a Scanner for a dangerous file.
var ErrInfected = errors.New("media: virus scanner rejected the file")
