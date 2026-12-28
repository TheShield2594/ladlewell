# Ladlewell verification map

The maintained source for verifying Ladlewell's user-facing behavior. Read this index, then use the matching feature file as the recipe. Harness and helper usage are in `../SKILL.md`.

## Baseline preconditions

- Launched with `scripts/launch.sh` (own port in 4300-4399, own `LADLEWELL_DATA`, scheduler off).
- `scripts/doctor.sh` prints only `ok` lines.
- Signed in as `cook` / `verify-pass-123` (admin, household `home`), via the storage state `drive.mjs` loads.
- Seed recipe **Verify Tomato Soup** at `/r/verify-tomato-soup`: serves 4; ingredients `2 tbsp olive oil`, `1 onion, chopped`, `800 g tomatoes`, `500 ml chicken stock`, `1 tsp salt`; step 1 has a 5 minute timer, step 2 a 20 minute timer, step 3 (`Season with the salt and serve.`) none; tag `verify`.
- Nothing else: no shopping list (one named `Groceries` is created on first use), no meal plan entries, empty pantry, no foods/units records (Organize → Add defaults is not run).

## Driving conventions

- Journeys are `.mjs` files run with `scripts/drive.mjs <file>` or `scripts/run-journeys.sh <name>`; keep proven ones in `../journeys/`. Each assumes the baseline, so run each on a fresh launch (run-journeys.sh does).
- Roles and accessible names first (`getByRole`), then visible text. No CSS classes, no coordinates.
- Browser locale is `en-US`; labels below are the English strings.
- Start from the baseline. A journey that mutates shared seed data (deletes or edits the seed recipe) launches its own run.
- Wait for the element a form submit produces, or `networkidle`; never a fixed sleep.

## Proof and skip reporting

- A shot before and after the action, plus an ARIA snapshot of the result.
- Read the stored result back through `/api/*` (`api()` in a journey) or by reloading; save it with `save()`.
- Record RUN_ID, git rev and evidence path with the claim (`journey.log` has them).
- If a precondition is missing (e.g. no AI provider, no network for URL import), report the entry point as blocked with the error; do not prove it through a different entry point.

## Feature entry contract

Each feature file: H1 title, one paragraph, then exactly `Sub-features`, `How to get to it (user POV)`, `Driving it with Playwright (drive.mjs)`, `Gotchas`.

## Features

- [Shopping list](./shopping-list.md): recipe → list, merged aisles, ticking, manual items. Journeys: `../journeys/shopping-from-recipe.mjs`, `../journeys/offline-list.mjs` (changes made offline or over plain HTTP, a list deleted meanwhile).
- [Create a recipe](./recipe-create.md): paste text, save, scale; import from a link. Journeys: `../journeys/recipe-create.mjs`, `../journeys/editor-keeps-typing.mjs` (failed saves, leaving with changes, two people editing).
- [Cook mode](./cook-mode.md): step-by-step full screen, timers, "Done · I made this". Journeys: `../journeys/cook-mode.mjs`, `../journeys/cook-timers.mjs`.
- [Meal plan](./meal-plan.md): plan from a recipe, week view, notes, random dinner, shop for the week, copy last week, change a meal. Journeys: `../journeys/meal-plan.mjs`, `../journeys/sub-recipes-week.mjs`.
- [Pantry](./pantry.md): add, use one, skip pantry items when shopping, remove. Journey: `../journeys/pantry.mjs`.
- [Trash](./trash.md): delete, Undo, Trash page restore, delete for good. Journey: `../journeys/trash.mjs`.
- [Edit history](./edit-history.md): what each edit replaced, restore, undo the restore. Journey: `../journeys/edit-history.mjs`.
- [Two-step sign-in](./two-step-sign-in.md): set up with a code, sign in with the app's code or a recovery code, turn off. Journey: `../journeys/two-step-sign-in.mjs`.
- [Share target](./share-target.md): the manifest's Share-menu target, shared text and links, the Settings bookmarklet. Journey: `../journeys/share-target.mjs`.
- [Cost and nutrition](./cost-nutrition.md): prices and nutrition on foods, estimated cost and nutrition on recipes. Journey: `../journeys/cost-nutrition.mjs`.
- [Offline](./offline.md): installable app, offline banner, the offline page and its saved recipes, sign-out clearing. Journeys: `../journeys/offline.mjs`, `../journeys/small-pages.mjs` (compressed answers, the translation file kept for offline, the food filter's names, foods in Organize a page at a time).
- Across features: `../journeys/undo.mjs` (Undo for list items, the basket, pantry items and planned meals; the list and share links on a recipe page; what a share link shows), `../journeys/recipe-state.mjs` (nothing carries over between recipes, search and its Enter key, "Show more", exact amounts, print), `../journeys/other-scripts.mjs` (tags and PDFs in other alphabets), `../journeys/small-screens.mjs` (phone and tablet layouts, German included).

All journeys pass on fresh instances via `scripts/run-journeys.sh`, which CI runs on every push and pull request (the `journeys` job). Sub-features a journey does not cover are named in its header comment and in the feature file.

Not yet mapped: Import (Mealie backup via `npm run demo:mealie` → Import → From a file), Cookbooks, Organize, Timeline/journal, Settings (households, invites, API tokens, backups, webhooks, AI), `/explore`, PDF.
