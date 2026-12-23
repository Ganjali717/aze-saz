# shellcheck shell=bash
# ClamAV host helper for the media workers (EM 22.12/23.12, PLAN §7.1):
# scan-dir /srv/goyce-scan/<env>/{in,out} shared with media-worker (SCAN_DIR),
# systemd path unit → goyce-clamscan (one-off clamscan container, 1.5 GB),
# freshclam once a day. No clamd, no Docker socket in the worker.

ensure_pkgs jq
CLAMAV_IMAGE="clamav/clamav-debian:1.4@sha256:81a6fd83eccc2ef9b6363a5c078f201694b8795c91b28bc1c1be7679e17c3b97"

write_file /etc/goyce/clamav.env 644 <<<"# Managed by infra/server/modules/85-clamav.sh
CLAMAV_IMAGE=$CLAMAV_IMAGE" || true
for f in goyce-clamscan goyce-freshclam; do
  install_file "$INFRA_DIR/files/clamav/$f" "/usr/local/sbin/$f" 755 || true
done
units_changed=0
for u in goyce-clamscan@.path goyce-clamscan@.service goyce-freshclam.service goyce-freshclam.timer; do
  install_file "$INFRA_DIR/files/systemd/$u" "/etc/systemd/system/$u" 644 && units_changed=1
done
[[ $units_changed == 1 ]] && svc daemon-reload

# Signature database (freshclam runs as uid 1000 of the image).
if [[ "$(stat -c '%u %a' /var/lib/goyce-clamav 2>/dev/null)" != "1000 755" ]]; then
  install -d -m 755 -o 1000 -g 1000 /var/lib/goyce-clamav
  changed "/var/lib/goyce-clamav"
fi
# Scan dirs: written by the worker (uid 65532), answered by the helper (root).
for env in prod staging; do
  for d in "/srv/goyce-scan/$env" "/srv/goyce-scan/$env/in" "/srv/goyce-scan/$env/out"; do
    if [[ "$(stat -c '%u %a' "$d" 2>/dev/null)" != "65532 770" ]]; then
      install -d -m 770 -o 65532 -g 65532 "$d"
      changed "$d"
    fi
  done
  # Scanner temp (archive unpacking), root only.
  if [[ "$(stat -c '%u %a' "/srv/goyce-scan/$env/tmp" 2>/dev/null)" != "0 700" ]]; then
    install -d -m 700 -o 0 -g 0 "/srv/goyce-scan/$env/tmp"
    changed "/srv/goyce-scan/$env/tmp"
  fi
done

if is_test; then
  log "test: skipped image pull, first freshclam and units"
else
  if ! docker image inspect "$CLAMAV_IMAGE" >/dev/null 2>&1; then
    docker pull -q "$CLAMAV_IMAGE" >/dev/null || die "cannot pull $CLAMAV_IMAGE"
    changed "pulled $CLAMAV_IMAGE"
  fi
  if ! compgen -G "/var/lib/goyce-clamav/main.c[vl]d" >/dev/null; then
    log "first signature download (≈ 300 MB, a few minutes)…"
    systemctl start goyce-freshclam.service || warn "freshclam failed — scans answer error until the timer succeeds"
    changed "ClamAV signatures"
  fi
  ensure_enabled goyce-freshclam.timer
  for env in prod staging; do ensure_enabled "goyce-clamscan@$env.path"; done
fi
