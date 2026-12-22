# Style guide

> How Taughtly Recorder and the web pages look. Part of the [Taughtly docs](README.md).

Every value lives in [`packages/shared-ui/src/brand.css`](../packages/shared-ui/src/brand.css), and every shared part in the same package. Change them there, never in an app. The Jira page is the exception: it follows Atlassian's design system and colours ([design.md](design.md)) and shares only the icons.

## The idea: a dot and its trail

The Taughtly mark is a T whose stem ends in a record dot. The product draws the same shape. In the recorder, the solid header is the crossbar, the trail runs down through the steps, and the live dot sits at its tip. While something loads, the dot runs along a short trail.

The landing page tells the product's story with the same line. The recorder's straight trail runs down the page from the steps to the skill, the test and the answer, and the top of the footer draws the mark: a bar, a stem and the dot. Behind that, in two places, a faint bundle of loose strands recalls the movement of a hand before it becomes a straight line.

This is the only signature. Don't add a second one.

| From | What we took |
|---|---|
| Didit | Layered cards with fine borders, pill-shaped status, calm large headings, small mono labels, a connected list of steps, a dotted texture used rarely |
| Vercel | High-contrast single-colour actions, hairlines instead of shadows, tight and consistent corners, a strict spacing grid, visible structure lines |
| Resend, opencode | A deep graphite page with surfaces told apart by tone instead of outlines, light falling from above on one object, large calm type, dense product detail |
| Ours | The dot and trail, the header that turns solid while recording, the faint strands, the solid bar over hidden values, the two typefaces |
| Avoided | Either company's logo, artwork, palette or typeface (so no Geist), pill-shaped buttons, coloured gradients, glows behind text or buttons |

The test: beside a screenshot of Didit or Vercel, nobody should mistake ours for either.

## Colour

**Graphite is the interim choice** until the owner settles on a colour scheme: neutral greys with a faint cool tint (hue 262 in OKLCH), too slight to read as blue. Nothing is pure black or pure white, not even a button, a drawing or the opposite-theme section; `brand.test.ts` checks it. When a scheme is chosen, change `accent`, `record`, `problem` and `focus` in `brand.css`, with their `on-` partners. The icons, the store tile and the recorder's copied values must follow.

Each theme has twelve steps:

| Step | Dark | Light | Use it for |
|---|---|---|---|
| `sunken` | #0b0c0f | #dbdee3 | Wells: the footer, the recorder's step list, code |
| `canvas` | #111316 | #ebedf0 | The page |
| `surface` | #191b1f | #f6f7f9 | Cards on it |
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
- `pool` puts a wide, soft patch of light above what matters in a section. `stage` adds a bright line along the top of the window that opens the landing page.
- `lit` lets large headings catch the same light: brightest at the top.
- `grain` is a fine noise under everything, so soft light doesn't show bands.
- The page ends on the dot (`end-dot`), with the last of the light behind it.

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

- `title` sets large headings: weight 500, tight tracking, balanced lines. On the landing page the headline is 100 px and section headings are 56 px on a wide screen, so the jump from text is large.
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

Build each one inside `Drawing`, from these parts only:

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

- Two neighbouring sections never share a layout.
- The trail turns between sections with one corner size (`Turn`). On small screens it only runs down, on the left.
- One sentence says what a section means. The picture proves it.

## Icons

[Hugeicons](https://hugeicons.com) free set (MIT), always through `Icon`. Import icons by name from `@hugeicons/core-free-icons` so only those are bundled. Icons are decoration: the words beside them, or the button's label, carry the meaning. The recording dot and the stop square are drawn shapes, so they stay solid.

## Strands

Strands (`Strands` in `apps/web/src/landing`) are background only. People should notice them after the words and the product.

- They sit behind everything. Windows and cards in front are opaque, and the curve keeps clear of headings, text and buttons at every width.
- Thin lines, low contrast, no glow. Both ends fade out.
- They fade in once and then stay still.
- At most two on a page. Don't use them in the recorder.

## Motion

Motion shows how the product works, and answers what a person does. It never holds back reading, and nothing moves on its own beside text.

Use `ease-snap` for things that arrive and respond, `ease-travel` for things that cross the screen, and plain `ease` for colour. Animate only opacity, transform and clip-path, and the trail's stroke. The recorder's motion is unchanged: buttons shrink slightly when pressed (140 ms), new steps slide in 6 px (220 ms), and only the recording dot and the loading dot move on their own.

On the landing page:

- **Scenes.** Each product picture plays once, the first time it scrolls into view: the hero demo (about 6 s, then "Play it again"), the value becoming an input, the test landing on "Test passed", the chat in order and then the comment, the covered values, how long things last. Wrap one in `Scene` and mark its parts with the `m-` classes in `styles.css`, timed with `--at`, `--until` and `--for`.
- **Finished by default.** A scene rests in its finished state and is wound back only just before it comes up from below. So pages without scripts, links into the page, full-page screenshots and reduced motion all show the end state.
- **The trail follows reading.** Between sections, the trail draws itself down to the line people read at, a little below the middle of the screen, and carries the dot. It is tied to scrolling, so it never plays by itself, and the quiet trail under it is always complete.
- **Small answers.** The header condenses and gains its background as you scroll. Buttons darken or brighten on hover and shrink when pressed. Product cards catch a little light under the mouse (`Shine`). Copy and Download say what happened on the button itself.
- **Not:** a fade-up on every block, loops, parallax, or anything that delays text.
- Reduced motion shows every end state at once. Only the strands still fade in.
- Hover effects only for a mouse (`hover: hover` and `pointer: fine`).

## Do and don't

| Do | Don't |
|---|---|
| Write in sentence case | Add a small label above every heading |
| Let one thing stand out | Use a second accent, a coloured gradient or a glow behind text |
| Hang things on the trail only when they have an order | Use the trail as decoration |
| Test with long names at 320 px | Cut off numbers, dates or addresses |
| Check both themes | Copy a colour value into an app |

The badge and outline the recorder draws in a web page have copied values, because our stylesheet must not reach that page.
