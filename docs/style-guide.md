# Style guide

> How Taughtly Recorder and the web pages look. Part of the [Taughtly docs](README.md).

Every value lives in [`packages/shared-ui/src/brand.css`](../packages/shared-ui/src/brand.css), and every shared part in the same package. Change them there, never in an app. The Jira page is the exception: it follows Atlassian's design system and colours ([design.md](design.md)) and shares only the icons.

## The idea: a dot and its trail

The Taughtly mark is a T whose stem ends in a record dot. The product draws the same shape. In the recorder, the solid header is the crossbar, the trail runs down through the steps, and the live dot sits at its tip. While something loads, the dot runs along a short trail.

On the landing page a sequence of cursor outlines ends at the recording dot. The recorder example and installation steps use a straight trail to show the order of actions.

This is the only signature. Don't add a second one.

| From | What we took |
|---|---|
| Didit | Layered cards with fine borders, pill-shaped status, calm large headings, small mono labels, a connected list of steps, a dotted texture used rarely |
| Vercel | High-contrast single-colour actions, hairlines instead of shadows, tight and consistent corners, a strict spacing grid, visible structure lines |
| Resend, opencode | A deep graphite page with surfaces told apart by tone instead of outlines, light falling from above on one object, large calm type, dense product detail |
| Ours | The dot and trail, the header that turns solid while recording, the cursor trail, the solid bar over hidden values, the two typefaces |
| Avoided | Either company's logo, artwork, palette or typeface (so no Geist), pill-shaped buttons, coloured gradients, glows behind text or buttons |

The test: beside a screenshot of Didit or Vercel, nobody should mistake ours for either.

## Colour

**Graphite is the interim choice** until the owner settles on a colour scheme: neutral greys with a faint cool tint (hue 262 in OKLCH), too slight to read as blue. Nothing is pure black or pure white, not even a button, a drawing or the opposite-theme section; `brand.test.ts` checks it. When a scheme is chosen, change `accent`, `record`, `problem` and `focus` in `brand.css`, with their `on-` partners. The icons, the store tile and the recorder's copied values must follow.

Each theme has twelve steps:

| Step | Dark | Light | Use it for |
|---|---|---|---|
| `sunken` | #0b0c0f | #dbdee3 | Wells, the recorder’s step list and code |
| `canvas` | #111316 | #ebedf0 | The dark page and light browser toolbar |
| `surface` | #191b1f | #f6f7f9 | The light page and cards |
| `raised` | #222529 | #fbfcfd | Things on a card: rows, chips, plain buttons |
| `wash` | #2b2e33 | #e2e4e8 | Quiet fills inside a card |
| `line` | #34373c | #d3d6db | Dividers, where tone alone doesn't separate |
| `trail` | #575b62 | #9ea2a9 | The trail between sections |
| `line-strong` | #777c84 | #7c8088 | Field borders, which must be easy to see |
| `ink-faint` | #8a8e96 | #666a71 | Placeholders, line numbers, the least important words |
| `ink-soft` | #a5a9b1 | #585c64 | Supporting text |
| `ink-mid` | #c8cbd0 | #3e434a | Text a step below the main words |
| `ink` | #eff0f3 | #1b1e24 | Text, and the accent |

| Role | Use it for |
|---|---|
| `on-ink` | Text on a solid bar |
| `accent`, `on-accent` | The one next step on a screen, a marked result, section dots |
| `record`, `on-record` | "Recording now", and nothing else |
| `problem`, `on-problem` | Problems, and buttons that delete |
| `focus` | The keyboard focus ring |

Separate things by tone before reaching for a line: a card is a step brighter than the page, and what sits on it a step brighter again. Light and dark follow the person's system setting and get equal care. Text needs a contrast of 4.5 to 1, field borders and the focus ring 3 to 1. `brand.test.ts` checks both themes.

`flip` shows one part of a web page in the opposite theme. Use it once per page, for the statement that matters most.

### Light and depth

Light comes from above, everywhere. It is quiet: never glossy, never a glow round a card.

- `lifted` is a large picture of the product: a gradient from a lit top to the surface, a bright top rim (`--tl-rim`) and layered shadows (`--tl-shade`), with no border. One or two on a screen.
- `raised` is something on a card: one step brighter, with a lit top edge and a small shadow. `hollow` is the opposite, a field or well pressed into the card.
- `stage` adds a bright line along the top of the practice browser window in dark mode.
- `lit` lets large headings catch the same light: brightest at the top.
- `grain` is a fine noise under everything, so soft light doesn't show bands.

## States

Each state differs in shape, weight and words, so it still reads once colour is added, and for people who can't see that colour.

| State | Header or box | Trail | Toolbar | Badge in the page |
|---|---|---|---|---|
| Recording | Solid, inverted, with a pulsing dot | Ends in the pulsing dot | `REC`, white on black | Pulsing dot |
| Paused, or a page we skip | Dashed outline with a square | Breaks into dots, ends in a square | `II`, black on white | Square |
| Problem | Full border with a solid block holding a warning triangle | | | Triangle |
| No result yet | Heavy dashed box, like an empty slot | | | |
| Marked result | Heavy solid frame, larger value | Joined to the trail by a bar and a larger dot | | Tick |

The outline round a value being marked is a black line between two white ones, so it shows on light and dark sites.

## Type

| Font | Use |
|---|---|
| Schibsted Grotesk | Headings, and nothing below 18 px. 500 for large ones, 600 for small ones |
| Atkinson Hyperlegible Next | Everything else people read. 400 for text, 600 for buttons and names |
| Atkinson Hyperlegible Mono | Site addresses, step numbers, counts and codes |

The Braille Institute drew Atkinson so that similar letters are easy to tell apart, which suits a tool for checking recorded values. Schibsted Grotesk is firmer at large sizes, and its round full stops echo the record dot. All fonts are under the SIL Open Font License.

- `title` sets large headings: weight 500, tight tracking, balanced lines. On the landing page the headline is 100 px and section headings are 52 px on a wide screen, so the jump from text is large.
- `label-mono` is a small uppercase label. Use it rarely, for a list heading such as "On this page". Never put an address or typed text in capitals.
- The panel's text is 15 px and the web pages' is 17 px.

## Shape and space

| Token | Radius | Use |
|---|---|---|
| `rounded-chip` | 4 px | Small things inside a card |
| `rounded-control` | 6 px | Buttons, fields and notices |
| `rounded-card` | 12 px | Cards and the recording header |
| `rounded-full` | full | Status only: badges and dots |

Actions are rectangles and status is a pill, so the two are never confused. Space comes in steps of 4 px. Tone separates things first, hairlines second. Shadows belong to `lifted`, `raised` and the badge the recorder draws on someone else's page.

## Components

From `@taughtly/shared-ui`: `Button`, `IconButton`, `Card`, `Badge`, `Field` with `inputClass`, `Icon`, `Mark`, `TrailDot`, `Busy`, and `Drawing` with its parts.

- One `accent` button per screen. The others are `plain`, `quiet` or `danger`.
- `trail` draws the line. Set `--trail-x` to where it runs and hang things on it with `TrailDot`.
- `covered` is the solid bar over a hidden value. It looks the same everywhere.
- `dotted` fills an empty panel before anything is recorded.

## Pictures of the product

- Build them as live HTML and SVG from the product's own words, never as stretched screenshots. If the recorder or the Jira page changes, change the picture too.
- Show only what has happened for real, and say where. Practice data is named as practice data.
- Never copy Atlassian's logo or interface. Chat and work items stay generic.

## Illustrations

An illustration shows one thing that is hard to picture from the words: where to look, what goes where, or what can't happen. If the page is just as clear without it, leave it out.

For instructional illustrations, use `Drawing` with these parts. The landing page’s cursor trail is a separate brand graphic.

| Part | Means |
|---|---|
| `Path` | The way something goes |
| `Dot`, small | A stop on the way |
| `Dot kind="main"` | Where to look. At most one in a drawing |
| `Stop` | The way ends here and doesn't go on. Square, like a paused recording |
| `Frame`, `Outline` | Something on a screen, or a file or folder |
| `Frame blank` | A place still to be filled in, or something that can't happen |
| `Bar` | Text too small to read, or with `solid`, a solid part of the product |
| `Words` | What the person will read on their own screen, or the name of a step |

- The words beside it must say the same, because screen readers skip the drawing.
- Lines are 2 px. A drawing may shrink to fit but never grows.
- Flat and still: no shading, perspective, texture, motion, people, hands or robots.
- Colours come from the parts, so both themes work. Never set one by hand.
- Draw Chrome, Jira and websites as plain frames, without their logos or layouts.
- In a row of steps, every step gets a drawing of the same height, or none does.
- One drawing beside a piece of text. Never put one behind text, in a button or in a notice.
- Never put one beside or near the logo, or in a header.
- The recorder has none. It shows the real page, outlines the value being marked and says why a click was refused, which is clearer than a drawing.

## Landing page

- Put the headline, recorder link and demo together. The static cursor trail sits beside them on wide screens and below on phones. It is decorative, stays clear of the words and has no controls.
- Use the supplier order example throughout. Show the recording, let the reader try a mismatched result, then show a teammate asking Rovo about another order.
- Load the YouTube player only when someone chooses Watch demo. Give each feature video a play symbol on its thumbnail and show its duration. A click anywhere on the row opens the narrated recording. Keep the skill definition and MCP reference in expandable sections for admins.
- Use the opposite theme for recording privacy. End with the download and the steps to install the recorder.

## Icons

[Hugeicons](https://hugeicons.com) free set (MIT), always through `Icon`. Import icons by name from `@hugeicons/core-free-icons` so only those are bundled. Icons are decoration: the words beside them, or the button's label, carry the meaning. The recording dot and the stop square are drawn shapes, so they stay solid.

## Motion

Motion shows how the product works, and answers what a person does. It never holds back reading, and nothing moves on its own beside text.

Use `ease-snap` for things that arrive and respond, `ease-travel` for things that cross the screen, and plain `ease` for colour. Animate only opacity, transform and clip-path, and the trail's stroke. The recorder's motion is unchanged: buttons shrink slightly when pressed (140 ms), new steps slide in 6 px (220 ms), and only the recording dot and the loading dot move on their own.

On the landing page, the recording and chat examples can play once as they scroll into view. Keep the text readable and the sequence under three seconds. Use `Scene` and the `m-` classes with `--at` to set the timing. The finished picture is the default for reduced motion, direct links and pages without scripts.

The header condenses as you scroll. Buttons respond to presses. Use hover effects only for a mouse (`hover: hover` and `pointer: fine`). Hovering over a video row or focusing it with the keyboard plays a short muted preview once. Restore the poster when the preview ends or the reader moves away. With reduced motion the poster stays still. Keep the full videos under the reader’s control, with captions, Escape to close and focus returned to the trigger.

## Do and don't

| Do | Don't |
|---|---|
| Write in sentence case | Add a small label above every heading |
| Let one thing stand out | Use a second accent, a coloured gradient or a glow behind text |
| Hang things on the trail only when they have an order | Use the trail as decoration |
| Test with long names at 320 px | Cut off numbers, dates or addresses |
| Check both themes | Copy a colour value into an app |

The badge and outline the recorder draws in a web page have copied values, because our stylesheet must not reach that page.
