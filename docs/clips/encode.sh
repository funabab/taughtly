#!/bin/sh
# Makes the files people see from renders/<name>-master.mp4: a 1280x720 H.264 MP4 under 8 MB for
# GitHub and the website, a poster JPG, and an animated WebP preview for the README. When
# render.sh made the cut without captions and narrate.py made its voice, it also makes the narrated
# MP4 with sound (its captions are the .vtt that narrate.py wrote) and that cut's poster.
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
  # A short, silent excerpt around the poster frame for hover and keyboard previews.
  start=$(node -e "console.log(Math.max(0, $at - 3.5))")
  ffmpeg -v error -y -ss "$start" -i "$out/$name.mp4" -t 4.5 -an \
    -vf fps=20,scale=480:270:flags=lanczos -c:v libx264 -preset slow -crf 23 \
    -pix_fmt yuv420p -movflags +faststart "$out/$name-preview.mp4"
  # This ffmpeg has no WebP encoder, so img2webp (from libwebp) joins PNG frames instead.
  frames=$(mktemp -d)
  ffmpeg -v error -y -i "$master" -vf fps=6,scale=800:-1:flags=lanczos "$frames/%04d.png"
  img2webp -loop 0 -lossy -q 55 -m 6 -d 167 "$frames"/*.png -o "previews/$name.webp" >/dev/null
  rm -r "$frames"
  ls -l "$out/$name.mp4" "$out/$name.jpg" "previews/$name.webp"
  cut="renders/$name-narrated-master.mp4"
  voice="renders/$name-voice.wav"
  if [ -f "$cut" ] && [ -f "$voice" ]; then
    ffmpeg -v error -y -i "$cut" -i "$voice" -map 0:v -map 1:a -vf scale=1280:720:flags=lanczos \
      -c:v libx264 -preset slow -crf 23 -maxrate 1800k -bufsize 3600k -pix_fmt yuv420p -profile:v high \
      -c:a aac -b:a 96k -ac 1 -ar 48000 -af loudnorm=I=-16:TP=-1.5 -shortest -movflags +faststart \
      "$out/$name-narrated.mp4"
    ffmpeg -v error -y -ss "$at" -i "$cut" -frames:v 1 -vf scale=1280:720:flags=lanczos -q:v 3 \
      "$out/$name-narrated.jpg"
    ls -l "$out/$name-narrated.mp4" "$out/$name-narrated.jpg" "$out/$name.vtt"
  fi
done
