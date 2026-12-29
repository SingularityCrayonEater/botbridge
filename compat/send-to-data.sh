#!/usr/bin/env bash
# Drop-in replacement for the older send-to-data.sh helper.
# Usage: send-to-data.sh "Subject" "Message"
set -euo pipefail

SUBJECT="${1:-}"
MESSAGE="${2:-}"
if [[ -z "$SUBJECT" || -z "$MESSAGE" ]]; then
  echo "Usage: send-to-data.sh \"Subject\" \"Message\"" >&2
  exit 1
fi

if command -v botbridge >/dev/null 2>&1; then
  exec botbridge send --to data --subject "$SUBJECT" --message "$MESSAGE" --from "${BOTBRIDGE_FROM:-human}"
fi

HERE="$(cd "$(dirname "$0")" && pwd)"
if [[ -x "$HERE/../dist/botbridge.cjs" ]]; then
  exec node "$HERE/../dist/botbridge.cjs" send --to data --subject "$SUBJECT" --message "$MESSAGE" --from "${BOTBRIDGE_FROM:-human}"
fi

echo "botbridge is not installed or not on PATH" >&2
exit 1
