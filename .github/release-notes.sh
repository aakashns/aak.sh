#!/usr/bin/env bash
set -euo pipefail

cd "$GITHUB_WORKSPACE"
package=$1
previous=$(git describe --tags --abbrev=0 --match "$package-v*" "$GITHUB_SHA" 2>/dev/null || true)
if [[ -z $previous ]]; then
  echo "First release of $package."
  exit 0
fi

echo "## What's Changed"
echo
git log --format='* %s (%h)' "$previous..$GITHUB_SHA" -- "$package/"
