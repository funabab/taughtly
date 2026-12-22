# Pictures for Devpost

> The thumbnail and five gallery pictures. Part of the [submission](../submission.md).

All are PNG, 2400 x 1600 (3:2) and well under 5 MB, as [Devpost asks for the thumbnail](https://help.devpost.com/article/126-taking-screenshots-or-image-gallery). It gives no size for gallery pictures.

| File | Text to paste under it | What it is |
|---|---|---|
| `thumbnail.png` | None. This is the project thumbnail | Headline with a real recorder screen, both results marked |
| `1-record.png` | The recorder writes down each step while you do the task. Practice site, made-up orders. | Real recorder on the real practice site |
| `2-mark.png` | Mark the answer on the page. It becomes the result of the skill. | Same |
| `3-check.png` | The recording becomes a draft. The typed order number is now an input, and you confirm it. | Still from the video's Jira recording, 22 December 2026 |
| `4-test.png` | A skill must find an answer you already know before it can be published. | Same, after a real test run |
| `5-ask.png` | Ask the Taughtly agent in Rovo. A real run on 22 December 2026. | Still from the video's Rovo recording. The owner's name and picture are covered |

Pictures 3 to 5 are stills from the video's recordings (`video/assets/screens`, not in git). Make them with the covers from `video/shots.json`, as `check-real.png`, `test-real.png` and `ask-real.png` in the screens folder:

```sh
cd docs/submission/video
C=0xE2E4E8; AV="drawbox=x=2780:y=14:w=88:h=82:color=${C}:t=fill"
ffmpeg -ss 20 -i assets/screens/06-jira.mp4 -frames:v 1 -vf "$AV" /tmp/screens/check-real.png
ffmpeg -ss 74 -i assets/screens/06-jira.mp4 -frames:v 1 -vf "$AV" /tmp/screens/test-real.png
ffmpeg -ss 93 -i assets/screens/09-rovo.mp4 -frames:v 1 -vf "$AV,drawbox=x=92:y=606:w=224:h=76:color=${C}:t=fill,drawbox=x=1312:y=1128:w=256:h=80:color=${C}:t=fill,drawbox=x=1312:y=1270:w=256:h=80:color=${C}:t=fill,drawbox=x=2144:y=1464:w=192:h=68:color=${C}:t=fill" /tmp/screens/ask-real.png
```

Colours, fonts and corners come from `packages/shared-ui/src/brand.css`, and the screens of pictures 1, 2 and the thumbnail from the current recorder. So nothing here needs restyling by hand. After a design change, make them again:

```sh
GALLERY=/tmp/screens pnpm exec playwright test --project=extension gallery
node docs/submission/pictures/build.ts /tmp/screens
```
