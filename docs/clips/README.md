# Demo clips

Short clips of features built after the launch video, one per feature, each in two cuts: a silent loop with captions on screen, and a narrated cut with sound and a WebVTT captions track. The README links a poster to the silent cut. On the website, readers select a demo to open the narrated cut in a dialog. Hovering over a row or focusing it with the keyboard plays a 4.5-second silent excerpt. The hero opens the [full demo on YouTube](https://youtu.be/lYODDmthUOw) in a separate player.

Each clip is a HyperFrames project built from a JSON file: a title card, real screen recordings in a floating browser window with punch-ins, captions on screen, and an end card with the feature's limits. The look is the launch video's (`docs/submission/video` on the `m0/submission` branch). `styles.css` and `brand.ts` are copies of that video's files, because that branch is not merged into main.

| File | What it does |
| --- | --- |
| `clips/<name>.json` | One clip: title, end line, captions, narration, shots and the poster second |
| `build.ts` | `node build.ts <name>` writes `index.html` for one clip, and stops with a `Fix:` line if a piece runs past its recording or the clip is not 20 to 45 seconds long |
| `render.sh` | Builds and renders each clip to `renders/<name>-master.mp4` (1920x1080, 30 fps), and the cut without captions to `renders/<name>-narrated-master.mp4` |
| `narrate.py` | Speaks the clip's `narration` with Kokoro-82M on this computer: `renders/<name>-voice.wav`, and `apps/web/public/clips/<name>.vtt` timed to the speech |
| `encode.sh` | Makes `apps/web/public/clips/<name>.mp4` (1280x720 H.264, under 8 MB), the poster `<name>.jpg`, a silent `<name>-preview.mp4` around the poster frame (480×270), and `previews/<name>.webp`; with a voice track, also `<name>-narrated.mp4` (H.264 with AAC) and `<name>-narrated.jpg` |
| `cover.js` | Covers the owner's name and avatar in the page being filmed |

The recordings in `assets/screens/` are not committed: they are large and show a real Jira site. The website serves the clips through a route that answers byte ranges, which Safari needs ([ADR 0019](../adr/0019-demo-clips.md)).

## Add a clip

1. Film the feature (below) and save each recording as `assets/screens/<recording>.mp4`, converted to a steady 30 fps first: `ffmpeg -i raw.mp4 -vf fps=30 -c:v libx264 -crf 16 -an assets/screens/<recording>.mp4`. Recordings straight from Chrome have a variable frame rate, and the renderer then seeks to the wrong frames.
2. Copy `clips/proof-links.json` to `clips/<name>.json` and change the title, captions and shots. Times in `captions` and in each shot's `from` and `to` are seconds of the finished clip. Inside a screen shot, `pieces`, `zooms` and `clicks` use seconds of the recording, and `x` and `y` are percentages of the page.
3. Run `npx -y hyperframes@0.10.59 snapshot --at 2,10,20 -o snapshots` after `node build.ts <name>` and look at the frames.
4. Write the `narration` lines: `[second, words]`, in product language, each short enough to finish before the next starts. Run `./render.sh <name>`, then `narrate.py <name>` (below), then `./encode.sh <name>`. Watch the whole master for the owner's name, email or avatar before anything is published; `tesseract` on frames taken 4 times a second finds names in text.
5. Add an entry, newest first, with its length in seconds, to `FEATURES` in `apps/web/src/landing/Latest.tsx`, and a line with the poster to the README.

## Voice

The narration is made on this computer by [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (`hexgrad/Kokoro-82M`, Apache-2.0, so the audio may be used commercially), with its stock voice `af_heart` (American English). It is a voice that ships with the model, not a clone of anyone's voice. No cloud speech service is used and nothing is paid for. There is no music.

```sh
uv venv -p 3.12 .venv && uv pip install -p .venv/bin/python kokoro soundfile
brew install espeak-ng   # for words the model's dictionary lacks
ESPEAK_DATA_PATH="$(brew --prefix espeak-ng)/share/espeak-ng-data" .venv/bin/python narrate.py <name>
```

If `import kokoro` fails in `curated_transformers` with `torch.jit has no attribute script`, remove `spacy-curated-transformers` and `curated-transformers` from the venv: Kokoro doesn't need them. `narrate.py` speaks a line up to 1.15 times faster to fit it, and otherwise stops with a `Fix:` line saying which line to shorten.

## Film

- Use the chrome-devtools MCP in a new tab of your own, with the viewport emulated at 1440x810 at 2x, so frames are 2880x1620. Open only the demo Jira site, `supplier-demo.devfunsho.me` and our own sites. Close the tab and clear the emulation afterwards.
- Run `cover.js` with `evaluate_script` before recording, and pass it as `initScript` to `navigate_page` on every reload. Paste the avatar's Gravatar hash into it first.
- Rehearse with snapshots, not runs. The cloud browser has about 10 minutes a day on the free plan, shared with judges.
- Delete any test skills you make for filming.

## What was filmed on 22 December 2026

The clips were filmed on the development install on the demo Jira site, using 5 cloud browser runs in all.

- **proof-links**: in work item SECOPS-165, the Taughtly agent in Rovo was asked about PO-3003. It ran "Look up a supplier order" (run `2b323ef5`) and answered with a proof link, which was opened, and then added the answer to the work item as an internal note. The proof link in the clip expires after 7 days.
- **teach-by-describing**: the order lookup on `supplier-demo.devfunsho.me` was described in Rovo chat with PO-1001 as the example. Taughtly saved the draft "Order delivery status", which was tested in the Taughtly app with PO-2002 and passed with "In transit". The draft was deleted afterwards.
- **lists**: a throwaway skill "List supplier orders by status" was taught, tested (Delayed, 4 rows) and published. In Rovo, the Taughtly agent was asked "Which supplier orders are delayed?" and answered with a table of PO-3003, PO-4117, PO-4131 and PO-4166, read from `/order-list` at 14:14 UTC. The skill was deleted afterwards.
- **versions**: the same throwaway skill was edited (its purpose gained "with each order's expected delivery date and item count"), tested with In transit (4 rows) and published as v2. The page compared v2 with v1, and v1 was made current again. The skill was deleted afterwards.
- **schedules**: the Schedule form for "Look up a supplier order" was filled in (PO-3003, PROC-126, every weekday at 08:00) and cancelled, not saved. The comment shown on PROC-126 was added by an earlier scheduled run (run `cc1e885a`, read 13:11 UTC). No run was started for this clip.
