# cleanup.sh: keeps the server from running out of CPU, memory or disk. A
# systemd timer of your user's runs rembox's cleanup every day at 4 AM, your
# Mac's time: it closes cf previews and legacy OpenTunnel routes, stops their
# dev servers, Playwright's browsers and every container, and prunes caches.
# T3 Code deletes old worktrees and logs
# (see t3_settings), apt its downloads and unused packages (see
# setup_auto_upgrades), and journald keeps its logs under JOURNAL_MAX.

CLEANUP_SCRIPT=.config/rembox/cleanup.sh # in your home folder
CLEANUP_UNITS=.config/systemd/user       # in your home folder: rembox-cleanup.service and .timer
CLEANUP_TIME=04:00

JOURNAL_CONF=/etc/systemd/journald.conf.d/50-rembox.conf
JOURNAL_MAX=500M

# limit_journal: keeps the system journal under JOURNAL_MAX, instead of
# journald's default of a tenth of the disk, up to 4 GiB. Runs as root.
limit_journal() {
  step "Keep the system journal under $JOURNAL_MAX"
  local content
  content=$(
    echo "# Written by rembox setup."
    echo "[Journal]"
    echo "SystemMaxUse=$JOURNAL_MAX"
  )
  if ! same "$JOURNAL_CONF" "$content"; then
    [[ -d ${JOURNAL_CONF%/*} ]] || run mkdir -p "${JOURNAL_CONF%/*}"
    put "$JOURNAL_CONF" 644 "$content"
    run systemctl restart systemd-journald
  fi
  ok "The system journal keeps up to $JOURNAL_MAX of logs."
}

# setup_cleanup TIMEZONE: writes rembox's cleanup and the systemd units that
# run it every day at CLEANUP_TIME in TIMEZONE, your Mac's, like Asia/Kolkata,
# or the server's, if it's empty or systemd doesn't know it. Runs as your user,
# whose services keep running when you aren't logged in (see enable_linger).
setup_cleanup() {
  step "Clean up the server every day at 4 AM"
  ((EUID != 0)) || fail "Run this as your user, not root."
  local tz=$1 when="*-*-* $CLEANUP_TIME:00" units=$HOME/$CLEANUP_UNITS changed=no content
  if [[ -n $tz ]] && systemd-analyze calendar "$when $tz" &>/dev/null; then
    when+=" $tz"
  else
    tz=$(timedatectl show --property=Timezone --value 2>/dev/null || echo "the server's time zone")
  fi

  content=$(cleanup_script)
  if ! same "$HOME/$CLEANUP_SCRIPT" "$content"; then
    [[ -d $HOME/${CLEANUP_SCRIPT%/*} ]] || run mkdir -p "$HOME/${CLEANUP_SCRIPT%/*}"
    put "$HOME/$CLEANUP_SCRIPT" 755 "$content" bash -n
  fi
  [[ -d $units ]] || run mkdir -p "$units"
  content=$(
    echo "# Written by rembox setup, which rewrites it."
    echo "[Unit]"
    echo "Description=rembox's daily cleanup of tunnels, dev servers, containers and caches"
    echo
    echo "[Service]"
    echo "Type=oneshot"
    echo "ExecStart=/bin/bash %h/$CLEANUP_SCRIPT"
  )
  if ! same "$units/rembox-cleanup.service" "$content"; then
    put "$units/rembox-cleanup.service" 644 "$content"
    changed=yes
  fi
  # Persistent: if the server was off at CLEANUP_TIME, it runs once it's on.
  content=$(
    echo "# Written by rembox setup, which rewrites it."
    echo "[Unit]"
    echo "Description=Run rembox's cleanup every day"
    echo
    echo "[Timer]"
    echo "OnCalendar=$when"
    echo "Persistent=true"
    echo
    echo "[Install]"
    echo "WantedBy=timers.target"
  )
  if ! same "$units/rembox-cleanup.timer" "$content"; then
    put "$units/rembox-cleanup.timer" 644 "$content"
    changed=yes
  fi
  if [[ $changed == yes ]] || ! systemctl --user is-enabled --quiet rembox-cleanup.timer ||
    ! systemctl --user is-active --quiet rembox-cleanup.timer; then
    if ! { run systemctl --user daemon-reload && run systemctl --user enable rembox-cleanup.timer &&
      run systemctl --user restart rembox-cleanup.timer; }; then
      warn "systemd couldn't start the cleanup's timer, as it says above. Run rembox setup again later."
      checklist warn "No daily cleanup"
      return
    fi
  fi
  ok "Every day at 4 AM ($tz), rembox closes cf previews and any legacy OpenTunnel routes, stops their dev servers, Playwright's browsers and containers, and prunes caches. To run it now: systemctl --user start rembox-cleanup"
  checklist ok "Cleans up daily at 4 AM ($tz)"
}

# cleanup_script: prints rembox's cleanup, a script of the cleanup_ functions
# below, which run on their own, without lib.sh. Their output goes to the
# journal: journalctl --user -u rembox-cleanup
cleanup_script() {
  echo '#!/bin/bash'
  echo "# rembox's daily cleanup. Written by rembox setup, which rewrites it."
  echo '# rembox-cleanup.timer runs it. To run it now: systemctl --user start rembox-cleanup'
  echo 'set -uo pipefail'
  declare -f cleanup_all cleanup_tunnels quick_tunnel_origin is_quick_tunnel cleanup_opentunnel \
    cleanup_dev_servers cleanup_sockets cleanup_listener_pids cleanup_playwright cleanup_stop \
    cleanup_containers cleanup_caches
  # shellcheck disable=SC2016 # "$@" is the script's
  echo 'cleanup_all "$@"'
}

# cleanup_all: runs each part of the cleanup, carrying on if one fails, and
# fails if any did, saying which.
cleanup_all() {
  local part status=0
  for part in cleanup_tunnels cleanup_opentunnel cleanup_containers cleanup_playwright cleanup_caches; do
    if ! "$part"; then
      echo "$part failed" >&2
      status=1
    fi
  done
  return "$status"
}

# Track the cf command that owns the preview. cf forwards SIGTERM to its
# connector, whose name and arguments can also be used by production tunnels.
# Only accept a local origin as the positional argument to tunnels quick-start.
quick_tunnel_origin() {
  local expected
  (($#)) || return 1
  [[ ${1##*/} != node ]] || shift
  [[ $# -ge 4 && ${1##*/} == cf ]] || return 1
  shift
  # Strip options before each positional argument, including global cf flags.
  for expected in tunnels quick-start url; do
    while [[ ${1-} == -* ]]; do
      case $1 in
        -q|--quiet|--*=*) shift ;;
        -z|--zone|--profile|-m|--mode|--persist-to|--allowed-mail|--log-level) shift 2 || return 1 ;;
        *) return 1 ;;
      esac
    done
    [[ $expected != url ]] || break
    [[ ${1-} == "$expected" ]] || return 1
    shift
  done
  [[ ${1-} ]] || return 1
  # Use the system Python's URL and IP parsers to normalize loopback
  # literals without resolving hostnames. Keep the supplied URL off argv.
  printf '%s' "$1" | python3 -I -c '
import ipaddress, sys
from urllib.parse import urlsplit

raw = sys.stdin.read()
try:
    url = urlsplit(raw if raw.lower().startswith(("http://", "https://")) else "http://" + raw)
    host = url.hostname
    if not host or "%" in host or url.port == 0:
        sys.exit(1)
    if host == "localhost.":
        host = "localhost"
    elif host != "localhost":
        ip = ipaddress.ip_address(host)
        if ip.version == 6 and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        if not ip.is_loopback:
            sys.exit(1)
        host = f"[{ip}]" if ip.version == 6 else str(ip)
    port = url.port or (443 if url.scheme == "https" else 80)
    print(f"{host}:{port}")
except ValueError:
    sys.exit(1)
'
}

# The same cf command can start a named tunnel via cloudflared's environment
# or YAML config. Its local metrics endpoint reports an empty hostname in
# that case. Only query sockets owned by cf's children, never the origin.
is_quick_tunnel() {
  local child addr hostname
  while read -r child; do
    while read -r addr; do
      case $addr in
        127.*:*|'[::1]:'*) ;;
        '0.0.0.0:'*|'*:'*) addr=127.0.0.1:${addr##*:} ;;
        '[::]:'*) addr="[::1]:${addr##*:}" ;;
        *) continue ;;
      esac
      if hostname=$(curl -q -gfs --noproxy '*' --max-time 2 "http://$addr/quicktunnel" |
        jq -er '.hostname | strings' 2>/dev/null); then
        [[ -n $hostname ]] || return 1
        return 0
      fi
    done < <(ss -Htlnp | awk -v pid="$child" 'index($0, "pid=" pid ",") { print $4 }')
  done < <(pgrep -u "$(id -u)" -P "$1")
  return 2
}

cleanup_tunnels() {
  local pid origin args=() tunnels=() origins=() status=0
  while read -r pid; do
    mapfile -d '' -t args 2>/dev/null <"/proc/$pid/cmdline" || continue
    origin=$(quick_tunnel_origin "${args[@]}") || continue
    if is_quick_tunnel "$pid"; then
      tunnels+=("$pid")
      origins+=("$origin")
    elif [[ $? == 2 ]]; then
      echo "Could not verify tunnel mode for cf PID $pid. Leaving it running." >&2
      status=1
    fi
  done < <(pgrep -u "$(id -u)" -f 'tunnels .*quick-start ')
  ((${#origins[@]} > 0)) || return "$status"
  cleanup_stop "${tunnels[@]}"
  cleanup_dev_servers "${origins[@]}" || status=1
  return "$status"
}

# Earlier releases installed OpenTunnel. Keep closing those routes on upgrade.
cleanup_opentunnel() {
  local bin=$HOME/.local/bin/opentunnel routes name target origins=() status=0
  [[ -x $bin ]] || return 0
  routes=$("$bin" route list) || return 1
  while read -r name target; do
    "$bin" route remove "$name" || status=1
    if [[ $target =~ ^(127\.0\.0\.1|localhost|\[::1\]):([0-9]+)$ ]]; then
      origins+=("$target")
    fi
  done < <(awk '$2 == "→" { sub(/\..*/, "", $1); print $1, $3 }' <<<"$routes")
  ((${#origins[@]} == 0)) || cleanup_dev_servers "${origins[@]}" || status=1
  return "$status"
}

# Give dev servers that restart their listeners three tries to stop.
cleanup_dev_servers() {
  local pids
  for _ in 1 2 3; do
    mapfile -t pids < <(cleanup_listener_pids "$@")
    ((${#pids[@]} > 0)) || return 0
    ps -o pid=,comm= -p "${pids[*]}" | sed 's/^ */Stopping /'
    cleanup_stop "${pids[@]}"
  done
  mapfile -t pids < <(cleanup_listener_pids "$@")
  ((${#pids[@]} == 0))
}

# Match the origin address as well as the port. localhost may use either
# loopback family, while an explicit IP targets just that address.
cleanup_sockets() {
  # ss prints 0.0.0.0 for IPv4, [::] for IPv6-only and * for dual stack.
  local origin port addresses=()
  for origin; do
    port=${origin##*:}
    addresses+=("*:$port")
    if [[ $origin == localhost:* ]]; then
      addresses+=("127.0.0.1:$port" "[::1]:$port" "0.0.0.0:$port" "[::]:$port")
    elif [[ $origin == "[::1]:"* ]]; then
      addresses+=("$origin" "[::]:$port")
    else
      addresses+=("$origin" "0.0.0.0:$port")
    fi
  done
  ss -Htlnp | awk -v addresses="${addresses[*]}" '
    BEGIN { n = split(addresses, a); for (i = 1; i <= n; i++) wanted[a[i]] = 1 }
    # Linux displays IPv4 listeners on AF_INET6 sockets as [::ffff:a.b.c.d].
    {
      addr = $4
      if (sub(/^\[::ffff:/, "", addr)) sub(/\]/, "", addr)
      if (addr in wanted) print
    }
  '
}

# Skip services like T3 Code's, and T3 Code's own tools in ~/.t3.
cleanup_listener_pids() {
  local pid cgroup exe
  for pid in $(cleanup_sockets "$@" | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -un); do
    cgroup=$(cut -d: -f3- "/proc/$pid/cgroup" 2>/dev/null) || continue
    exe=$(readlink "/proc/$pid/exe" 2>/dev/null) || continue
    [[ $cgroup == *.service || $exe == "$HOME/.t3/"* ]] || echo "$pid"
  done
}

# cleanup_playwright: stops the browsers Playwright runs, from
# ~/.cache/ms-playwright, which tests can leave running.
cleanup_playwright() {
  local pid exe pids=()
  for pid in $(pgrep -u "$(id -u)"); do
    exe=$(readlink "/proc/$pid/exe" 2>/dev/null) || continue
    [[ $exe != "$HOME/.cache/ms-playwright/"* ]] || pids+=("$pid")
  done
  ((${#pids[@]} == 0)) || cleanup_stop "${pids[@]}"
}

# cleanup_stop PID...: asks the processes to stop, then, after 10 seconds,
# kills the ones still running.
cleanup_stop() {
  local pid running=("$@")
  kill -TERM "$@" 2>/dev/null
  for _ in {1..10}; do
    sleep 1
    running=()
    for pid; do
      ! kill -0 "$pid" 2>/dev/null || running+=("$pid")
    done
    ((${#running[@]} > 0)) || return 0
  done
  kill -KILL "${running[@]}" 2>/dev/null
  return 0
}

# cleanup_containers: stops your Podman containers, then removes stopped
# containers, with what they hold, images no tag points to, unused networks and
# the build cache. Volumes and tagged images stay.
cleanup_containers() {
  command -v podman >/dev/null || return 0
  podman stop --all --time 10 && podman system prune --force
}

# cleanup_caches: removes what uv's cache holds that nothing uses.
cleanup_caches() {
  [[ ! -x $HOME/.local/bin/uv ]] || "$HOME/.local/bin/uv" cache prune
}
