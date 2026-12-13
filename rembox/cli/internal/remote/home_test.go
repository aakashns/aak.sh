package remote

import (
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
test "$(quick_tunnel_port /usr/bin/node /pkg/bin/cf tunnels quick-start http://127.0.0.1:3000)" = 3000
test "$(quick_tunnel_port cf tunnels quick-start localhost:5173)" = 5173
test "$(quick_tunnel_port cf tunnels quick-start http://localhost:5173/app/)" = 5173
test "$(quick_tunnel_port cf tunnels quick-start http://localhost)" = 80
test "$(quick_tunnel_port cf tunnels quick-start https://localhost/ --log-level debug --allowed-mail user@example.com)" = 443
test "$(quick_tunnel_port cf --quiet tunnels quick-start --log-level info 'https://[::1]:8443/app?q=1')" = 8443
if quick_tunnel_port cloudflared tunnel --url http://127.0.0.1:3000; then exit 1; fi
if quick_tunnel_port cloudflared tunnel --url http://127.0.0.1:3000 run my-tunnel; then exit 1; fi
if quick_tunnel_port cf tunnels run main; then exit 1; fi
if quick_tunnel_port cf tunnels quick-start http://localhost.example.org:443; then exit 1; fi
if quick_tunnel_port cf tunnels quick-start http://localhost:3000@example.org; then exit 1; fi
if quick_tunnel_port cf tunnels quick-start; then exit 1; fi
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
pgrep() { command pgrep -P "$$" "$@"; }
cleanup_listener_pids() { echo "$*" > ports; }
mkfifo ready hold
exec 3<>ready
echo 'echo ready >&3; read -r -t 30 line <>hold' > cf
cp cf cloudflared
unset TUNNEL_NAME
exec -a node bash "$PWD/cf" tunnels quick-start localhost:5173/app/ &
preview=$!
TUNNEL_NAME=production exec -a node bash "$PWD/cf" tunnels quick-start http://localhost:4000 &
configured=$!
exec -a node bash "$PWD/cf" tunnels run production &
named=$!
TUNNEL_NAME=production bash cloudflared tunnel --url http://127.0.0.1:3000 &
standalone=$!
trap 'kill "$preview" "$configured" "$named" "$standalone" 2>/dev/null || true; wait' EXIT
for _ in 1 2 3 4; do read -r -t 5 <&3; done
cleanup_tunnels
test "$(cat ports)" = 5173
if kill -0 "$preview" 2>/dev/null; then exit 1; fi
for pid in "$configured" "$named" "$standalone"; do kill -0 "$pid"; done
`, "test", t.TempDir())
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
test "$(cat "$HOME/ports")" = "5173 3000"
`, "test", t.TempDir())
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}
