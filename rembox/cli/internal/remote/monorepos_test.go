package remote

import (
	"os/exec"
	"testing"
)

func TestMonorepos(t *testing.T) {
	for _, tool := range []string{"bash", "git", "jq"} {
		if _, err := exec.LookPath(tool); err != nil {
			t.Skipf("%s not installed", tool)
		}
	}
	// Only gh and the interactive answer are simulated. Git uses local bare
	// repos, including for the initial push and subsequent fetches.
	cmd := exec.Command("bash", "-ec", `
export HOME="$1" GIT_CONFIG_NOSYSTEM=1 GIT_ALLOW_PROTOCOL=file
source lib.sh
source t3.sh
source monorepos.sh
cd "$HOME"
mkdir github
make_project_dirs
git config --global url."file://$HOME/github/".insteadOf https://github.com/ada/
git config --global user.name 'Ada Example'
git config --global user.email 'personal@example.com'
gh() {
  echo "$*" >> "$HOME/requests"
  test "$GH_HOST" = github.com || return 1
  case "$*" in
    "repo create ada/open-source --public"|"repo create ada/closed-source --private")
      git init --bare -b main "$HOME/github/${3#ada/}.git" || return 1
      echo "${4#--}" > "$HOME/github/${3#ada/}.visibility" ;;
    "api repos/ada/"*)
      local name=${2#repos/ada/}
      if [[ ! -f $HOME/github/$name.visibility ]]; then
        echo '{"status":"404"}'
        return 1
      fi
      printf '{"full_name":"ada/%s","visibility":"%s"}\n' "$name" "$(cat "$HOME/github/$name.visibility")" ;;
    *) return 1 ;;
  esac
}

confirm() { echo asked >> prompts; return 1; }
setup_monorepos ''
test ! -e prompts
setup_monorepos ada
test "$CHECK_MARK" = skip
checklist_send
test ! -e requests
confirm() { test "${2:-no}" = no; }
setup_monorepos ada
for name in open-source closed-source; do
  test "$(git -C dev/$name branch --show-current)" = main
  test "$(git -C prod/$name branch --show-current)" = main
  test "$(git -C prod/$name config remote.origin.fetch)" = '+refs/heads/main:refs/remotes/origin/main'
  test "$(git -C dev/$name config remote.origin.fetch)" = '+refs/heads/*:refs/remotes/origin/*'
  test "$(git -C dev/$name ls-files)" = AGENTS.md
  test "$(git -C dev/$name log -1 --format=%ae)" = ada@users.noreply.github.com
  cmp "dev/$name/AGENTS.md" "prod/$name/AGENTS.md"
  grep -Fx -- '- Keep each project in its own top-level directory.' "dev/$name/AGENTS.md"
done
grep -Fx -- '- This is a public monorepo. Anyone can read its contents.' dev/open-source/AGENTS.md
grep -Fx -- '- This is a private monorepo. Keep its contents private.' dev/closed-source/AGENTS.md

# Restore a missing clone, leaving a dirty dev branch and an older deployment alone.
deployed=$(git -C prod/open-source rev-parse HEAD)
echo custom > dev/open-source/AGENTS.md
git -C dev/open-source commit -am 'Customize instructions'
git -C dev/open-source push origin main
git -C dev/open-source switch -c feature
echo unfinished >> dev/open-source/AGENTS.md
mv prod/closed-source old
setup_monorepos ada
test "$(grep -c '^repo create' requests)" = 2
test "$(git -C dev/open-source branch --show-current)" = feature
grep -Fx unfinished dev/open-source/AGENTS.md
test "$(git -C prod/open-source rev-parse HEAD)" = "$deployed"
cmp prod/closed-source/AGENTS.md old/AGENTS.md

# Never switch branches in a deployment.
git -C prod/open-source switch -c unexpected
setup_monorepos ada > output
grep -F 'must be on main' output
test "$(git -C prod/open-source branch --show-current)" = unexpected

# Don't reuse a public repo for private work or touch a conflicting path.
mv prod/closed-source restored
echo public > github/closed-source.visibility
mv dev/open-source work
mkdir dev/open-source
touch dev/open-source/keep
setup_monorepos ada > output
grep -F 'visibility' output
grep -F 'already exists' output
test ! -e prod/closed-source
test -f dev/open-source/keep
test ! -e dev/open-source/.git
test "$(git --git-dir=github/open-source.git show main:AGENTS.md)" = custom

# A failed lookup must never be treated as permission to create a repo.
gh() {
  if [[ $1 == api ]]; then echo '{"status":"403"}'; else touch created; fi
  return 1
}
setup_monorepos ada
test ! -e created
`, "test", t.TempDir())
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
}
