#!/usr/bin/env bash
set -euo pipefail
package=$(realpath "$1")
cd "$(dirname "$0")"
export ITEM_ID=test PUBLISHER_ID=test ACCESS_TOKEN=test
version=$(jq -r .version extension/manifest.json)

calls=$(mktemp)
export calls
trap 'rm -f "$calls"' EXIT

# Substitute the network and timer, leaving ZIP parsing and response handling intact.
sleep() { :; }
curl() {
  echo "${!#}" >> "$calls"
  case "${!#}" in
    *:fetchStatus) echo "$status" ;;
    *:upload) echo "$upload" ;;
    *:publish) echo "$publish" ;;
    *) return 1 ;;
  esac
}
export -f curl sleep
export status='{}' upload='{"uploadState":"IN_PROGRESS"}' publish='{"state":"PENDING_REVIEW"}'
check() {
  local result=0
  : > "$calls"
  ./submit.sh "$1" || result=$?
  if [[ $result != "$2" || $(wc -l < "$calls") != "$3" ]]; then
    echo "Unexpected result $result or API calls" >&2
    cat "$calls" >&2
    exit 1
  fi
}
check --status 0 1
status='{"lastAsyncUploadState":"SUCCEEDED"}'
check "$package" 0 4
upload="{\"uploadState\":\"SUCCEEDED\",\"crxVersion\":\"$version\"}"
check "$package" 0 3
upload='{"uploadState":"SUCCEEDED","crxVersion":"0.0.1"}'
check "$package" 1 2
upload="{\"uploadState\":\"SUCCEEDED\",\"crxVersion\":\"$version\"}"
publish='{"state":"REJECTED"}'
check "$package" 1 3
upload='{"uploadState":"FAILED"}'
check "$package" 1 2
status="{\"submittedItemRevisionStatus\":{\"state\":\"PENDING_REVIEW\",\"distributionChannels\":[{\"crxVersion\":\"$version\"}]}}"
check "$package" 0 1
status="{\"publishedItemRevisionStatus\":{\"state\":\"PUBLISHED\",\"distributionChannels\":[{\"crxVersion\":\"$version\"}]}}"
check "$package" 0 1
status='{"submittedItemRevisionStatus":{"state":"PENDING_REVIEW","distributionChannels":[{"crxVersion":"0.0.1"}]}}'
check "$package" 1 1
status='{"submittedItemRevisionStatus":{"state":"STAGED"}}'
check "$package" 1 1
echo "Store submission checks passed."
