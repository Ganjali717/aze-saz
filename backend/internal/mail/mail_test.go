package mail

import (
	"bufio"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"errors"
	"io"
	"net"
	"net/http/httptest"
	netmail "net/mail"
	"strings"
	"testing"
	"time"
)

// server speaks just enough SMTP for one letter.
func server(t *testing.T, cert tls.Certificate, starttls bool) (port string, got <-chan string) {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = l.Close() })
	out := make(chan string, 1)
	go func() {
		conn, err := l.Accept()
		if err != nil {
			return
		}
		defer func() { _ = conn.Close() }()
		_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
		in, secure := bufio.NewReader(conn), false
		say := func(s string) { _, _ = io.WriteString(conn, s+"\r\n") }
		say("220 test")
		log := ""
		for {
			line, err := in.ReadString('\n')
			if err != nil {
				out <- log
				return
			}
			line = strings.TrimSpace(line)
			log += line + "\n"
			switch cmd := strings.ToUpper(strings.SplitN(line, " ", 2)[0]); {
			case cmd == "EHLO" && !secure && starttls:
				say("250-test\r\n250 STARTTLS")
			case cmd == "EHLO":
				say("250-test\r\n250 AUTH PLAIN")
			case cmd == "STARTTLS":
				say("220 go")
				conn = tls.Server(conn, &tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS12})
				in, secure = bufio.NewReader(conn), true
				log += "(encrypted)\n"
			case cmd == "AUTH":
				say("235 ok")
			case cmd == "DATA":
				say("354 go")
				for {
					line, err := in.ReadString('\n')
					if err != nil || line == ".\r\n" {
						log += "(end)\n"
						break
					}
					log += line
				}
				say("250 ok")
			case cmd == "QUIT":
				say("221 bye")
				out <- log
				return
			default:
				say("250 ok")
			}
		}
	}()
	_, port, _ = net.SplitHostPort(l.Addr().String())
	return port, out
}

func TestSMTP(t *testing.T) {
	https := httptest.NewUnstartedServer(nil)
	https.StartTLS()
	defer https.Close()
	pool := x509.NewCertPool()
	pool.AddCert(https.Certificate())
	cert := https.TLS.Certificates[0]
	send := func(port string, trust *x509.CertPool) error {
		s := SMTP{Host: "127.0.0.1", Port: port, User: "u", Pass: "gizli", From: "Göyçə <portal@example.az>", TLS: &tls.Config{RootCAs: trust, MinVersion: tls.VersionTLS12}}
		return s.Send(context.Background(), Letter{Name: "reset", To: "leyla@example.az", Subject: "Yeni parol\r\nBcc: x@example.az", Text: "Salam, Ləman!\n"})
	}

	port, got := server(t, cert, true)
	if err := send(port, pool); err != nil {
		t.Fatal(err)
	}
	log := <-got
	open, secret, _ := strings.Cut(log, "(encrypted)\n")
	if strings.Contains(open, "AUTH") || strings.Contains(open, "MAIL") || !strings.Contains(secret, "RCPT TO:<leyla@example.az>") {
		t.Errorf("order of the conversation:\n%s", log)
	}
	_, data, _ := strings.Cut(secret, "DATA\n")
	data, _, _ = strings.Cut(data, "(end)")
	m, err := netmail.ReadMessage(strings.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(base64.NewDecoder(base64.StdEncoding, m.Body))
	if string(body) != "Salam, Ləman!\n" || m.Header.Get("Bcc") != "" || m.Header.Get("Content-Language") != "az" || m.Header.Get("To") != "<leyla@example.az>" || m.Header.Get("Message-Id") == "" {
		t.Errorf("%q %v", body, m.Header)
	}

	port, got = server(t, cert, false)
	if err := send(port, pool); !errors.Is(err, ErrPlain) {
		t.Errorf("without encryption: %v", err)
	}
	if log := <-got; strings.Contains(log, "AUTH") || strings.Contains(log, "MAIL") {
		t.Errorf("sent in the open:\n%s", log)
	}
	port, _ = server(t, cert, true)
	if err := send(port, x509.NewCertPool()); err == nil {
		t.Error("an unknown certificate is trusted")
	}
}
