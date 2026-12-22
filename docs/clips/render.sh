#!/bin/sh
# Builds and renders every clip in clips/ to renders/<name>-master.mp4, and the cut without captions
# for narration to renders/<name>-narrated-master.mp4. Pass names to render only those.
set -e
cd "$(dirname "$0")"
mkdir -p renders
for name in ${@:-$(ls clips | sed 's/\.json$//')}; do
  node build.ts "$name"
  npx -y hyperframes@0.10.59 render -q delivery --video-frame-format png -o "renders/$name-master.mp4"
  node build.ts "$name" --narrated
  npx -y hyperframes@0.10.59 render -q delivery --video-frame-format png -o "renders/$name-narrated-master.mp4"
done
