#!/usr/bin/env bash
set -euo pipefail
export COPYFILE_DISABLE=1
STAGE="$1"
OUT="$2"
VERSION="$3"
ROOT="$(mktemp -d)"
trap 'rm -rf "$ROOT"' EXIT

mkdir -p "$ROOT/payload/usr/local/botbridge" "$ROOT/scripts"
cp -R "$STAGE/." "$ROOT/payload/usr/local/botbridge/"
mkdir -p "$ROOT/payload/usr/local/bin"
cat > "$ROOT/payload/usr/local/bin/botbridge" <<'EOF'
#!/usr/bin/env bash
export BOTBRIDGE_COMMAND="/usr/local/bin/botbridge"
exec "/usr/local/botbridge/node" "/usr/local/botbridge/app/botbridge.cjs" "$@"
EOF
mkdir -p "$ROOT/payload/Applications"
mv "$ROOT/payload/usr/local/botbridge/BotBridge.app" "$ROOT/payload/Applications/"
chmod +x "$ROOT/payload/usr/local/bin/botbridge" "$ROOT/payload/usr/local/botbridge/node"

cat > "$ROOT/scripts/postinstall" <<'EOF'
#!/bin/bash
set -e
USER_NAME="$(stat -f %Su /dev/console)"
if [[ -z "$USER_NAME" || "$USER_NAME" == "root" ]]; then
  exit 0
fi
USER_HOME="$(dscl . -read "/Users/$USER_NAME" NFSHomeDirectory | awk '{print $2}')"
sudo -u "$USER_NAME" env HOME="$USER_HOME" BOTBRIDGE_COMMAND="/usr/local/bin/botbridge" /usr/local/bin/botbridge install-autostart || true
sudo -u "$USER_NAME" open /Applications/BotBridge.app || true
exit 0
EOF
chmod +x "$ROOT/scripts/postinstall"

# Without this, macOS may put the app wherever it finds an older copy.
pkgbuild --analyze --root "$ROOT/payload" "$ROOT/parts.plist"
plutil -replace 0.BundleIsRelocatable -bool NO "$ROOT/parts.plist"

pkgbuild \
  --component-plist "$ROOT/parts.plist" \
  --root "$ROOT/payload" \
  --scripts "$ROOT/scripts" \
  --identifier com.botbridge.pkg \
  --version "${VERSION%%-*}" \
  --install-location / \
  "$OUT/BotBridge.pkg"
