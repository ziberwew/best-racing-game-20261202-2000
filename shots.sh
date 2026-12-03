#!/usr/bin/env bash
# CRIMSON CANYON GP — ambil ulang 4 screenshot lewat headless Chromium.
# Membaca shots.json, menyajikan game/ lewat serve.ts, lalu memotret tiap
# scene (?scene=...) pada 1280x720 ke screenshots/.
# Penggunaan: ./shots.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
PORT="$(node -e "console.log(require(process.argv[1]).port ?? 8123)" "$ROOT/shots.json")"
WIDTH="$(node -e "console.log(require(process.argv[1]).width ?? 1280)" "$ROOT/shots.json")"
HEIGHT="$(node -e "console.log(require(process.argv[1]).height ?? 720)" "$ROOT/shots.json")"

# Headless shell dari cache Playwright (atau chrome sistem bila ada).
CHROME=""
for candidate in \
  "$HOME/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell" \
  "$HOME/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome" \
  "$(command -v chromium || true)" \
  "$(command -v chromium-browser || true)" \
  "$(command -v google-chrome || true)" \
  "$(command -v google-chrome-stable || true)"; do
  if [ -n "$candidate" ] && [ -x "$candidate" ]; then CHROME="$candidate"; break; fi
done
if [ -z "$CHROME" ]; then
  echo "shots.sh: tidak ada headless Chromium (cek ~/.cache/ms-playwright)" >&2
  exit 1
fi

node "$ROOT/serve.ts" "$PORT" > /tmp/canyon-shots-server.log 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT

# Tunggu server siap.
for _ in $(seq 1 50); do
  if curl -fsS "http://localhost:$PORT/index.html" > /dev/null 2>&1; then break; fi
  sleep 0.2
done

node -e "
const shots = require(process.argv[1]).scenes;
for (const s of shots) console.log(s.file + ' ' + s.scene);
" "$ROOT/shots.json" | while read -r file scene; do
  echo "shot: $scene -> screenshots/$file"
  "$CHROME" --headless --no-sandbox --disable-gpu --hide-scrollbars \
    --force-device-scale-factor=1 --window-size="$WIDTH,$HEIGHT" \
    --virtual-time-budget=9000 \
    --screenshot="$ROOT/screenshots/$file" \
    "http://localhost:$PORT/?scene=$scene&autostart=1" > /dev/null 2>&1
done

echo "shots.sh: selesai — $(ls "$ROOT/screenshots" | wc -l) file di screenshots/"
