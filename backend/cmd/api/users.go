package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"os"
	"strings"

	"golang.org/x/term"

	"github.com/Ganjali717/aze-saz/backend/internal/auth"
	"github.com/Ganjali717/aze-saz/backend/internal/cms"
	"github.com/Ganjali717/aze-saz/backend/internal/config"
	"github.com/Ganjali717/aze-saz/backend/internal/store/postgres"
)

const userUsage = `usage:
  api user create --email EMAIL --role super_admin|science_editor|content_editor|media_archivist
  api user set-password --email EMAIL
  api user reset-totp --email EMAIL
  api user list

The password is typed twice without echo; nothing is read from arguments or
the environment. The TOTP secret is shown once, for Aegis or Google
Authenticator ("enter a setup key"), and is not stored in plain text.`

// TOTPIssuer is the name authenticator apps show.
const TOTPIssuer = "Göyçə Aşıq Məktəbi CMS"

// stdinLines is shared by every readPassword call: a reader per call would
// buffer the second line (the repeat) and lose it when input is piped.
var stdinLines = bufio.NewReader(os.Stdin)

// readPassword reads a password without echo. When stdin is not a terminal
// (scripts, tests) it reads one line.
var readPassword = func(prompt string) (string, error) {
	fmt.Fprint(os.Stderr, prompt)
	fd := int(os.Stdin.Fd()) // #nosec G115 -- a file descriptor fits in int
	if term.IsTerminal(fd) {
		b, err := term.ReadPassword(fd)
		fmt.Fprintln(os.Stderr)
		return string(b), err
	}
	line, err := stdinLines.ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return "", err
	}
	return strings.TrimRight(line, "\r\n"), nil
}

// out is where the one-time TOTP secret is printed (stdout, not the log).
var out io.Writer = os.Stdout

func userCmd(ctx context.Context, cfg config.Config, logger *slog.Logger, args []string) error {
	if len(args) == 0 {
		return errors.New(userUsage)
	}
	if cfg.DatabaseURL == "" {
		return errors.New("user: DATABASE_URL is not set")
	}
	keys, err := auth.ParseKeys(cfg.AuthKey)
	if err != nil {
		return fmt.Errorf("user: %w", err)
	}
	fs := flag.NewFlagSet("user "+args[0], flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	email := fs.String("email", "", "")
	role := fs.String("role", "", "")
	if err := fs.Parse(args[1:]); err != nil || fs.NArg() > 0 {
		return errors.New(userUsage)
	}
	pool, err := postgres.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	repo := postgres.NewCMS(pool)
	svc := cms.NewService(repo, nil, nil, keys, logger)

	switch args[0] {
	case "create":
		if *email == "" || *role == "" {
			return errors.New(userUsage)
		}
		pw, err := askNewPassword()
		if err != nil {
			return err
		}
		secret, err := svc.CreateUser(ctx, nil, strings.TrimSpace(*email), pw, cms.Role(*role))
		if err != nil {
			return fmt.Errorf("user create: %w", err)
		}
		logger.Info("editor created", "role", *role)
		showSecret(*email, secret)
		return nil
	case "set-password":
		if *email == "" {
			return errors.New(userUsage)
		}
		pw, err := askNewPassword()
		if err != nil {
			return err
		}
		hash, err := auth.HashPassword(pw)
		if err != nil {
			return err
		}
		if err := repo.SetPassword(ctx, *email, hash); err != nil {
			return fmt.Errorf("user set-password: %w", err)
		}
		u, err := repo.UserByEmail(ctx, *email)
		if err == nil {
			_ = repo.DeleteUserSessions(ctx, u.ID)
			_ = repo.Audit(ctx, cms.AuditEntry{ActorEmail: "cli", Action: "password_reset", EntityKind: "user", EntityID: u.ID})
		}
		logger.Info("password changed, sessions ended")
		return nil
	case "reset-totp":
		if *email == "" {
			return errors.New(userUsage)
		}
		sealed, plain, err := svc.NewUserSecret()
		if err != nil {
			return err
		}
		if err := repo.SetTOTP(ctx, *email, sealed); err != nil {
			return fmt.Errorf("user reset-totp: %w", err)
		}
		if u, err := repo.UserByEmail(ctx, *email); err == nil {
			_ = repo.DeleteUserSessions(ctx, u.ID)
			_ = repo.Audit(ctx, cms.AuditEntry{ActorEmail: "cli", Action: "totp_reset", EntityKind: "user", EntityID: u.ID})
		}
		showSecret(*email, plain)
		return nil
	case "list":
		users, err := repo.ListUsers(ctx)
		if err != nil {
			return err
		}
		for _, u := range users {
			_, _ = fmt.Fprintf(out, "%-36s %-32s %-16s active=%t\n", u.ID, u.Email, u.Role, u.Active)
		}
		return nil
	default:
		return errors.New(userUsage)
	}
}

func askNewPassword() (string, error) {
	pw, err := readPassword(fmt.Sprintf("New password (%d+ characters): ", auth.MinPasswordLen))
	if err != nil {
		return "", err
	}
	if err := auth.CheckPasswordPolicy(pw); err != nil {
		return "", err
	}
	again, err := readPassword("Repeat password: ")
	if err != nil {
		return "", err
	}
	if again != pw {
		return "", errors.New("passwords do not match")
	}
	return pw, nil
}

func showSecret(email string, secret []byte) {
	_, _ = fmt.Fprintf(out, `
Two-factor setup for %s — shown only once:

  Setup key:  %s
  Link:       %s

In Aegis or Google Authenticator choose "Enter a setup key" (time-based),
paste the key, then sign in at /cms/login with the 6-digit code.
`, email, auth.SecretString(secret), auth.OTPAuthURI(TOTPIssuer, email, secret))
}
