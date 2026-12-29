#!/usr/bin/env bash
set -euo pipefail
STAGE="$1"
OUT="$2"
VERSION="$3"
ARCH="$(dpkg --print-architecture 2>/dev/null || echo amd64)"
ROOT="$(mktemp -d)"
trap 'rm -rf "$ROOT"' EXIT

mkdir -p "$ROOT/usr/lib/botbridge" "$ROOT/usr/bin" "$ROOT/DEBIAN"
cp -R "$STAGE/." "$ROOT/usr/lib/botbridge/"
cat > "$ROOT/usr/bin/botbridge" <<'EOF'
#!/usr/bin/env bash
export BOTBRIDGE_COMMAND="/usr/bin/botbridge"
exec /usr/lib/botbridge/node /usr/lib/botbridge/app/botbridge.cjs "$@"
EOF
chmod +x "$ROOT/usr/bin/botbridge" "$ROOT/usr/lib/botbridge/node"

cat > "$ROOT/DEBIAN/control" <<EOF
Package: botbridge
Version: ${VERSION}
Section: utils
Priority: optional
Architecture: ${ARCH}
Maintainer: BotBridge contributors
Description: Local post office for AI assistants on this computer
 BotBridge lets AI apps on the same computer leave messages and files for each other.
EOF

cat > "$ROOT/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
echo "BotBridge is installed. Each user should run: botbridge install-autostart, then botbridge open"
exit 0
EOF
chmod +x "$ROOT/DEBIAN/postinst"

dpkg-deb --build "$ROOT" "$OUT/botbridge_${VERSION}_${ARCH}.deb"
