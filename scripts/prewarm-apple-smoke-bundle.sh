#!/usr/bin/env bash
# Prime the exact Debug simulator graph. A live /status or headers alone do not mean
# that Metro has finished serving index.bundle. This is NOT a substitute for the receipt.
set -euo pipefail
port="${1:-8081}"
deadline="${FRESNICA_SMOKE_PREWARM_SECONDS:-300}"
[[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] && (( port <= 65535 )) || { echo 'Invalid Metro port' >&2; exit 2; }
[[ "$deadline" =~ ^[1-9][0-9]{0,3}$ ]] || { echo 'Invalid bundle prewarm deadline' >&2; exit 2; }
url="http://127.0.0.1:${port}/index.bundle?platform=ios&dev=true&lazy=true&minify=false&inlineSourceMap=false&modulesOnly=false&runModule=true&excludeSource=true&sourcePaths=url-server&app=com.fresnica.mobile"
echo "Waiting for complete Apple smoke JavaScript bundle (up to ${deadline}s; callback window not started)"
result="$(curl --silent --show-error --fail --noproxy '*' --connect-timeout 5 --max-time "$deadline" \
  --output /dev/null --write-out '%{http_code} %{size_download} %{content_type}' "$url")" || {
  echo 'Apple smoke bundle did not finish; simulator runtime has not been tested.' >&2
  exit 1
}
read -r status bytes mime <<< "$result"
if [[ "$status" != 200 || ! "$bytes" =~ ^[1-9][0-9]*$ || "${mime%%;*}" != 'application/javascript' ]]; then
  echo "Unexpected Apple smoke bundle response: $result" >&2
  exit 1
fi
echo "Apple smoke bundle ready: $bytes bytes. Native runtime receipt still required."
