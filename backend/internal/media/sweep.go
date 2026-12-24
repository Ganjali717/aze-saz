package media

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Sweep removes the work folders in the quarantine that a killed worker (no
// memory, a power cut) could not remove itself, and returns how many. A job
// writes into its folder all the time and ends within hours, so one that was
// not touched since before belongs to nobody. Uploads are never touched.
func (p *Pipeline) Sweep(before time.Time) (int, error) {
	list, err := os.ReadDir(p.Quarantine)
	if err != nil {
		return 0, err
	}
	n := 0
	var errs []error
	for _, d := range list {
		if !d.IsDir() || !strings.HasPrefix(d.Name(), "work-") {
			continue
		}
		path := filepath.Join(p.Quarantine, d.Name())
		if newest(path).Before(before) {
			if err := os.RemoveAll(path); err != nil {
				errs = append(errs, err)
				continue
			}
			n++
		}
	}
	return n, errors.Join(errs...)
}

// newest is the time of the last change in dir; now when it cannot be read.
func newest(dir string) time.Time {
	var at time.Time
	err := filepath.WalkDir(dir, func(_ string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := d.Info()
		if err == nil && info.ModTime().After(at) {
			at = info.ModTime()
		}
		return err
	})
	if err != nil {
		return time.Now()
	}
	return at
}
