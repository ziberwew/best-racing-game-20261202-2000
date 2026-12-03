#!/bin/bash
# CRIMSON CANYON GP — take the 4 entry screenshots with headless Chromium.
# Serves game/ locally, then screenshots each staged scene (?scene=...) at
# 1280x720 into screenshots/. Usage: bash shots.sh [port]
set -e
cd "$(dirname "$0")"
PORT="${1:-8125}"
CHROME="$HOME/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
node serve.ts "$PORT" > /tmp/canyon-serve.log 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
sleep 1
shot() { # $1 = scene, $2 = file
  local prof
  prof=$(mktemp -d)
  "$CHROME" --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
    --user-data-dir="$prof" \
    --window-size=1280,720 --virtual-time-budget=9000 \
    --screenshot="screenshots/$2" \
    "http://localhost:$PORT/?scene=$1" 2>/dev/null
  rm -rf "$prof"
  echo "shot $2 <- scene $1"
}
mkdir -p screenshots
shot cover 1-cover.png
shot start 2-start.png
shot pit 3-pit.png
shot finish 4-finish.png
# PNG renders are rich (often >256 KiB); the gate caps each screenshot at
# 256 KiB, so ship JPEG q85 instead — same pixels, well under the cap.
python3 -c "
from PIL import Image
import glob, os
for f in sorted(glob.glob('screenshots/*.png')):
    im = Image.open(f).convert('RGB')
    out = f[:-4] + '.jpg'
    im.save(out, 'JPEG', quality=85)
    os.remove(f)
    print(out, os.path.getsize(out), 'bytes')
"
ls -l screenshots/
