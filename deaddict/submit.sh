#!/usr/bin/env bash
set -euo pipefail
base=https://chromewebstore.googleapis.com
item="v2/publishers/${PUBLISHER_ID:?}/items/${ITEM_ID:?}"
request() {
  local body
  if ! body=$(curl --fail-with-body -sS --max-time 90 -H "Authorization: Bearer ${ACCESS_TOKEN:?}" "$@"); then
    jq -r '.error.message // "Chrome Web Store request failed"' <<< "$body" >&2
    return 1
  fi
  printf '%s\n' "$body"
}
fail() {
  echo "$1 Check the Chrome Web Store Developer Dashboard." >&2
  exit 1
}

status=$(request "$base/$item:fetchStatus")
jq -r '
  def describe: if . then "\(.state) \([.distributionChannels[]?.crxVersion] | join(", "))" else "none" end;
  "Published: \(.publishedItemRevisionStatus | describe)",
  "Submitted: \(.submittedItemRevisionStatus | describe)"
' <<< "$status"
if [[ "$1" == --status ]]; then exit 0; fi

version=$(unzip -p "$1" manifest.json | jq -er .version)
if jq -e '.takenDown or .warned' <<< "$status" >/dev/null; then
  fail "The item has a policy warning or takedown."
fi
if jq -e --arg v "$version" '.publishedItemRevisionStatus | .state == "PUBLISHED" and any(.distributionChannels[]?; .crxVersion == $v)' <<< "$status" >/dev/null; then
  echo "$version is already published."
  exit 0
fi
case $(jq -r '.submittedItemRevisionStatus.state' <<< "$status") in
  PENDING_REVIEW)
    if jq -e --arg v "$version" 'any(.submittedItemRevisionStatus.distributionChannels[]?; .crxVersion == $v)' <<< "$status" >/dev/null; then
      echo "$version is already under review."
      exit 0
    fi
    fail "Another version is under review." ;;
  STAGED) fail "A staged release is waiting for publication." ;;
esac

response=$(request -H 'Content-Type: application/zip' --data-binary "@$1" "$base/upload/$item:upload")
state=$(jq -er .uploadState <<< "$response")
if [[ "$state" == SUCCEEDED && $(jq -r .crxVersion <<< "$response") != "$version" ]]; then
  fail "Uploaded version does not match $version."
fi
for ((i=0; i<30; i++)); do
  [[ "$state" == IN_PROGRESS ]] || break
  sleep 5
  response=$(request "$base/$item:fetchStatus")
  state=$(jq -er .lastAsyncUploadState <<< "$response")
done
[[ "$state" == SUCCEEDED ]] || fail "Upload did not complete ($state)."
response=$(request -H 'Content-Type: application/json' -d '{"publishType":"DEFAULT_PUBLISH","blockOnWarnings":true}' "$base/$item:publish")
state=$(jq -er .state <<< "$response")
case "$state" in
  PENDING_REVIEW|PUBLISHED) echo "Deaddict $version: $state" ;;
  *) fail "Unexpected publication state for $version ($state)." ;;
esac
