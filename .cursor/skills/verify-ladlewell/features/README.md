# Ladlewell verification map

The maintained source for verifying Ladlewell's user-facing behavior. Read this index, then use the matching feature file as the recipe. Harness and helper usage are in `../SKILL.md`.

## Baseline preconditions

- Launched with `scripts/launch.sh` (own port in 4300-4399, own `LADLEWELL_DATA`, scheduler off).
- `scripts/doctor.sh` prints only `ok` lines.
- Signed in as `cook` / `verify-pass-123` (admin, household `home`), via the storage state `drive.mjs` loads.
- Seed recipe **Verify Tomato Soup** at `/r/verify-tomato-soup`: serves 4; ingredients `2 tbsp olive oil`, `1 onion, chopped`, `800 g tomatoes`, `500 ml chicken stock`, `1 tsp salt`; step 1 has a 5 minute timer, step 2 a 20 minute timer, step 3 (`Season with the salt and serve.`) none; tag `verify`.
- Nothing else: no shopping list (one named `Groceries` is created on first use), no meal plan entries, empty pantry, no foods/units records (Organize → Add defaults is not run).

## Driving conventions

- Journeys are `.mjs` files run with `scripts/drive.mjs <file>`; keep proven ones in `../journeys/`.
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

- [Shopping list](./shopping-list.md): recipe → list, merged aisles, ticking, manual items. **Proven:** `../journeys/shopping-from-recipe.mjs`.
- [Create a recipe](./recipe-create.md): paste text, write by hand, import from a link.
- [Cook mode](./cook-mode.md): step-by-step full screen, timers, "Done · I made this".
- [Meal plan](./meal-plan.md): plan from a recipe, week view, notes, shop for the week.
- [Pantry](./pantry.md): add items, use one, skip pantry items when shopping.

The selectors in recipe-create, cook-mode, meal-plan and pantry were smoke-checked against a live instance at rev 519c7b8 (paste+save, pantry add, plan+shop, cook timer and made-it all passed) but have no committed journey yet: write one in `../journeys/` the first time you rely on them.

Not yet mapped: Import (Mealie backup via `npm run demo:mealie` → Import → From a file), Cookbooks, Organize, Timeline/journal, Settings (households, invites, API tokens, backups, webhooks, AI), share links and `/explore`, PDF/print.
