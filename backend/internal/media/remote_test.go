package media_test

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Ganjali717/aze-saz/backend/internal/domain"
	"github.com/Ganjali717/aze-saz/backend/internal/media"
)

type verdict struct {
	err   error
	calls int
}

func (v *verdict) Scan(context.Context, string) error { v.calls++; return v.err }

// A file from the quarantine bucket (EM 23.12): fetched, scanned whatever
// its type, stored by rights only when clean; the object goes when there is
// a verdict and stays while there is none.
func TestRemoteQuarantine(t *testing.T) {
	ctx := context.Background()
	p, st, r, q := setup(t)
	ffmpeg(t, "-f", "lavfi", "-i", "sine=duration=1", filepath.Join(q, "a.wav"))
	wav, err := os.ReadFile(filepath.Join(q, "a.wav"))
	if err != nil {
		t.Fatal(err)
	}
	_ = os.Remove(filepath.Join(q, "a.wav"))
	in := testBuckets.Quarantine + "/in/abc"
	run := func(scan media.Scanner, rights domain.Rights) error {
		t.Helper()
		if err := st.Put(ctx, testBuckets.Quarantine, "in/abc", bytes.NewReader(wav), int64(len(wav)), ""); err != nil {
			t.Fatal(err)
		}
		p.Scanner = scan
		_, err := p.Process(ctx, "media-z", rights, media.RemoteRef("in/abc"), "a.wav")
		return err
	}
	local := func() int { e, _ := os.ReadDir(q); return len(e) }

	if err := run(nil, domain.RightsOpen); !errors.Is(err, media.ErrScanPending) || strings.Join(st.Keys(), " ") != in || local() != 0 {
		t.Fatalf("no scanner: %v, stored %v, %d local files", err, st.Keys(), local())
	}
	silent := &verdict{err: media.ErrScanPending}
	if err := run(silent, domain.RightsOpen); !errors.Is(err, media.ErrScanPending) || strings.Join(st.Keys(), " ") != in || !strings.HasPrefix(r.jobs["media-z"], "scanning") {
		t.Fatalf("silent scanner: %v, stored %v, job %q", err, st.Keys(), r.jobs["media-z"])
	}
	if err := run(&verdict{err: media.ErrInfected}, domain.RightsOpen); !errors.Is(err, media.ErrInfected) || len(st.Keys()) != 0 || local() != 0 {
		t.Fatalf("infected: %v, left %v, %d local files", err, st.Keys(), local())
	}
	clean := &verdict{}
	if err := run(clean, domain.RightsOpen); err != nil || clean.calls != 1 || r.scans["media-z"] != media.ScanClean || local() != 0 {
		t.Fatalf("clean: %v, %d scans, %q, %d local files", err, clean.calls, r.scans["media-z"], local())
	}
	keys := strings.Join(st.Keys(), " ")
	if strings.Contains(keys, testBuckets.Quarantine) || !strings.Contains(keys, testBuckets.Masters) || !strings.Contains(keys, testBuckets.Public) {
		t.Fatalf("clean and open: %s", keys)
	}
	// Restricted: the master only.
	p, st, r, q = setup(t)
	if err := run(clean, domain.RightsRestricted); err != nil || len(st.Keys()) != 1 || !strings.HasPrefix(st.Keys()[0], testBuckets.Masters) {
		t.Fatalf("restricted: %v %v", err, st.Keys())
	}
	// An object that is gone is a failure, not an endless wait.
	if _, err := p.Process(ctx, "media-z", domain.RightsOpen, media.RemoteRef("in/none"), "a.wav"); !errors.Is(err, media.ErrGone) || r.jobs["media-z"] != "failed the uploaded file is gone" {
		t.Fatalf("missing object: %v, job %q", err, r.jobs["media-z"])
	}
	// It expired while the file waited here for the scanner: nothing is lost.
	if err := run(silent, domain.RightsOpen); !errors.Is(err, media.ErrScanPending) {
		t.Fatal(err)
	}
	_ = st.Delete(ctx, testBuckets.Quarantine, "in/abc")
	p.Scanner = clean
	if _, err := p.Process(ctx, "media-z", domain.RightsOpen, media.RemoteRef("in/abc"), "a.wav"); err != nil || local() != 0 {
		t.Fatalf("expired after the copy was made: %v, %d local files", err, local())
	}
	// The server stops: the job goes back to the queue, the file stays.
	stopped, cancel := context.WithCancel(ctx)
	p.Scanner = scanFunc(func() error { cancel(); return stopped.Err() })
	_ = st.Put(ctx, testBuckets.Quarantine, "in/abc", bytes.NewReader(wav), int64(len(wav)), "")
	if _, err := p.Process(stopped, "media-z", domain.RightsOpen, media.RemoteRef("in/abc"), "a.wav"); err == nil || r.jobs["media-z"] != "queued " {
		t.Fatalf("stopped: %v job %q", err, r.jobs["media-z"])
	}
	if _, err := st.Head(ctx, testBuckets.Quarantine, "in/abc"); err != nil {
		t.Errorf("the file is lost: %v", err)
	}
}

type scanFunc func() error

func (f scanFunc) Scan(context.Context, string) error { return f() }

// Over the scanner's limit: marked when it is made anew, refused when it
// would be kept as it is.
func TestTooLargeToScan(t *testing.T) {
	p, _, r, q := setup(t)
	scanner := &verdict{}
	p.Scanner = scanner
	big := func(name, head string) {
		t.Helper()
		path := filepath.Join(q, name)
		if err := os.WriteFile(path, []byte(head), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Truncate(path, media.MaxScan+1); err != nil { // sparse
			t.Fatal(err)
		}
	}
	big("b.pdf", "%PDF-1.7")
	if _, err := p.Process(context.Background(), "media-b", domain.RightsOpen, "b.pdf", "b.pdf"); !errors.Is(err, media.ErrTooLargeToScan) || scanner.calls != 0 || !strings.HasPrefix(r.jobs["media-b"], "failed") {
		t.Fatalf("PDF: %v, job %q", err, r.jobs["media-b"])
	}
}
