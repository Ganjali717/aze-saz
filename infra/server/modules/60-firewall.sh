# shellcheck shell=bash
# firewalld (host layer; the outer layer is Hetzner Firewall — PLAN §4.3, §8.1).
#   zone public  — default; NO services, NO ports; ssh only while SSH_PUBLIC=1
#   zone trusted — interface tailscale0 (admin and CI SSH over the tailnet)
#   ICMP         — allowed (firewalld default; Hetzner Firewall allows ICMP too)
# Web traffic arrives through Cloudflare Tunnel (outbound), so 80/443 stay closed.
# Containers publish on 127.0.0.1 only (daemon.json "ip").

ensure_pkgs firewalld
ensure_enabled firewalld

fw_changed=0
fw() { fwcmd "$@" >/dev/null; fw_changed=1; }

if [[ "$SSH_PUBLIC" == 1 ]]; then
  want_services=(ssh)
else
  want_services=()
  # Lockout guard: close public SSH only when tailnet SSH provably works.
  if ! is_test; then
    [[ "$TAILSCALE_ENABLE" == 1 ]] || die "SSH_PUBLIC=0 needs TAILSCALE_ENABLE=1"
    tailscale status >/dev/null 2>&1 || die "SSH_PUBLIC=0 but tailscale is not up — refusing (lockout)"
    # Proof: an established SSH session from a Tailscale address
    # (100.64.0.0/10 or fd7a:115c:a1e0::/48). SSH_CONNECTION is useless here: sudo drops it.
    ts_sessions=$(ss -Htn state established '( sport = :22 )' | awk '{print $4}' \
      | grep -cE '^(100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.|\[fd7a:115c:a1e0:)' || true)
    if [[ "$ts_sessions" == 0 ]]; then
      die "SSH_PUBLIC=0 but no SSH session over Tailscale is open — connect via the tailnet first (lockout guard)"
    fi
  fi
fi

if [[ "$(fwcmd --get-default-zone)" != public ]]; then
  fw --set-default-zone=public; changed "firewalld default zone public"
fi

# Services in zone public: exactly want_services.
read -r -a have_services <<<"$(fwcmd --zone=public --list-services)"
for svc_name in "${have_services[@]}"; do
  if [[ " ${want_services[*]} " != *" $svc_name "* ]]; then
    fw --zone=public --remove-service="$svc_name"; changed "firewalld public: -service $svc_name"
  fi
done
for svc_name in "${want_services[@]}"; do
  if [[ " ${have_services[*]} " != *" $svc_name "* ]]; then
    fw --zone=public --add-service="$svc_name"; changed "firewalld public: +service $svc_name"
  fi
done

# No open ports in zone public, ever.
read -r -a have_ports <<<"$(fwcmd --zone=public --list-ports)"
for port in "${have_ports[@]}"; do
  fw --zone=public --remove-port="$port"; changed "firewalld public: -port $port"
done

# Tailnet interface is trusted.
if [[ "$TAILSCALE_ENABLE" == 1 ]] && [[ " $(fwcmd --zone=trusted --list-interfaces) " != *" tailscale0 "* ]]; then
  fw --zone=trusted --add-interface=tailscale0; changed "firewalld trusted: +tailscale0"
fi

if [[ $fw_changed == 1 ]] && ! is_test; then
  firewall-cmd --reload >/dev/null
fi
