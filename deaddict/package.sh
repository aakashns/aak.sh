#!/usr/bin/env bash
set -euo pipefail
output=$(realpath "$1")
cd "$(dirname "$0")"
version=$(jq -er .version extension/manifest.json)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
grep -Fq "/releases/download/deaddict-v$version/deaddict.zip" site/public/index.html ||
  { echo "Update the website download link to $version" >&2; exit 1; }
for script in extension/*.js; do node --check "$script"; done
cmp extension/icon.png site/public/icon.png
# Write a new archive so deleted files never survive a rebuild.
(cd extension && zip -Xq - manifest.json icon.png ./*.js popup.html popup.css) > "$output"
unzip -tq "$output"
