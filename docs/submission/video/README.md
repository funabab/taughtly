# Video project

> Turns the owner's recordings and the ready-made cards into the finished video. Part of the [submission](../submission.md). The words and clicks are in the [script](../video.md).

Everything about the cut is in `shots.json`: order, length, words, and which seconds of each recording to use. `build.ts` turns it into a [HyperFrames](https://hyperframes.heygen.com) page and `captions.srt`. Colours, fonts and corners come from `packages/shared-ui/src/brand.css`; after a design change, run the build again. A shot without a recording shows a labelled placeholder, so the video can be rendered at any time.

You need Node 26, FFmpeg and `pnpm install`.

## Add the recordings

1. Put screen recordings in `assets/footage` and voice files in `assets/voice`, with the names from the [script](../video.md#files-to-give-me). Any format works. Git ignores both folders.
2. Choose the seconds to use in `shots.json`:

   ```json
   "parts": [
     { "from": 2, "to": 11 },
     { "from": 34, "note": "Waiting time cut" }
   ],
   "masks": [{ "x": 94, "y": 9, "w": 5, "h": 5 }],
   "zooms": [{ "from": 3, "to": 9, "x": 75, "y": 50, "scale": 1.5 }]
   ```

   | Setting | Meaning |
   |---|---|
   | `parts` | Pieces of the recording, in seconds from its start. The last one fills the rest of the shot |
   | `note` | Shown for 2 seconds. Use it at every cut that hides waiting |
   | `masks` | Solid bars over a name or picture. Place and size are percentages of the screen. `from` and `to` are optional seconds in the shot |
   | `zooms` | Moves closer to a point. `from` and `to` are seconds in the shot. Masks move along |

3. Build, check and render, from this folder:

   ```sh
   node build.ts
   npx hyperframes@0.10.59 check
   npx hyperframes@0.10.59 render --quality draft --output renders/draft.mp4
   npx hyperframes@0.10.59 render --quality delivery --output renders/taughtly.mp4
   ```

`build.ts` stops with a list of fixes if a recording or voice file is too short or long, or if the words differ from the script. `check` warns about still pictures while there are placeholders.

## Cut plan

| Shot | Start | Length | Picture | How to cut it |
|---|---|---|---|---|
| 1 | 0:00 | 10 s | `01-question` | One piece. Cover the reporter's name and the picture at the top right |
| 2 | 0:10 | 5 s | Title card | Ready |
| 3 | 0:15 | 17 s | `03-record` | One piece. Zoom to the recorder when the steps appear |
| 4 | 0:32 | 14 s | `04-mark` | One piece |
| 5 | 0:46 | 12 s | `05-send` | Cut the typing of the name if it's slow |
| 6 | 0:58 | 17 s | `06-create` | Zoom to "Check what we understood" |
| 7 | 1:15 | 22 s | `07-test` | Two pieces: up to **Run test**, then "Test passed". Add the note |
| 8 | 1:37 | 9 s | `08-publish` | One piece |
| 9 | 1:46 | 21 s | `09-ask` | Zoom to the chat. Keep the choice of agent and the approval |
| 10 | 2:07 | 12 s | `10-answer` | Cut the wait and add the note. Zoom to the answer |
| 11 | 2:19 | 19 s | `11-note` | Two pieces: the approval in Rovo, then the note in Jira. Cover the name and picture beside it |
| 12 | 2:38 | 12 s | How it works | Ready |
| 13 | 2:50 | 5 s | End card | Ready |

Cuts are plain, without transitions. There is no music, so there are no rights to clear.

Before handing over the final file, look at every second of shots 1 and 6 to 11 for a name, an email address or a picture of the owner, and for other companies' logos in Jira's sidebar.

Upload `captions.srt` with the video, so people can also read them on YouTube.
