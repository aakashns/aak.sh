package remote

import (
	"os/exec"
	"testing"
)

func TestCaddyCloudflare(t *testing.T) {
	for _, tool := range []string{"bash", "dpkg", "dpkg-divert", "update-alternatives"} {
		if _, err := exec.LookPath(tool); err != nil {
			t.Skipf("%s not installed", tool)
		}
	}
	cmd := exec.Command("bash", "-ec", `
source lib.sh
source caddy.sh
export root=$1
CADDY_BIN=$root/caddy
mkdir "$root"/{dpkg,alternatives,links}
dpkg-divert() { command dpkg-divert --admindir "$root/dpkg" "$@"; }
update-alternatives() {
  command update-alternatives --admindir "$root/alternatives" --altdir "$root/links" --log "$root/log" "$@"
}
systemctl() { echo "$*" >>"$root/restarts"; }

cat >"$CADDY_BIN" <<'SH'
#!/bin/bash
version=v2.10.0
plugin=no
case $1 in
version) echo "$version hash" ;;
list-modules) if [[ $plugin == yes ]]; then echo dns.providers.cloudflare; fi ;;
add-package|upgrade)
  echo "$*" >>"$root/downloads"
  [[ -f $root/online ]] || exit 1
  sed -i "s/^plugin=no/plugin=yes/; s/^version=.*/version=$(cat "$root/online")/" "$0"
  ;;
esac
SH
chmod +x "$CADDY_BIN"

setup_caddy_cloudflare
[[ $CHECK_MARK == warn && ! -e $root/restarts && ! -e $CADDY_BIN.default ]]
echo v2.10.0 >"$root/online"
setup_caddy_cloudflare
setup_caddy_cloudflare
[[ $CADDY_BIN -ef $CADDY_BIN.rembox ]]
[[ $(cat "$root/restarts") == "try-restart caddy.service" ]]
[[ $(wc -l <"$root/downloads") == 2 ]]
grep -Fx 'add-package github.com/caddy-dns/cloudflare' "$root/downloads"

sed -i 's/^version=.*/version=v2.11.0/' "$CADDY_BIN.default"
echo v2.11.0 >"$root/online"
setup_caddy_cloudflare
[[ $("$CADDY_BIN" version) == "v2.11.0 hash" ]]
[[ $(tail -1 "$root/downloads") == upgrade ]]
[[ $(wc -l <"$root/restarts") == 2 ]]
`, "test", t.TempDir())
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}
