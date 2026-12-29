#!/usr/bin/env bash
# Install BotBridge for the current user on Linux.
set -euo pipefail

YES=0
for arg in "$@"; do
  if [[ "$arg" == "--yes" ]]; then YES=1; fi
done

HERE="$(cd "$(dirname "$0")" && pwd)"
PAYLOAD="$HERE"
if [[ -d "$HERE/payload" ]]; then PAYLOAD="$HERE/payload"; fi
if [[ ! -f "$PAYLOAD/app/botbridge.cjs" && -f "$HERE/../payload/app/botbridge.cjs" ]]; then
  PAYLOAD="$(cd "$HERE/../payload" && pwd)"
fi

PREFIX="${BOTBRIDGE_PREFIX:-$HOME/.local/share/botbridge}"
BINDIR="${BOTBRIDGE_BINDIR:-$HOME/.local/bin}"

if [[ -x "$BINDIR/botbridge" ]]; then
  "$BINDIR/botbridge" stop >/dev/null 2>&1 || true
  sleep 0.3
fi

mkdir -p "$PREFIX" "$BINDIR"
# Replace the runtime even if an older copy is still shutting down.
rm -f "$PREFIX/node"
cp -R "$PAYLOAD/." "$PREFIX/"
chmod +x "$PREFIX/node" || true

cat > "$BINDIR/botbridge" <<EOF
#!/usr/bin/env bash
export BOTBRIDGE_COMMAND="$BINDIR/botbridge"
exec "$PREFIX/node" "$PREFIX/app/botbridge.cjs" "\$@"
EOF
chmod +x "$BINDIR/botbridge"

export PATH="$BINDIR:$PATH"
export BOTBRIDGE_COMMAND="$BINDIR/botbridge"

if [[ "$YES" == 1 ]]; then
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
if [[ "$YES" -eq 0 ]]; then
  echo "Setup finished. Restart your AI apps so they load BotBridge."
fi
