#!/usr/bin/env bash
# Install BotBridge for the current user on macOS.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PAYLOAD="$HERE"
if [[ -d "$HERE/payload" ]]; then PAYLOAD="$HERE/payload"; fi

PREFIX="${BOTBRIDGE_PREFIX:-$HOME/Library/Application Support/BotBridge}"
BINDIR="${BOTBRIDGE_BINDIR:-$HOME/.local/bin}"

if [[ -x "$BINDIR/botbridge" ]]; then
  "$BINDIR/botbridge" stop >/dev/null 2>&1 || true
  sleep 0.3
fi

mkdir -p "$PREFIX" "$BINDIR"
rm -rf "$PREFIX/node" "$PREFIX/BotBridge.app" "$PREFIX"/libnode*.dylib
cp -R "$PAYLOAD/." "$PREFIX/"
chmod +x "$PREFIX/node" || true
if [[ -f "$PREFIX/helpers/macos/front-window" ]]; then
  chmod +x "$PREFIX/helpers/macos/front-window" || true
fi

cat > "$BINDIR/botbridge" <<EOF
#!/usr/bin/env bash
export BOTBRIDGE_COMMAND="$BINDIR/botbridge"
exec "$PREFIX/node" "$PREFIX/app/botbridge.cjs" "\$@"
EOF
chmod +x "$BINDIR/botbridge"

export PATH="$BINDIR:$PATH"
export BOTBRIDGE_COMMAND="$BINDIR/botbridge"

if [[ "${1:-}" == "--yes" ]]; then
  "$BINDIR/botbridge" setup --yes
else
  "$BINDIR/botbridge" install-autostart >/dev/null
  "$BINDIR/botbridge" open
fi

echo
echo "BotBridge is installed."
echo "Command: $BINDIR/botbridge"
echo "Mailbox folder: \$HOME/BotBridge"
echo "If this terminal cannot find botbridge, add $BINDIR to PATH."
