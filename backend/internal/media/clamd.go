package media

import (
	"bufio"
	"context"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"os"
	"strings"
	"time"
)

// Clamd scans a file with a clamd daemon over TCP (INSTREAM), one file at a
// time (SECURITY.md §5: only files kept without re-encoding).
type Clamd struct{ Addr string }

// Scan streams path to clamd and returns ErrInfected unless it answers OK.
func (c Clamd) Scan(ctx context.Context, path string) error {
	d := net.Dialer{Timeout: 10 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", c.Addr)
	if err != nil {
		return fmt.Errorf("%w: clamd: %v", ErrScanPending, err)
	}
	defer func() { _ = conn.Close() }()
	_ = conn.SetDeadline(time.Now().Add(5 * time.Minute))
	f, err := os.Open(path) // #nosec G304 -- server-generated path
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	if _, err := conn.Write([]byte("zINSTREAM\x00")); err != nil {
		return err
	}
	buf := make([]byte, 64<<10)
	var size [4]byte
	for {
		n, rerr := f.Read(buf)
		if n > 0 {
			binary.BigEndian.PutUint32(size[:], uint32(n)) // #nosec G115 -- n ≤ 64 KiB
			if _, err := conn.Write(size[:]); err != nil {
				return err
			}
			if _, err := conn.Write(buf[:n]); err != nil {
				return err
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			return rerr
		}
	}
	if _, err := conn.Write([]byte{0, 0, 0, 0}); err != nil {
		return err
	}
	reply, err := bufio.NewReader(conn).ReadString(0)
	if err != nil && err != io.EOF {
		return fmt.Errorf("%w: clamd: %v", ErrScanPending, err)
	}
	r := strings.TrimRight(reply, "\x00\n")
	switch {
	case strings.HasSuffix(r, "OK"):
		return nil
	case strings.HasSuffix(r, "FOUND"):
		return ErrInfected
	}
	// An error answer (size limit, database) is not a verdict: fail closed.
	return fmt.Errorf("%w: clamd: %q", ErrScanPending, r)
}
