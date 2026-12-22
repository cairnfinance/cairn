#!/usr/bin/env bash
# Renders the pictures of the site into public/. One after the other, because each one keeps the graphics card busy. Everything takes about an hour.
# Usage: art/build.sh [stones|places|geode|hill|circle|ledge ...]
set -euo pipefail
cd "$(dirname "$0")/.."
P=art/.venv/Scripts/python
IDS="xlm usdc eurc ustry cetes tesouro xaum btc aqua pool-xlm-usdc pool-xlm-aqua pool-usdc-eurc"

# render.py adds the name of the layer to the file. The site wants the plain name.
draw() { local source=$1 out=$2 layer=$3; shift 3; $P art/render.py "$source" --out "$out" --layers "$layer" "$@"; mv "$out-$([ "$layer" = 1 ] && echo creature || echo scene).webp" "$out.webp"; }

# PEBBLE draws the stone of an asset alone. PLAIN leaves out the little figure these files were first drawn with.
stones() { for id in $IDS; do draw "creatures/$id.glsl" "public/art/stones/$id" 1 --size 720x480 --spp 160 --quality 88 --trim --define PEBBLE=4 PLAIN=1; done; }
places() { for id in $IDS; do draw "creatures/$id.glsl" "public/art/cards/$id" 2 --size 800x1120 --spp 500 --quality 86 --define PLAIN=1; done; }
geode() { for state in 0 1 2 3 4; do draw scenes/geode.glsl "public/art/geode/$state" 1 --size 720x720 --spp 250 --bloom .75 --define STATE=$state; done; }
circle() { for stone in 0 1 2 3 4 5 6; do
  draw scenes/menhir.glsl "public/art/circle/$stone" 1 --size 260x420 --spp 250 --quality 88 --define WHICH=$stone LIT=1
  draw scenes/menhir.glsl "public/art/circle/$stone-off" 1 --size 260x420 --spp 250 --quality 88 --define WHICH=$stone LIT=0
done; }
hill() { local hour=0; for name in morning midday storm golden night; do
  $P art/render.py scenes/hill.glsl --out "public/art/hill/$name" --size 1920x1080 --spp 400 --quality 82 --define HOUR=$hour TALL=0
  $P art/render.py scenes/hill.glsl --out "public/art/hill/$name-tall" --size 1080x1920 --spp 400 --quality 82 --define HOUR=$hour TALL=1
  hour=$((hour + 1))
done; }
ledge() { $P art/ledge.py public/mine/ledge.webp; }

for part in ${@:-stones places geode circle hill ledge}; do $part; done
