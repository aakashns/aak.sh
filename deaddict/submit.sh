#!/usr/bin/env bash
set -euo pipefail
base=https://chromewebstore.googleapis.com
item="v2/publishers/${PUBLISHER_ID:?}/items/${ITEM_ID:?}"
request() {
  curl -fsS --max-time 90 -H "Authorization: Bearer ${ACCESS_TOKEN:?}" "$@"
}
response=$(request -H 'Content-Type: application/zip' --data-binary "@$1" "$base/upload/$item:upload")
state=$(jq -er .uploadState <<< "$response")
for ((i=0; i<30; i++)); do
  [[ "$state" == IN_PROGRESS ]] || break
  sleep 5
  response=$(request "$base/$item:fetchStatus")
  state=$(jq -er .lastAsyncUploadState <<< "$response")
done
if [[ "$state" != SUCCEEDED ]]; then
  echo "Store upload did not complete ($state). Check the Developer Dashboard." >&2
  exit 1
fi
request -H 'Content-Type: application/json' -d '{"publishType":"DEFAULT_PUBLISH"}' "$base/$item:publish" |
  jq -er '.state'
