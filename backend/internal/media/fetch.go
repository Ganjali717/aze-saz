package media

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/Ganjali717/aze-saz/backend/internal/storage"
)

// remotePrefix marks a job whose file waits in the quarantine bucket
// (uploads in parts) and not in the local quarantine directory.
const remotePrefix = "s3:"

// RemoteRef is the quarantine name of an object of the quarantine bucket.
func RemoteRef(key string) string { return remotePrefix + key }

// MaxScan is the largest file the virus scanner takes (EM 23.12). The
// original of a larger one is for super admins only.
const MaxScan = 512 << 20

// Verdicts of the scan of an original (media_jobs.scan).
const (
	ScanClean    = "clean"
	ScanTooLarge = "too_large"
)

// ErrTooLargeToScan: a file that is kept as it is must be scanned.
var ErrTooLargeToScan = errors.New("media: too large for the virus check")

// fetch brings an object of the quarantine bucket into the local quarantine.
// A copy left by a run that waited for the scanner is used again. A store
// that does not answer is no verdict on the file: the job is tried later.
func (p *Pipeline) fetch(ctx context.Context, key, name string) error {
	info, err := p.Store.Head(ctx, p.Buckets.Quarantine, key)
	if errors.Is(err, storage.ErrNotFound) {
		return fmt.Errorf("media: the uploaded file is gone: %w", err)
	}
	if err != nil {
		return fmt.Errorf("%w: %v", ErrScanPending, err)
	}
	// Nothing to do without a scanner: do not move gigabytes for that.
	if p.Scanner == nil && info.Size <= MaxScan {
		return fmt.Errorf("%w: no virus scanner configured", ErrScanPending)
	}
	root, err := os.OpenRoot(p.Quarantine)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()
	if st, err := root.Stat(name); err == nil && st.Size() == info.Size {
		return nil
	}
	body, _, err := p.Store.Get(ctx, p.Buckets.Quarantine, key, "")
	if err != nil {
		return fmt.Errorf("%w: %v", ErrScanPending, err)
	}
	defer func() { _ = body.Close() }()
	f, err := root.OpenFile(name, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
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
	if err != nil {
		_ = root.Remove(name)
		return fmt.Errorf("%w: %v", ErrScanPending, err)
	}
	return nil
}

// discardRemote removes a finished job's object from the quarantine bucket.
func (p *Pipeline) discardRemote(ctx context.Context, key string) {
	if err := p.Store.Delete(ctx, p.Buckets.Quarantine, key); err != nil {
		p.Logger.WarnContext(ctx, "quarantine object not deleted", "key", key, "err", err)
	}
}

// Discard removes a file that waits in either quarantine and is not wanted
// any more.
func (p *Pipeline) Discard(ctx context.Context, ref string) {
	name := ref
	if key, remote := remoteKey(ref); remote {
		p.discardRemote(ctx, key)
		name = "r-" + filepath.Base(key)
	}
	if root, err := os.OpenRoot(p.Quarantine); err == nil {
		_ = root.Remove(filepath.Base(name))
		_ = root.Close()
	}
}

func remoteKey(ref string) (string, bool) { return strings.CutPrefix(ref, remotePrefix) }
