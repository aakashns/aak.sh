package remote

import (
	"os/exec"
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
