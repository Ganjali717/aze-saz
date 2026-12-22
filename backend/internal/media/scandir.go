package media

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"
)

// ScanDir hands a file to a scanner on the host through a shared directory
// (EM/Infra I3): no clamd daemon, no Docker socket in the worker.
//
// Contract with the host helper (systemd path unit → one-off clamscan
// container, see docs/em/DECISIONS.md «ClamAV scan-dir»):
//
//	{Dir}/in/{id}         the file to scan; written as in/.{id}.part and
//	                      renamed, so the helper only sees complete files
//	{Dir}/out/{id}.json   the helper's answer, written as out/.{id}.json.part
//	                      and renamed:
//	                      {"status":"clean"|"infected"|"error","signature":"…"}
//
// The helper removes in/{id} after scanning; the worker removes out/{id}.json
// after reading it and in/{id} if no answer came. {id} is 32 hex characters.
// No answer within Timeout, an "error" answer or anything unreadable is
// ErrScanPending (fail-closed: the file stays quarantined).
type ScanDir struct {
	Dir     string
	Timeout time.Duration // default 5 min
	Poll    time.Duration // default 1 s
}

// ScanResult is the helper's answer.
type ScanResult struct {
	Status    string `json:"status"`
	Signature string `json:"signature,omitempty"`
}

// Scan implements Scanner. All access to Dir goes through an os.Root.
func (s ScanDir) Scan(ctx context.Context, path string) error {
	timeout, poll := s.Timeout, s.Poll
	if timeout <= 0 {
		timeout = 5 * time.Minute
	}
	if poll <= 0 {
		poll = time.Second
	}
	root, err := os.OpenRoot(s.Dir)
	if err != nil {
		return fmt.Errorf("%w: scan-dir: %v", ErrScanPending, err)
	}
	defer func() { _ = root.Close() }()
	for _, d := range []string{"in", "out"} {
		if st, err := root.Stat(d); err != nil || !st.IsDir() {
			return fmt.Errorf("%w: scan-dir %s is missing", ErrScanPending, d)
		}
	}
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return err
	}
	id := hex.EncodeToString(b[:])
	part, target, answer := "in/."+id+".part", "in/"+id, "out/"+id+".json"
	if err := sendFile(root, path, part); err != nil {
		_ = root.Remove(part)
		return fmt.Errorf("%w: scan-dir: %v", ErrScanPending, err)
	}
	if err := root.Rename(part, target); err != nil {
		_ = root.Remove(part)
		return fmt.Errorf("%w: scan-dir: %v", ErrScanPending, err)
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	tick := time.NewTicker(poll)
	defer tick.Stop()
	for {
		if raw, err := root.ReadFile(answer); err == nil {
			_ = root.Remove(answer)
			_ = root.Remove(target) // normally already gone
			var r ScanResult
			if json.Unmarshal(raw, &r) != nil {
				return fmt.Errorf("%w: scan-dir: unreadable answer", ErrScanPending)
			}
			switch r.Status {
			case "clean":
				return nil
			case "infected":
				return fmt.Errorf("%w (%s)", ErrInfected, r.Signature)
			default:
				return fmt.Errorf("%w: scanner answered %q", ErrScanPending, r.Status)
			}
		}
		select {
		case <-ctx.Done():
			_ = root.Remove(target)
			return fmt.Errorf("%w: no answer from the scanner in %s", ErrScanPending, timeout)
		case <-tick.C:
		}
	}
}

// sendFile copies the quarantined file into the scan directory.
func sendFile(root *os.Root, src, dst string) error {
	dir, name := filepath.Split(src)
	from, err := os.OpenRoot(filepath.Clean(dir))
	if err != nil {
		return err
	}
	defer func() { _ = from.Close() }()
	f, err := from.Open(name)
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	w, err := root.OpenFile(dst, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o640)
	if err != nil {
		return err
	}
	if _, err := io.Copy(w, f); err != nil {
		_ = w.Close()
		return err
	}
	return w.Close()
}
