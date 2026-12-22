---
name: Ladlewell
description: A calm, self-hosted recipe keeper that looks like a well-kept cookbook on a warm table.
colors:
  ink: "#111010"
  ink-2: "#3a3532"
  ink-3: "#675d56"
  ink-4: "#a39589"
  cream: "#fffaef"
  paper: "#fbf1e6"
  blush: "#f5e2d4"
  blush-2: "#efd5c3"
  line: "rgba(17, 16, 16, 0.14)"
  line-strong: "rgba(17, 16, 16, 0.55)"
  ember: "#e0683c"
  ember-soft: "#f2b38a"
  sage: "#6f7d5c"
  danger: "#a63a2b"
  dark-page: "#171311"
  dark-surface: "#211b18"
  dark-raised: "#2b231f"
  dark-text: "#f6ead9"
  dark-text-2: "#e3d3c0"
  dark-muted: "#b9a998"
  dark-band: "#120e0c"
typography:
  welcome-headline:
    fontFamily: "Playfair Display, Iowan Old Style, Georgia, serif"
    fontSize: "clamp(46px, 8.1vw, 124px)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.03em"
  welcome-section:
    fontFamily: "Playfair Display, Iowan Old Style, Georgia, serif"
    fontSize: "clamp(30px, 3.6vw, 50px)"
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Playfair Display, Iowan Old Style, Georgia, serif"
    fontSize: "clamp(28px, 4vw, 40px)"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Playfair Display, Iowan Old Style, Georgia, serif"
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.15
  clock:
    fontFamily: "Italiana, Playfair Display, Georgia, serif"
    fontSize: "clamp(54px, 13vw, 96px)"
    fontWeight: 400
    lineHeight: 1
  recipe:
    fontFamily: "Playfair Display, Iowan Old Style, Georgia, serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.6
  body:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
  control:
    fontFamily: "Playfair Display, Iowan Old Style, Georgia, serif"
    fontSize: "16px"
    fontWeight: 400
    letterSpacing: "0.04em"
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "13px"
    fontWeight: 400
rounded:
  sm: "8px"
  control: "10px"
  md: "14px"
  lg: "26px"
components:
  button:
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "44px"
  button-solid:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "44px"
  chip:
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "34px"
  card:
    backgroundColor: "{colors.cream}"
    rounded: "{rounded.lg}"
  input:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 14px"
    height: "44px"
---

# Design System: Ladlewell

The tokens live in `src/app.css`; that file wins if this one disagrees with it.

## Overview

**Creative North Star: "The well-kept cookbook"**

A cream page on a blush tablecloth, set in a cookbook serif, with the plate as the only thing that shows off. The app is used at a stove or in a shop, often one-handed, so the calm serves legibility: one thing at a time, big enough to read from a step away.

The food brings the colour. Everything around it is ink, cream and blush, plus one ember accent that means heat.

**Key characteristics:**
- Round plates photographed from above, with a deep soft shadow
- Dotted leaders joining a thing to its amount
- Playfair for anything you would find in a cookbook, Inter for the interface around it
- One ember accent, for time and progress
- Light and dark themes with equal standing

## Colors

Warm neutrals with a single hot accent.

### Primary
- **Ember** (#e0683c): heat. Timer rings, progress, focus outlines, the broth in the logo.
- **Ember soft** (#f2b38a): text selection.

### Neutral
- **Blush** (#f5e2d4): the page.
- **Cream** (#fffaef): sheets, cards and fields that sit on the page.
- **Paper** (#fbf1e6): a quieter band between the two.
- **Blush deep** (#efd5c3): tags and placeholder plates.
- **Ink** (#111010), **Ink 2** (#3a3532), **Ink 3** (#6e645d): headings and controls, long prose, secondary text.
- **Ink 4** (#a39589): decoration, tracks and struck-through items only. It is too light to read as text (2.3:1 on blush).
- **Line** and **Line strong**: ink at 14% and 55%. Hairlines, and the outline of anything you can press.

### Secondary
- **Danger** (#a63a2b): deleting and errors.
- **Sage** (#6f7d5c): produce. Aisle swatches may use other muted food colours.

Dark mode swaps the same variables under `:root[data-theme='dark']`: page #171311, surfaces #211b18, text #f6ead9, muted text #b9a998. Ember stays as it is. The welcome page's cook band and command box (#120e0c) are dark in both themes.

Aisle swatches also include dairy yellow (#c9a227) and cupboard brown (#8a6a4f).

### Named rules
**The Ember Means Heat Rule.** Ember marks time, progress and focus. It is not a decoration, a heading colour or a full stop. At 2.6:1 on blush it also can't carry body text: use `--ember-text` for words and `--focus` for focus rings.

**The Semantic Variable Rule.** Components use `--bg`, `--surface`, `--text`, `--muted` and `--line`, so both themes work without extra code. Fixed colours belong only to a band that is dark in both themes, which redefines those variables for itself.

## Typography

**Headings and recipe text:** Playfair Display. **Clocks and step numbers:** Italiana. **Interface and prose:** Inter Variable. All are self-hosted through Fontsource.

### Hierarchy
- **Welcome headline** (400, clamp(46px, 8.1vw, 124px), line-height 1, -0.03em): the welcome page only.
- **Welcome section** (500, clamp(30px, 3.6vw, 50px), 1.1): the welcome page only.
- **Headline** (500, clamp(28px, 4vw, 40px), 1.15): one per screen.
- **Title** (500, 24px, or 19px for a sub-title).
- **Recipe** (400, 16 to 17px, 1.5 to 1.6): ingredients, steps, dish names, buttons.
- **Clock** (Italiana, up to 96px): countdowns.
- **Body** (Inter 400, 15px in the app, 17px at 1.65 for long prose, up to about 65 characters a line).
- **Small** (Inter, 13 to 14px): details and hints.
- **Code** (system monospace): commands and variable names only.

The app also has an uppercase `.eyebrow` label for data such as weekdays. It labels data; it does not sit above headings.

### Named rules
**The One Voice Rule.** A heading is set in one style from start to finish. No italic second line, no coloured last word.

**The Italic Rule.** Italic marks a dish's name in a sentence, or something not there yet ("Eating out"). It is never emphasis for its own sake.

## Layout

- App pages: up to 1180px wide, side padding clamp(16px, 4vw, 40px), 120px clear at the bottom for the phone bar.
- Welcome page: up to 1440px wide, side padding clamp(16px, 5vw, 72px), clamp(72px, 9vw, 128px) between sections.
- Common gaps: 8, 10, 12, 16, 22 and 28px. More space above a heading than below it.
- Two-column recipe layouts fold at 900px, small grids at 640px. Pages never scroll sideways.
- On phones, a seven-column week becomes a day-by-day list, and leader rows with long values stack.

## Elevation & Depth

Mostly flat: cream on blush does the separating. Shadows are warm brown, soft and always fall downwards.

- **Sheet** (`0 1px 2px rgba(60,35,20,.06), 0 8px 30px rgba(60,35,20,.08)`): cards and popovers.
- **Plate** (`0 18px 40px rgba(40,22,10,.28), 0 4px 10px rgba(40,22,10,.18)`): full-size plates. Thumbnails use a scaled-down one, because the full shadow smudges at that size.

**The Plate Is The Heaviest Thing Rule.** Nothing casts a deeper shadow than the food.

## Shapes

- **Circles** belong to plates, the timer ring and icon buttons.
- **26px** for sheets and cards, **14px** for smaller panels, **10px** for buttons and fields, **8px** for chips and small buttons, and a full pill for ingredient tags. Checkboxes and swatches take 3 to 5px.
- Outlines are 1px. Icons come from `Icon.svelte`: a 24px grid, 1.6 stroke, round ends.

## Components

### Buttons
Quiet, like something printed. Playfair at 16px, 44px high, 1px strong outline, 10px corners. The solid version is ink with cream text, for the one main action in view. Hover tints the background by 6%; press moves it down 1px; disabled drops to 45% opacity. `.sm` is 34px high, `.ghost` has no outline.

### Chips
34px high with 8px corners, for times, filters and timers. Selected chips fill with the surface colour and take an ink outline.

### Cards and sheets
Cream, 26px corners, the sheet shadow. Never a card inside a card.

### Fields
Cream, 10px corners, 44px high, with a 1px `--field` edge that keeps 3:1 against the page. Focus gives an ink outline and an ember ring. Every field has a label or an `aria-label`; a placeholder is not one. Text is at least 16px on touch screens, so phones don't zoom in.

### Phone navigation
Up to 900px: a header bar (the logo on the four tabs, a back button everywhere below them), a floating tab bar with New recipe in the middle, and a More sheet for the rest. `goBack` returns to where you were with scroll and filters kept. A page with its own bottom bar hides the tabs.

### Sheets
`.phone-sheet` with `use:overlay`. Panels, menus and pickers rise from the bottom on phones and close by swipe, tapping outside, Escape or Android back. Focus moves in, stays in, and returns to the button that opened it; the overlay adds a Close button for keyboards and screen readers. On wide screens the same markup is a popover, or a centred dialog with `.dialog`.

### Leader rows (signature)
`.leader`: the thing in Playfair, a dotted rule, then the amount with tabular figures. For any pair of thing and amount, or question and short answer.

### Plate (signature)
`Plate.svelte`: a round photo from above. Without a photo, a cream plate with the ladle on it. A photo may turn slowly or settle into place, but its content stays readable.

### Heat ring (signature)
Cook mode's timer: a ring with a gap at the top, around the plate, filling with ember as time passes. The clock below or beside it is in Italiana.

### Motion
Ease with `cubic-bezier(0.2, 0.7, 0.2, 1)`; 0.2s for controls, about 1.1s for a plate being set down. One such moment a screen. Everything is still under `prefers-reduced-motion`, and nothing waits for a script or a scroll to become visible.

## Do's and Don'ts

### Do:
- **Do** show the product working: real rows, real timers, amounts that recalculate, using the app's own code.
- **Do** keep an example consistent: a dish's ingredients match its shopping list and what the pantry is missing.
- **Do** say plainly what something does. "Shop for the week builds one list" beats a slogan.
- **Do** keep touch targets at 44px where there is room, and never under 34px.
- **Do** hold WCAG 2.2 AA in both themes: 4.5:1 for text, 3:1 for field edges and focus rings, a visible focus on every control, one `h1` a page with headings in order, `role="alert"` on errors and `role="status"` on saved messages.
- **Do** give every drag or swipe a button that does the same.
- **Do** let people zoom. Never set `maximum-scale` or `user-scalable=no`.
- **Do** check both themes, and 390px as well as 1440px.

### Don't:
- **Don't** set the second line of a heading in italics or another colour.
- **Don't** use scrolling banners, outlined giant words or ghosted wordmarks.
- **Don't** put a small uppercase label or a numeral above a heading.
- **Don't** build grids of big numbers with small captions.
- **Don't** tilt screenshots, or float badges and glows around a photo.
- **Don't** fade every section in on scroll.
- **Don't** write "Not this. Not that. Just this."
