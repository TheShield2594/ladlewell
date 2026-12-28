# Cook mode

Cook mode shows one step at a time full-screen with the plate inside a progress ring, picks timers out of the step text, can run several timers, and ends with "Done · I made this", which logs the cook in the kitchen journal.

## Sub-features

- `cook-open` opens cook mode from the recipe page or a timer chip.
- `cook-steps` moves between steps with buttons, step dots, the left and right arrow keys or swipes (up and down scroll).
- `cook-timer` starts a countdown taken from the step text. Timers belong to the whole app (`src/lib/timers.svelte.ts`): out of cook mode, a chip in the corner (`TimerDock`, list `Timer`) counts down and leads back to the step.
- `cook-ingredients` opens the ingredients drawer.
- `cook-made` logs "I made this" from the last step.

## How to get to it (user POV)

- Recipe page: chip `Cook`, or `Cook mode` next to the `Method` heading → `/r/<slug>/cook`.
- Recipe page step timer chip (`5 min timer`) → `/r/<slug>/cook?step=<n>`.
- Meal plan entry → `Cook <name>` → cook mode.

## Driving it with Playwright (drive.mjs)

Preconditions:

- Baseline; seed recipe has 3 steps: 5 minute timer, 20 minute timer, no timer.

- **Open.** `page.goto('/r/verify-tomato-soup')`, click `getByRole('link', { name: 'Cook mode' })`. Heading level 1 `Verify Tomato Soup`; region `Timer` visible; step 1 text visible.
- **Navigate.** `Previous step` is disabled on step 1. Click the icon button `Next step` (or `page.keyboard.press('ArrowRight')`); step 2 text visible. Nav `Steps` has buttons `Step 1`, `Step 2`, `Step 3`; on step 3 `Next step` is disabled.
- **Timer.** On step 1 or 2 click `Start` (the big button under the clock; it becomes `Pause`, then `Resume`, and `+1 min` appears). Read the big clock (the only text matching `^\d\d:\d\d:\d\d$`, format `00:05:00`) before and ~2.5 s after: it must decrease. A chip `<label> · mm:ss` for the running timer appears.
- **Ingredients.** Click `Ingredients`; complementary `Ingredients` lists the five foods; `Close` hides it.
- **Made it.** Go to `Step 3` and click `Done · I made this`; text `Enjoy it. Logged in your journal.` appears. Read back: reload `/r/verify-tomato-soup` (journal section shows today's entry) or `/timeline` (`1 entry`, link `Verify Tomato Soup`, text `Verify Cook made it`).
- **Journey:** `../journeys/cook-mode.mjs` covers all five sub-features; `../journeys/cook-timers.mjs` covers timers outside cook mode, in two tabs, and on the last step.

## Gotchas

- The big clock has no role or label; locate it by its `hh:mm:ss` text. The running-timer chip reads `<label> · mm:ss` and does not match that pattern.
- There is no journal API; the second view is the recipe page journal and `/timeline`.

- The page holds a screen wake lock and requests notification permission; headless Chromium denies notifications silently, so the notification side of a finished timer cannot be proven here. The chime can: count `OscillatorNode.start` calls (three per chime).
- A 20 minute timer is too long to finish in a journey; prove the countdown is moving, or use a recipe with a seconds-long step (`simmer for 10 seconds`) made through the API.
- `?step=<n>` is 0-based (`?step=1` opens the second step); check the visible step text, not the number.
- `Done · I made this` is on the last step, under the timer's own buttons when that step has one.
- Two buttons are named `Next step` on non-final untimed steps (the icon button and the big text button): use `.first()` or the keyboard.
