#!/bin/sh
# Makes the files people see from renders/<name>-master.mp4: a 1280x720 H.264 MP4 under 8 MB for
# GitHub and the website, a poster JPG, and an animated WebP preview for the README.
set -e
cd "$(dirname "$0")"
out=../../apps/web/public/clips
mkdir -p "$out" previews
for name in ${@:-$(ls clips | sed 's/\.json$//')}; do
  master="renders/$name-master.mp4"
  ffmpeg -v error -y -i "$master" -an -vf scale=1280:720:flags=lanczos -c:v libx264 -preset slow \
    -crf 24 -maxrate 1400k -bufsize 2800k -pix_fmt yuv420p -profile:v high -movflags +faststart \
    "$out/$name.mp4"
  # The poster is the frame at the given second, where the feature is easiest to see.
  at=$(node -e "console.log(require('./clips/$name.json').poster ?? 1.5)")
  ffmpeg -v error -y -ss "$at" -i "$master" -frames:v 1 -vf scale=1280:720:flags=lanczos -q:v 3 "$out/$name.jpg"
  # This ffmpeg has no WebP encoder, so img2webp (from libwebp) joins PNG frames instead.
  frames=$(mktemp -d)
  ffmpeg -v error -y -i "$master" -vf fps=6,scale=800:-1:flags=lanczos "$frames/%04d.png"
  img2webp -loop 0 -lossy -q 55 -m 6 -d 167 "$frames"/*.png -o "previews/$name.webp" >/dev/null
  rm -r "$frames"
  ls -l "$out/$name.mp4" "$out/$name.jpg" "previews/$name.webp"
done
