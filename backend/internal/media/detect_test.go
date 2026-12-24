package media

import (
	"bytes"
	"errors"
	"testing"
)

// frames are silent MPEG 1 layer III frames, 128 kbit/s at 44.1 kHz.
func frames(n int) []byte {
	f := make([]byte, 417)
	copy(f, "\xff\xfb\x90\x00")
	return bytes.Repeat(f, n)
}

// A real file of staging (24.12) begins with ff 00 00 …, its first frame
// stands at 626.
func TestDetectLaterMP3(t *testing.T) {
	junk := func(n int) []byte { b := make([]byte, n); b[0] = 0xff; return b }
	id3 := []byte("ID3\x03\x00\x00\x00\x00\x02\x01")
	other := frames(1)
	other[1] = 0xf3 // MPEG 2: not the same stream
	cat := func(p ...[]byte) []byte { return bytes.Join(p, nil) }
	for name, tc := range map[string]struct {
		in []byte
		ok bool
	}{
		"frames at 626":           {cat(junk(626), frames(5)), true},
		"frames near the end":     {cat(junk(HeadSize-900), frames(5)), true},
		"a tag after junk":        {cat(junk(626), id3, make([]byte, 300), frames(3)), true},
		"a tag at the start":      {cat(id3, frames(2)), true},
		"too late":                {cat(junk(HeadSize+10), frames(5)), false},
		"one frame only":          {cat(junk(626), frames(1), junk(500)), false},
		"two of different kinds":  {cat(junk(626), frames(1), other), false},
		"nulls only":              {junk(2000), false},
		"the letters ID3 in text": {cat(junk(50), []byte("ID3 is a tag of music files, they say. ID3!")), false},
		"a program":               {cat([]byte("MZ\x90\x00"), junk(600), frames(5)), false},
		"an archive":              {cat([]byte("PK\x03\x04"), junk(600), frames(5)), false},
		"a page":                  {cat([]byte("\xef\xbb\xbf \n<html>"), junk(600), frames(5)), false},
		"a script":                {cat([]byte("#!/bin/sh\n"), junk(600), frames(5)), false},
	} {
		h := tc.in[:min(len(tc.in), HeadSize)]
		typ, format, err := DetectBytes(h)
		if tc.ok && (typ != TypeAudio || format != "mp3") || !tc.ok && !errors.Is(err, ErrUnsupported) {
			t.Errorf("%s: %s %s %v", name, typ, format, err)
		}
	}
}

func TestMPEGFrameLength(t *testing.T) {
	for h, want := range map[string]int{
		"\xff\xfb\x90\x00": 417, "\xff\xfb\x92\x00": 418, // MPEG 1 layer III, padding
		"\xff\xfb\xe4\x00": 960, // 320 kbit/s, 48 kHz
		"\xff\xf3\x80\x00": 208, // MPEG 2 layer III, 64 kbit/s, 22.05 kHz
		"\xff\xe3\x18\x00": 72,  // MPEG 2.5 layer III, 8 kbit/s, 8 kHz
		"\xff\xfd\x80\x00": 417, // MPEG 1 layer II, 128 kbit/s
	} {
		if n, ok := mpegFrame([]byte(h)); !ok || n != want {
			t.Errorf("% x: %d %v, want %d", h, n, ok, want)
		}
	}
	for _, h := range []string{"\xff\xff\xff\xff", "\xff\xe8\x90\x00", "\xff\xfb\x00\x00", "\xff\xfb\xf0\x00", "\xff\xfb\x9c\x00", "\xff\xf9\x90\x00", "\xff\x00\x00\x00", "\xff\xfb"} {
		if _, ok := mpegFrame([]byte(h)); ok {
			t.Errorf("% x is no frame", h)
		}
	}
}
