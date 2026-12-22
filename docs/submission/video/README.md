# Video project

> Turns the product recordings, the owner's talking head and the cards into the finished video. Part of the [submission](../submission.md). The words and the shot list are in the [script](../video.md).

Everything about the cut is in `shots.json`: the nine parts in order, the words of each, the take to use, and which seconds of each recording to show. `build.ts` turns it into a [HyperFrames](https://hyperframes.heygen.com) page and `captions.srt`. Colours, fonts and corners come from `packages/shared-ui/src/brand.css`; after a design change, run the build again. A missing talking-head file shows a labelled placeholder, so the video can be rendered at any time.

You need Node 26, FFmpeg and `pnpm install`.

## Files

Git ignores `assets/`, `renders/` and `snapshots/`, because they are large and show the owner's Jira.

| Folder | What goes in it |
|---|---|
| `assets/screens` | Product recordings, 2880 x 1620 (a 1440 x 810 page at 2x). `03-record` and `03-record-panel` come from `tests/e2e/extension/film.spec.ts`. `06-jira`, `09-rovo` and `11-note` were recorded in the owner's Chrome. The `*-clicks.json` files hold the click times and places they were cut from |
| `assets/talking-head` | The owner's nine files, named as in the [script](../video.md#recording-the-talking-head). After choosing a take, add `<name>.words.json` (word times) to time the captions to the words |
| `assets/ready` | Made by `build.ts`: steady-frame-rate copies, and a cleaned, even voice |

## shots.json

```json
{
  "part": 4, "title": "Create and test", "file": "4-create-and-test", "on": "screen", "seconds": 31,
  "say": "In Jira, Taughtly turns my recording into a skill. ...",
  "take": { "from": 12.4, "to": 41.8 },
  "screens": [{
    "shot": 6, "footage": "06-jira",
    "pieces": [{ "from": 2.4, "to": 5.4 }, { "from": 69.0, "note": "Waiting time cut" }],
    "masks": [{ "x": 96.53, "y": 0.86, "w": 3.06, "h": 5.06, "from": 9.8, "to": 40 }],
    "zooms": [{ "from": 25.8, "to": 32.5, "x": 50, "y": 92, "scale": 1.45 }],
    "clicks": [{ "at": 54.52, "x": 26.08, "y": 78.77 }]
  }]
}
```

| Setting | Meaning |
|---|---|
| `on` | `camera`: the speaker fills the frame. A screen with `at` cuts in for `seconds` while the speaker goes on, small in a corner. `screen`: the voice runs over the screens, with the speaker small in a corner |
| `seconds` | Planned length, used until the talking head arrives. Then the length is the take plus a short pause at each end |
| `say` | Must match the words in the script exactly. Captions use them |
| `take` | Seconds in the talking-head file. Choose it after watching both readings |
| `beside`, `card` | A card from `cards/` beside the speaker, or on its own |
| `pieces` | Seconds of the recording, in order. The last one fills the rest of the screen's time. `note` shows for 2 seconds: every cut that hides waiting says "Waiting time cut" |
| `masks` | Covers for the owner's name and picture. Place and size are percentages of the page. `from` and `to` are seconds in the recording, so a cover holds through every cut |
| `zooms` | Moves closer to a point. `from` and `to` are seconds in the screen's time. Covers move along |
| `clicks` | Seconds in the recording and a place on the page, or on the panel with `"panel": true`. The pointer glides there and a ring marks the click |

## Build, check and render

From this folder:

```sh
node build.ts
npx hyperframes@0.10.59 check
npx hyperframes@0.10.59 render -q looks --video-frame-format png -o renders/draft.mp4
npx hyperframes@0.10.59 render -q delivery --video-frame-format png -o renders/taughtly.mp4
```

`build.ts` stops with a list of fixes if a recording or take is too short, if the words differ from the script, or if the video reaches 3 minutes.

## When the talking head arrives

1. Put the nine files in `assets/talking-head`.
2. For each, make word times: `npx hyperframes transcribe assets/talking-head/<file> --model small.en`, and save the words as `<name>.words.json`.
3. Choose the better reading and set `take` in `shots.json`.
4. Move the screen pieces so each action lands on its words. The voice decides each part's length now, so pieces may need trimming or a longer hold.
5. Build, check, render the draft, and watch it with sound. Then render the delivery file.

Before handing over the final file, watch every second of the screens for a name, an email address or a picture of the owner, and for other companies' logos. Cuts are plain, and there is no music.

Upload `captions.srt` with the video, so people can also read them on YouTube.
