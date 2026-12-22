package storage

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Fake is an in-memory Store for unit tests.
type Fake struct {
	mu      sync.Mutex
	objects map[string]fakeObject
	Now     func() time.Time
}

type fakeObject struct {
	data []byte
	ct   string
}

var _ Store = (*Fake)(nil)

// NewFake returns an empty store.
func NewFake() *Fake { return &Fake{objects: map[string]fakeObject{}, Now: time.Now} }

func (f *Fake) Put(_ context.Context, bucket, key string, body io.ReadSeeker, _ int64, ct string) error {
	b, err := io.ReadAll(body)
	if err != nil {
		return err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.objects[bucket+"/"+key] = fakeObject{data: b, ct: ct}
	return nil
}

func (f *Fake) Get(_ context.Context, bucket, key, rng string) (io.ReadCloser, Info, error) {
	f.mu.Lock()
	o, ok := f.objects[bucket+"/"+key]
	f.mu.Unlock()
	if !ok {
		return nil, Info{}, ErrNotFound
	}
	data, info := o.data, Info{Size: int64(len(o.data)), ContentType: o.ct}
	if rest, ok := strings.CutPrefix(rng, "bytes="); ok {
		a, b, _ := strings.Cut(rest, "-")
		start, _ := strconv.Atoi(a)
		end := len(data) - 1
		if b != "" {
			end, _ = strconv.Atoi(b)
		}
		end = min(end, len(data)-1)
		if start <= end {
			info.ContentRange = fmt.Sprintf("bytes %d-%d/%d", start, end, len(data))
			data = data[start : end+1]
			info.Size = int64(len(data))
		}
	}
	return io.NopCloser(bytes.NewReader(data)), info, nil
}

func (f *Fake) Head(_ context.Context, bucket, key string) (Info, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	o, ok := f.objects[bucket+"/"+key]
	if !ok {
		return Info{}, ErrNotFound
	}
	return Info{Size: int64(len(o.data)), ContentType: o.ct}, nil
}

func (f *Fake) Delete(_ context.Context, bucket, key string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	delete(f.objects, bucket+"/"+key)
	return nil
}

func (f *Fake) PresignGet(_ context.Context, bucket, key string, ttl time.Duration) (string, error) {
	return fmt.Sprintf("https://fake.invalid/%s/%s?X-Amz-Expires=%d&X-Amz-Signature=fake", bucket, key, int(ttl.Seconds())), nil
}

func (f *Fake) EnsureBuckets(context.Context, []string) error { return nil }

func (f *Fake) CheckBuckets(context.Context, []string) error { return nil }

func (f *Fake) SetCORS(context.Context, string, []string) error { return nil }

// Keys lists stored "bucket/key" names (tests).
func (f *Fake) Keys() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []string
	for k := range f.objects {
		out = append(out, k)
	}
	return out
}
