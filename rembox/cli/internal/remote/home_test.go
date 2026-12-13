package remote

import (
	"fmt"
	"net"
	"os/exec"
	"runtime"
	"testing"
)

func TestProjectDirs(t *testing.T) {
	for _, tool := range []string{"bash", "jq", "zsh"} {
		if _, err := exec.LookPath(tool); err != nil {
			t.Skipf("%s not installed", tool)
		}
	}
	cmd := exec.Command("bash", "-ec", `
export HOME="$1" ZDOTDIR="$1"
source t3.sh
source zsh.sh
step() { :; }
ok() { :; }
run() { "$@"; }
fail() { exit 1; }
put() { printf '%s\n' "$3" > "$1"; }

mkdir "$HOME/work"
touch "$HOME/work/existing"
make_project_dirs
test -d "$HOME/dev"
touch "$HOME/prod/existing"
printf '#!/bin/sh\nexit 0\n' > "$HOME/bin/rembox-test"
chmod +x "$HOME/bin/rembox-test"
make_project_dirs
test -f "$HOME/work/existing"
test -f "$HOME/prod/existing"
rembox_zshenv > "$HOME/.zshenv"
zsh -c rembox-test

t3_settings
settings=$HOME/$T3_SETTINGS
jq -e '.addProjectBaseDirectory == "~/dev"' "$settings"
echo '{"addProjectBaseDirectory":"~/work","other":true}' > "$settings"
t3_settings
jq -e '.addProjectBaseDirectory == "~/dev" and .other' "$settings"
echo '{"addProjectBaseDirectory":"~/custom"}' > "$settings"
t3_settings
jq -e '.addProjectBaseDirectory == "~/custom"' "$settings"
`, "test", t.TempDir())
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}

func TestQuickTunnelCleanup(t *testing.T) {
	cmd := exec.Command("bash", "-euc", `
source cleanup.sh
# Load the generated functions without executing the daily cleanup.
eval "$(cleanup_script | sed '$d')"
test "$(quick_tunnel_origin /usr/bin/node /pkg/bin/cf tunnels quick-start http://127.0.0.1:3000)" = 127.0.0.1:3000
test "$(quick_tunnel_origin cf tunnels quick-start localhost:5173)" = localhost:5173
test "$(quick_tunnel_origin cf tunnels quick-start http://localhost:5173/app/)" = localhost:5173
test "$(quick_tunnel_origin cf tunnels quick-start http://localhost)" = localhost:80
test "$(quick_tunnel_origin cf tunnels quick-start https://localhost/ --log-level debug --allowed-mail user@example.com)" = localhost:443
test "$(quick_tunnel_origin cf --quiet tunnels quick-start --log-level info 'https://[::1]:8443/app?q=1')" = '[::1]:8443'
test "$(quick_tunnel_origin cf tunnels quick-start http://127.0.0.2:5173)" = 127.0.0.2:5173
test "$(quick_tunnel_origin cf tunnels quick-start http://LOCALHOST:5173)" = localhost:5173
test "$(quick_tunnel_origin cf tunnels quick-start http://localhost.:5173)" = localhost:5173
if quick_tunnel_origin cf tunnels quick-start http://localhost..:5173; then exit 1; fi
test "$(quick_tunnel_origin cf tunnels quick-start 'http://[0:0:0:0:0:0:0:1]:5173')" = '[::1]:5173'
test "$(quick_tunnel_origin cf tunnels quick-start 'https://[0::0001]')" = '[::1]:443'
test "$(quick_tunnel_origin cf tunnels quick-start 'http://[::ffff:127.0.0.2]:5173')" = 127.0.0.2:5173
if quick_tunnel_origin cf tunnels quick-start 'http://[::ffff:192.0.2.1]:5173'; then exit 1; fi
if quick_tunnel_origin cf tunnels quick-start 'http://[::2]:5173'; then exit 1; fi
if quick_tunnel_origin cf tunnels quick-start http://127.0.0.256:3000; then exit 1; fi
if quick_tunnel_origin cloudflared tunnel --url http://127.0.0.1:3000; then exit 1; fi
if quick_tunnel_origin cloudflared tunnel --url http://127.0.0.1:3000 run my-tunnel; then exit 1; fi
if quick_tunnel_origin cf tunnels run main; then exit 1; fi
if quick_tunnel_origin cf tunnels quick-start http://localhost.example.org:443; then exit 1; fi
if quick_tunnel_origin cf tunnels quick-start http://localhost:3000@example.org; then exit 1; fi
if quick_tunnel_origin cf tunnels quick-start; then exit 1; fi
`)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}

func TestTunnelProcesses(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("cleanup reads Linux /proc")
	}
	cmd := exec.Command("bash", "-euc", `
source cleanup.sh
eval "$(cleanup_script | sed '$d')"
cd "$1"
# Limit real pgrep discovery to our children. Simulate the Node entry point
# and keep the listener lookup isolated from the host.
pgrep() {
  if [[ $* == *" -f "* ]]; then command pgrep -P "$$" "$@"; else command pgrep "$@"; fi
}
cleanup_listener_pids() { echo "$*" > origins; }
mkfifo ready
exec 3<>ready
# Simulate cf forwarding signals to a custom-named connector. The connector
# serves the same /quicktunnel JSON as cloudflared in quick and named modes.
cat > cf <<'EOF'
python3 cloudflared-linux-arm64 &
child=$!
trap 'kill "$child"; wait "$child"; exit 0' TERM
wait "$child"
EOF
cat > cloudflared-linux-arm64 <<'EOF'
import http.server, json, os
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        assert self.path == "/quicktunnel"
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({"hostname": os.getenv("TEST_HOST", "")}).encode())
    def log_message(self, *args):
        pass
server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
os.write(3, b"ready\n")
server.serve_forever()
EOF
unset TUNNEL_NAME TEST_HOST
TEST_HOST=demo.trycloudflare.com exec -a node bash "$PWD/cf" tunnels quick-start localhost:5173/app/ &
preview=$!
TUNNEL_NAME=production exec -a node bash "$PWD/cf" tunnels quick-start http://localhost:4000 &
configured=$!
exec -a node bash "$PWD/cf" tunnels run production &
named=$!
# Same command as a preview, but config selected a named tunnel.
exec -a node bash "$PWD/cf" tunnels quick-start http://localhost:3000 &
yaml=$!
trap 'kill "$preview" "$configured" "$named" "$yaml" 2>/dev/null || true; wait' EXIT
for _ in 1 2 3 4; do read -r -t 5 <&3; done
cleanup_tunnels
test "$(cat origins)" = localhost:5173
if kill -0 "$preview" 2>/dev/null; then exit 1; fi
for pid in "$configured" "$named" "$yaml"; do kill -0 "$pid"; done
# An unavailable metrics endpoint must not authorize cleanup.
ss() { return 0; }
rm origins
if cleanup_tunnels 2> errors; then exit 1; fi
grep -q "Could not verify tunnel mode" errors
test ! -e origins
for pid in "$configured" "$named" "$yaml"; do kill -0 "$pid"; done
`, "test", t.TempDir())
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}

func TestListenerAddresses(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("uses Linux ss")
	}
	v4, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer v4.Close()
	port := v4.Addr().(*net.TCPAddr).Port
	v6, err := net.Listen("tcp6", fmt.Sprintf("[::1]:%d", port))
	if err != nil {
		t.Skipf("IPv6 listener unavailable: %v", err)
	}
	defer v6.Close()
	for _, addr := range []string{v4.Addr().String(), v6.Addr().String()} {
		cmd := exec.Command("bash", "-euc", `
source cleanup.sh
eval "$(cleanup_script | sed '$d')"
test "$(cleanup_sockets "$1" | awk '{print $4}')" = "$1"
`, "test", addr)
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("%s: %v: %s", addr, err, out)
		}
	}
}

func TestIPv4MappedListener(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("uses Linux ss")
	}
	// Go's net.Listen converts mapped addresses to native IPv4. Bind an
	// explicit dual-stack socket to exercise the address printed by ss.
	cmd := exec.Command("python3", "-I", "-c", `
import errno, socket, subprocess, sys
try:
    listener = socket.socket(socket.AF_INET6)
    listener.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
    listener.bind(("::ffff:127.0.0.1", 0))
except OSError as err:
    if err.errno in (errno.EAFNOSUPPORT, errno.EPROTONOSUPPORT, errno.ENOPROTOOPT, errno.EADDRNOTAVAIL):
        print(err)
        sys.exit(77)
    raise
with listener:
    listener.listen()
    port = listener.getsockname()[1]
    with socket.create_connection(("127.0.0.1", port), timeout=2):
        subprocess.run(["bash", "-euc", """
source cleanup.sh
eval "$(cleanup_script | sed '$d')"
listeners() { cleanup_sockets "$1:$2" | awk '{print $4}'; }
test "$(listeners 127.0.0.1 "$1")" = "[::ffff:127.0.0.1]:$1"
test "$(listeners localhost "$1")" = "[::ffff:127.0.0.1]:$1"
test -z "$(listeners 127.0.0.2 "$1")"
test -z "$(listeners '[::1]' "$1")"
""", "test", str(port)], check=True)
`)
	if out, err := cmd.CombinedOutput(); err != nil {
		if exit, ok := err.(*exec.ExitError); ok && exit.ExitCode() == 77 {
			t.Skipf("IPv4-mapped IPv6 socket unavailable: %s", out)
		}
		t.Fatalf("%v: %s", err, out)
	}
}

func TestWildcardListeners(t *testing.T) {
	cmd := exec.Command("bash", "-euc", `
source cleanup.sh
eval "$(cleanup_script | sed '$d')"
ss() {
  for addr in 0.0.0.0:5173 '[::]:5173' '*:5174' 0.0.0.0:5175; do
    echo "LISTEN 0 128 $addr *:*"
  done
}
listeners() { cleanup_sockets "$@" | awk '{print $4}'; }
test "$(listeners 127.0.0.1:5173)" = 0.0.0.0:5173
test "$(listeners '[::1]:5173')" = '[::]:5173'
test "$(listeners localhost:5173)" = "$(printf '0.0.0.0:5173\n[::]:5173')"
test "$(listeners 127.0.0.2:5174)" = '*:5174'
test "$(listeners '[::1]:5174')" = '*:5174'
`)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}

func TestOpenTunnelUpgrade(t *testing.T) {
	cmd := exec.Command("bash", "-euc", `
source cleanup.sh
eval "$(cleanup_script | sed '$d')"
export HOME="$1"
cleanup_dev_servers() { echo "$*" > "$HOME/ports"; }
cleanup_opentunnel
test ! -e "$HOME/ports"
mkdir -p "$HOME/.local/bin"
cat > "$HOME/.local/bin/opentunnel" <<'EOF'
#!/bin/bash
case "$*" in
  "route list")
    echo "demo.box.opentunnel.xyz → 127.0.0.1:5173"
    echo "api.box.opentunnel.xyz → localhost:3000" ;;
  "route remove "*) echo "$3" >> "$HOME/removed" ;;
  *) exit 1 ;;
esac
EOF
chmod +x "$HOME/.local/bin/opentunnel"
cleanup_opentunnel
test "$(cat "$HOME/removed")" = "$(printf 'demo\napi')"
test "$(cat "$HOME/ports")" = "127.0.0.1:5173 localhost:3000"
`, "test", t.TempDir())
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}
