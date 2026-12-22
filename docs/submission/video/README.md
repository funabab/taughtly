# Video project

> Turns the product recordings, the owner's recorded take and the cards into the finished video. Part of the [submission](../submission.md). The words and the shot list are in the [script](../video.md).

Everything about the cut is in `shots.json`. `build.ts` turns it into a [HyperFrames](https://hyperframes.heygen.com) page and `captions.srt`. The look is the website's dark theme: colours, fonts and corners come from `packages/shared-ui/src/brand.css`, the icons from Hugeicons, and the strands, the trail, the browser window and the cards are drawn as on the website. After a design change, run the build again.

You need Node 26, FFmpeg and `pnpm install`.

## Files

Git ignores `assets/`, `renders/` and `snapshots/`, because they are large and show the owner's Jira.

| Folder | What goes in it |
|---|---|
| `assets/screens` | Product recordings, 2880 x 1620 (a 1440 x 810 page at 2x). `03-record` and `03-record-panel` come from `tests/e2e/extension/film.spec.ts`. `06-jira`, `09-rovo` and `11-note` were recorded in the owner's Chrome. The `*-clicks.json` files hold the click times and places they were cut from |
| `assets/talking-head` | `Taughtly-Studio.mp4`: the owner reads all nine parts in one take |
| `assets/ready` | Made by `build.ts`: steady-frame-rate copies, and a cleaned, even voice |
| `cards` | The title, How it works and end cards. `data-src` times are seconds of the voice, `data-in` times are seconds from the card's start, and `{{icon:Name:size}}` puts in a Hugeicons icon |

## shots.json

Every time is a second of the voice, so the pictures stay on the words.

| Setting | Meaning |
|---|---|
| `lead` | Seconds before the voice starts |
| `holds` | The voice stops for `seconds` at `at`, so a result or a line can stay on screen. `"39.3+"` anywhere means the end of the hold at 39.3 |
| `cuts` | A stretch of the voice left out, with the reason |
| `parts` | Where each of the script's nine parts is in the take |
| `captions` | Start, end and the words as said. `"title"` keeps a line out of the picture, because a card already shows it, but in `captions.srt` |
| `shots` | What is on screen, in order: `speaker` (in a rounded frame, `lower` for the name), `screen` (a recording in a browser window, with the speaker small in the corner), `card`, or `lines` (short lines in the display type) |

A `screen` has these:

| Setting | Meaning |
|---|---|
| `footage`, `panel` | The recording, and the recorder's panel beside it when `panel` is true |
| `tab`, `url` | What the browser window's tab and address bar show |
| `pieces` | Seconds of the recording, in order. The last one fills the rest of the shot. A piece can take another `footage`. `note` shows for 2 seconds: every cut that hides waiting says "Waiting time cut" |
| `masks` | Covers for the owner's name and picture. Place and size are percentages of the page. `from` and `to` are seconds in the recording, so a cover holds through every cut |
| `zooms` | A punch in to a point, from `from` to `to`, in seconds of the recording |
| `clicks` | Seconds in the recording and a place on the page, or on the panel with `"panel": true`. The pointer glides there and a ring marks the click |

## Build, check and render

From this folder:

```sh
node build.ts
npx hyperframes@0.10.59 check
npx hyperframes@0.10.59 render -q looks --video-frame-format png -o renders/draft.mp4
npx hyperframes@0.10.59 render -q delivery --video-frame-format png -o renders/taughtly.mp4
```

`build.ts` stops with a list of fixes if a recording is too short for its piece, a zoom starts in a stretch that was cut out, or the video reaches 3 minutes.

## The take

The owner read every part once. Captions follow what was said where it differs slightly from the script. In part 7 the transcription models heard "The customer can see it"; the owner confirmed they said "can't", so the caption reads "The customer can't see it." Nothing is cut, but `cuts` is there if a sentence ever has to go.

## The music

"Taughtly score (air)", composed for this video by Claude (Anthropic's model) for the owner, in [`music/compose.py`](music/compose.py). Nothing else goes into it: no samples, loops, recordings or AI music models, so no other party holds rights in it or can register it with Content ID. The script is the proof of authorship: it makes the same track on every run, so anyone can check that the music in the video came from it.

```sh
python3 music/compose.py assets/music/taughtly-score-air.wav air
```

It needs NumPy. The other variant, `pulse`, was a candidate the owner didn't choose.

`shots.json` sets the mix under `music`: about 21 dB under the voice while it speaks, louder on the title and end cards, faded in at the start and out on the end card. `build.ts` turns that into `assets/ready/music-bed.m4a`. The final file measures -13.7 LUFS with peaks at -1.1 dB. `renders/taughtly-no-music.mp4` is the same cut without music, kept as a fallback.

The first final with music was made by mixing that bed into `taughtly-no-music.mp4`, so the picture is the same frames. A fresh `render` of `index.html` gives the same mix.

## Before handing over

Watch every second of the screens for a name, an email address or a picture of the owner, and for other companies' logos.

Upload `captions.srt` with the video, so people can also read them on YouTube.
