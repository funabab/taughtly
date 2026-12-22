# 0018: Demo clips of new features, and serving them with byte ranges

- Status: accepted
- Date: 2026-12-22
- Affects: the README, the website

## Context

The launch video does not show proof screenshots ([ADR 0011](0011-proof-screenshots.md)) or teaching by describing ([ADR 0012](0012-teach-by-describing.md)). Each needed a short silent clip for the README and the website, filmed on real screens, and a way to add the next feature's clip.

GitHub plays an MP4 inline only when it was uploaded through an issue or pull request comment, not from a path in the repository.

Static assets on Workers always answer with the whole file. Safari plays a `<video>` only when the server answers a `Range` request with `206 Partial Content`. A `Cache-Control` header on `/clips/*` did not change this: with a cache hit, Cloudflare still sent 200 and the whole file.

## Decision

- **One clip per feature, built from a JSON file** in `docs/clips/`, with the launch video's HyperFrames styles. `render.sh` makes the master and `encode.sh` makes a 1280x720 H.264 MP4 under 8 MB, a poster and a WebP preview. The website's "More of what skills can do" section lists the clips in `apps/web/src/landing/Latest.tsx`.
- **Each clip also has a narrated cut**, opened in a `<dialog>` from the silent loop, with controls, `preload="none"` and a WebVTT captions track. The cut is rendered without burned-in captions. The voice is made locally by Kokoro-82M (Apache-2.0) with its stock `af_heart` voice, so there is no cloud cost, no licence question for commercial use and no cloned voice. Captions are timed from the generated speech, not guessed.
- **The README shows the poster, linked to the MP4 on the website**, so nothing depends on GitHub's upload storage.
- **The web Worker runs first for `/clips/*`** (`assets.runWorkerFirst` and an `ASSETS` binding in `apps/web/cloudflare.config.ts`). The route `src/routes/clips.$file.ts` reads the asset and answers a range with 206, or 416 when it is past the end. Every other path is still served as a plain static asset.
- **The owner's name and avatar are covered while filming** by `docs/clips/cover.js`, and every master is checked with OCR at 4 frames a second before it is published.

## Evidence

On 22 December 2026, after deploying version `d092e289` of `taughtly-web`:

- `curl -H "Range: bytes=0-1" https://taughtly.devfunsho.me/clips/proof-links.mp4` returned 206 with `content-range: bytes 0-1/4787570`. `bytes=99999999-` returned 416. A missing clip returned 404.
- `/`, `/privacy`, `/terms` and `/taughtly-recorder.zip` returned 200, and `/install` returned 302. The recorder zip had the same SHA-256 as before the deploy.
- The unit tests in `apps/web/src/server/ranges.test.ts` cover a start and end, an open end, a suffix, a range past the end and a missing file.

## Consequences

- A clip request runs the Worker and reads the whole file (up to 8 MB) into memory to slice it. That is fine for two small clips. Large or many videos should move to R2, which answers ranges itself.
- The recordings behind each clip are not committed: they are large and show a real Jira site. Changing a clip's footage means filming it again.
