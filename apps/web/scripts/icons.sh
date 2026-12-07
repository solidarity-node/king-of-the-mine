#!/bin/sh
# Makes the app's PNG icons from public/icons/icon.svg: Chrome in headless
# mode draws it at 512 pixels, and sips
# (macOS) makes the smaller ones from that, since Chrome's window is never
# narrower than about 500 pixels. Run it again after a change to the drawing,
# and commit the PNGs. The pages need PNGs: iOS takes no SVG for the home
# screen, and Android wants a 192 and a 512.
#   apps/web/scripts/icons.sh
set -eu
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
dir="$(cd "$(dirname "$0")/../public/icons" && pwd)"
"$CHROME" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=512,512 --screenshot="$dir/icon-512.png" "file://$dir/icon.svg" 2>/dev/null
for size in 180 192; do
  sips -z "$size" "$size" "$dir/icon-512.png" --out "$dir/icon-$size.png" >/dev/null
done
ls "$dir"/icon-*.png
