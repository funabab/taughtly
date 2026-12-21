# Style guide

> How Taughtly Recorder and the web pages look. Part of the [Taughtly docs](README.md).

Every value lives in [`packages/shared-ui/src/brand.css`](../packages/shared-ui/src/brand.css), and every shared part in the same package. Change them there, never in an app. The Jira page is the exception: it follows Atlassian's design system ([design.md](design.md)) and shares only the icons.

The look is calm, layered surfaces with fine borders, round shapes and one green. Light and dark follow the person's system setting and get equal care.

## Colour

| Role | Use it for |
|---|---|
| `canvas`, `surface`, `wash` | The page, cards on it, and quiet fills inside a card |
| `line` | Card and button borders |
| `line-strong` | Field borders, which must be easy to see |
| `ink`, `ink-soft` | Text and supporting text |
| `accent`, `on-accent` | The one next step on a screen, and a marked result |
| `accent-text`, `accent-wash` | Links, icons, and the fill behind good news |
| `record`, `on-record` | "Recording now", and nothing else |
| `danger-text`, `danger-wash` | Problems, and buttons that delete |

- The green is ours: a chalkboard green, for a product about teaching.
- **Solid red means recording.** A deleting button gets the pale red fill instead.
- Colour never carries a meaning alone. Recording is also a round, pulsing dot and the word. Not recording is a square and the word.
- Text needs a contrast of 4.5 to 1 and field borders 3 to 1. `brand.test.ts` checks both themes.

## Type

| Font | Use |
|---|---|
| Onest | Everything people read. 400 for text, 500 for buttons and labels, 600 for headings |
| Spline Sans Mono | Site addresses, step numbers, counts and codes |

- `title` sets large headings: weight 600, tight tracking, balanced lines.
- `label-mono` is a small uppercase label. Use it rarely, for a list heading such as "On this page". Never put an address or typed text in capitals.
- The panel's text is 15 px and the web pages' is 17 px.

Both fonts are under the SIL Open Font License.

## Shape and space

| Token | Radius | Use |
|---|---|---|
| `rounded-full` | full | Buttons, badges, step numbers |
| `rounded-chip` | 8 px | Notes inside a card |
| `rounded-field` | 14 px | Fields, notices, a marked result |
| `rounded-card` | 20 px | Cards and the recording header |
| `rounded-sheet` | 28 px | The panel's bottom sheet and the frame round a picture |

An inner radius is always smaller than the one around it. Cards sit 12 px from the panel's edge and 12 px apart, with 16 px inside. Borders separate things. Shadows are nearly invisible, and dark mode has none on cards.

## Components

From `@taughtly/shared-ui`: `Button`, `IconButton`, `Card`, `Badge`, `Field` with `inputClass`, `Icon` and `Mark`.

- One `accent` button per screen. The others are `plain`, `quiet` or `danger`.
- `covered` is the solid bar over a hidden value. It looks the same everywhere.
- `dotted` means nothing is recorded here: an empty panel, or a gap in the steps. The home page uses it once, behind the picture.

## Icons

[Hugeicons](https://hugeicons.com) free set (MIT), always through `Icon`. Import icons by name from `@hugeicons/core-free-icons` so only those are bundled. Icons are decoration: the words beside them, or the button's label, carry the meaning. The recording dot and the stop square are drawn shapes, so they stay solid.

## Motion

- Buttons shrink slightly when pressed (140 ms). New steps slide in 6 px (220 ms).
- Only the recording dot moves on its own.
- Use `ease-snap`, and animate only opacity, transform and colour.
- Reduced motion turns all of it off.

## Do and don't

| Do | Don't |
|---|---|
| Write in sentence case | Add a small label above every heading |
| Let one thing stand out | Use a second accent, a gradient or a glow |
| Test with long names at 320 px | Cut off numbers, dates or addresses |
| Check both themes | Copy a colour value into an app |

The badge the recorder draws in a web page is the one place with copied values, because our stylesheet must not reach that page.
