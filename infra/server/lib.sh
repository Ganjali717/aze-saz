# shellcheck shell=bash
# Shared helpers for infra/server scripts (Rocky Linux 10 / RHEL family). Every helper is idempotent: it changes the
# system only when the current state differs from the desired one, and records
# each change via `changed`, so a second run must report changed=0.

set -euo pipefail

GOYCE_TEST="${GOYCE_TEST:-0}"   # 1 = running inside a test container (no systemd, no kernel)
CHANGED=0
_APT_UPDATED=0

log()  { printf '[%s] %s\n' "${MODULE:-main}" "$*"; }
warn() { printf '[%s] WARNING: %s\n' "${MODULE:-main}" "$*" >&2; }
die()  { printf '[%s] ERROR: %s\n' "${MODULE:-main}" "$*" >&2; exit 1; }
changed() { CHANGED=$((CHANGED + 1)); log "changed: $*"; }
is_test() { [[ "$GOYCE_TEST" == 1 ]]; }

# install_file SRC DST MODE [OWNER:GROUP]
# Returns 0 when the file was written, 1 when it was already up to date.
# Always call it in a condition: `if install_file ...; then reload; fi`.
install_file() {
  local src=$1 dst=$2 mode=$3 own=${4:-root:root}
  if [[ -f "$dst" ]] && cmp -s "$src" "$dst" \
     && [[ "$(stat -c '%a %U:%G' "$dst")" == "$mode $own" ]]; then
    return 1
  fi
  # Explicit `|| die`: callers use this inside `if`, where `set -e` is off.
  install -D -m "$mode" -o "${own%%:*}" -g "${own##*:}" "$src" "$dst" || die "cannot write $dst"
  changed "$dst"
}

# write_file DST MODE [OWNER:GROUP] <<<content — same contract as install_file.
write_file() {
  local dst=$1 mode=$2 own=${3:-root:root} tmp rc=0
  tmp=$(mktemp)
  cat > "$tmp" || die "cannot buffer $dst"
  install_file "$tmp" "$dst" "$mode" "$own" || rc=$?
  rm -f "$tmp"
  return "$rc"
}

# render_template SRC — replaces @VAR@ placeholders with values of the
# same-named shell variables. Prints the result.
render_template() {
  local out var
  out=$(cat "$1")
  for var in $(grep -o '@[A-Z_]*@' "$1" | sort -u | tr -d '@'); do
    [[ -n "${!var+x}" ]] || die "template $1 needs \$$var"
    out=${out//@$var@/${!var}}
  done
  printf '%s\n' "$out"
}

# --- Packages (dnf / rpm, RHEL family: Rocky Linux 10) ----------------------------
_DNF_REFRESH=0   # set to 1 after a repo is added, so the next install refreshes metadata

ensure_pkgs() {
  local p missing=()
  for p in "$@"; do
    rpm -q --quiet "$p" 2>/dev/null || missing+=("$p")
  done
  ((${#missing[@]})) || return 0
  local refresh=()
  [[ "$_DNF_REFRESH" == 1 ]] && refresh=(--refresh) && _DNF_REFRESH=0
  dnf -y -q "${refresh[@]}" install "${missing[@]}" >/dev/null || die "dnf install failed: ${missing[*]}"
  changed "installed: ${missing[*]}"
}

# ensure_rpm_key URL DST FPR [FPR...] — downloads a repository signing key file,
# refuses it unless the set of fingerprints in it equals the pinned set exactly,
# and stores it at DST (repo files point to DST via gpgkey=file://).
ensure_rpm_key() {
  local url=$1 dst=$2; shift 2
  local tmp got want
  tmp=$(mktemp)
  curl -fsSL --proto '=https' --tlsv1.2 "$url" -o "$tmp" || die "cannot download $url"
  got=$(gpg --show-keys --with-colons "$tmp" 2>/dev/null | awk -F: '/^fpr:/ {print $10}' | sort -u | tr '\n' ' ')
  want=$(printf '%s\n' "${@// /}" | sort -u | tr '\n' ' ')
  [[ "$got" == "$want" ]] || { rm -f "$tmp"; die "key $url: fingerprints [$got], expected [$want]"; }
  local rc=0
  install_file "$tmp" "$dst" 644 || rc=$?
  rm -f "$tmp"
  [[ $rc == 0 ]] && _DNF_REFRESH=1
  return "$rc"
}

ensure_repo() {   # DST <<<.repo content
  if write_file "$1" 644; then _DNF_REFRESH=1; return 0; fi
  return 1
}

# SELinux helpers: no-ops where SELinux is not active (test containers).
selinux_active() { command -v selinuxenabled >/dev/null && selinuxenabled; }

# firewalld: talk to the daemon when it runs, edit the permanent config offline otherwise.
fwcmd() {
  if ! is_test && systemctl is-active -q firewalld 2>/dev/null; then
    case "$1" in
      # Stand-alone options: no --permanent (set-default-zone is persistent anyway).
      --get-default-zone|--set-default-zone=*) firewall-cmd "$@" ;;
      *) firewall-cmd --permanent "$@" ;;
    esac
  else
    # firewall-offline-cmd treats --remove-service as a lokkit option that cannot be
    # combined with --zone; its zone-aware spelling is --remove-service-from-zone.
    firewall-offline-cmd "${@/#--remove-service=/--remove-service-from-zone=}"
  fi
}

# systemctl wrappers; in test mode they only log.
svc() {
  if is_test; then log "test: skipped systemctl $*"; return 0; fi
  systemctl "$@"
}

ensure_enabled() {   # UNIT — enable and start if it is not enabled yet
  if is_test; then log "test: skipped enabling $1"; return 0; fi
  if ! systemctl is-enabled -q "$1" 2>/dev/null || ! systemctl is-active -q "$1"; then
    systemctl enable --now "$1" >/dev/null 2>&1
    changed "service enabled: $1"
  fi
}

ensure_group_member() {   # USER GROUP
  if ! grep -qx -- "$2" <<<"$(id -nG "$1" | tr ' ' '\n')"; then
    usermod -aG "$2" "$1"
    changed "$1 added to group $2"
  fi
}
