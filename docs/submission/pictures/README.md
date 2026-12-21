# Pictures for Devpost

> The thumbnail and five gallery pictures. Part of the [submission](../submission.md).

All are PNG, 2400 x 1600 (3:2) and well under 5 MB, as [Devpost asks for the thumbnail](https://help.devpost.com/article/126-taking-screenshots-or-image-gallery). It gives no size for gallery pictures.

| File | Text to paste under it | What it is |
|---|---|---|
| `thumbnail.png` | None. This is the project thumbnail | Headline with a real recorder screen, both results marked |
| `1-record.png` | The recorder writes down each step while you do the task. Practice site, made-up orders. | Real recorder on the real practice site |
| `2-mark.png` | Mark the answer on the page. It becomes the result of the skill. | Same |
| `3-check.png` | The recording becomes a draft. The typed order number is now an input, and you confirm it. | The app's real page and a real recording, shown outside Jira |
| `4-test.png` | A skill must find an answer you already know before it can be published. | Same. Nothing has been run in this picture |
| `5-ask.png` | Ask the Taughtly agent in Rovo. Drawing of a real run on 21 December 2026, with a changed web address. | The landing page's drawing. The picture says so |

**After filming,** replace `3-check.png`, `4-test.png` and `5-ask.png` with stills from the real Jira and Rovo recordings. They are stronger. Cover the name and picture first.

Colours, fonts and corners come from `packages/shared-ui/src/brand.css`, and the screens from the current app and recorder. So nothing here needs restyling by hand. After a design change, make them again:

```sh
GALLERY=/tmp/screens pnpm exec playwright test --project=extension gallery
node docs/submission/pictures/build.ts /tmp/screens
```
