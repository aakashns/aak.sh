# monorepos.sh: offers a public and a private home for projects on GitHub.
setup_monorepos() {
  local login=$1 name visibility
  [[ -n $login ]] || return 0
  step "Set up GitHub monorepos"
  info "On github.com/$login, rembox can create open-source (public) and closed-source (private). It reuses matching repos and adds AGENTS.md to empty ones."
  info "Develop in ~/dev. Separate clones in ~/prod track only main for deployments."
  if ! confirm "Set up both repositories in ~/dev and ~/prod?"; then
    checklist skip "Skipped GitHub monorepos"
    return
  fi

  local -x GH_HOST=github.com GIT_TERMINAL_PROMPT=0
  for name in open-source closed-source; do
    if [[ $name == open-source ]]; then visibility=public; else visibility=private; fi
    if setup_monorepo "$login" "$name" "$visibility"; then
      ok "$login/$name ($visibility) is ready in ~/dev and ~/prod."
      checklist ok "$login/$name ($visibility) in ~/dev and ~/prod"
    else
      warn "Couldn't set up $login/$name. Check the problem above and run rembox setup again."
      checklist warn "Couldn't set up $login/$name"
    fi
    checklist_send
  done
}

# setup_monorepo LOGIN NAME VISIBILITY: never publish a local directory or
# switch branches, pull changes into a deployment, or change repo visibility.
setup_monorepo() {
  local repo=$1/$2 visibility=$3 dev=$HOME/$PROJECTS_DIR/$2 prod=$HOME/prod/$2
  local url=https://github.com/$repo.git dir metadata refs
  for dir in "$dev" "$prod"; do
    [[ -e $dir || -L $dir ]] || continue
    if [[ -L $dir || ! -e $dir/.git || $(git -C "$dir" config --local --get remote.origin.url) != "$url" ]]; then
      warn "$dir already exists and isn't a clone of $url. Leaving it alone."
      return 1
    fi
    if [[ $dir == "$prod" && ( $(git -C "$dir" branch --show-current) != main ||
      $(git -C "$dir" config --get-all remote.origin.fetch) != '+refs/heads/main:refs/remotes/origin/main' ) ]]; then
      warn "$dir must be on main and fetch only main. Leaving it alone."
      return 1
    fi
  done

  if ! metadata=$(gh api "repos/$repo" 2>/dev/null); then
    if ! jq -e '.status == "404"' <<<"$metadata" >/dev/null; then
      warn "Couldn't check whether $repo exists on GitHub."
      return 1
    fi
    run gh repo create "$repo" "--$visibility" || return 1
    metadata=$(gh api "repos/$repo") || return 1
  fi
  if ! jq -e --arg repo "$repo" --arg visibility "$visibility" \
    '.full_name == $repo and .visibility == $visibility' <<<"$metadata" >/dev/null; then
    warn "Expected $repo ($visibility) on GitHub. The name or visibility doesn't match. Leaving it alone."
    return 1
  fi

  refs=$(git ls-remote --refs "$url") || return 1
  if [[ -z $refs ]]; then
    seed_monorepo "$1" "$visibility" "$url" || return 1
  elif ! grep -q $'\trefs/heads/main$' <<<"$refs"; then
    warn "$repo has no main branch. Leaving it alone."
    return 1
  fi
  [[ -d $dev ]] || run git clone --branch main "$url" "$dev" || return 1
  [[ -d $prod ]] || run git clone --branch main --single-branch "$url" "$prod"
}

# Make the first commit in isolation, even when retrying after a failed push.
# Use the GitHub login so the commit doesn't publish a personal email address.
seed_monorepo() (
  local login=$1 visibility=$2 url=$3 dir first
  dir=$(mktemp -d) || return 1
  trap 'rm -rf "$dir"' EXIT
  if [[ $visibility == public ]]; then
    first='- This is a public monorepo. Anyone can read its contents.'
  else
    first='- This is a private monorepo. Keep its contents private.'
  fi
  run git init --initial-branch=main "$dir" || return 1
  put "$dir/AGENTS.md" 644 "$first
- Keep each project in its own top-level directory." || return 1
  run git -C "$dir" add AGENTS.md || return 1
  run git -C "$dir" -c user.name="$login" -c user.email="$login@users.noreply.github.com" \
    commit -m "Add instructions for coding agents" || return 1
  run git -C "$dir" push "$url" main
)
