# shellcheck shell=bash
# Shared helpers for infra/ scripts. Every helper is idempotent: it changes the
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

apt_update() {
  if [[ "$_APT_UPDATED" != 1 ]]; then
    apt-get update -q >/dev/null
    _APT_UPDATED=1
  fi
}

ensure_pkgs() {
  local p missing=()
  for p in "$@"; do
    [[ "$(dpkg-query -W -f='${Status}' "$p" 2>/dev/null)" == 'install ok installed' ]] \
      || missing+=("$p")
  done
  ((${#missing[@]})) || return 0
  apt_update
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends \
    -o Dpkg::Options::=--force-confold "${missing[@]}" >/dev/null
  changed "installed: ${missing[*]}"
}

# ensure_apt_key URL FINGERPRINT DST — downloads a repository signing key,
# refuses it unless its fingerprint matches the pinned one, stores it at DST.
ensure_apt_key() {
  local url=$1 want=${2// /} dst=$3 tmp got
  tmp=$(mktemp)
  curl -fsSL --proto '=https' --tlsv1.2 "$url" -o "$tmp" || die "cannot download $url"
  got=$(gpg --show-keys --with-colons "$tmp" 2>/dev/null | awk -F: '/^fpr:/ {print $10; exit}')
  [[ "$got" == "$want" ]] || { rm -f "$tmp"; die "key $url: fingerprint $got, expected $want"; }
  local rc=0
  install_file "$tmp" "$dst" 644 || rc=$?
  rm -f "$tmp"
  [[ $rc == 0 ]] && _APT_UPDATED=0   # new key/source → refresh lists
  return "$rc"
}

ensure_apt_source() {   # DST <<<deb822 content
  if write_file "$1" 644; then _APT_UPDATED=0; return 0; fi
  return 1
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
