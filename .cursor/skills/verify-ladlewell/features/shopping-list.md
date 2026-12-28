# Shopping list

A household's shopping lists collect ingredients from recipes (merged and grouped by colour-coded aisle) and hand-typed items; ticking moves an item to "In the basket", and taking a recipe off removes only what it added.

## Sub-features

- `shop-from-recipe` adds a recipe's ingredients (scaled to the chosen servings) to a list.
- `shop-list-view` shows items grouped by aisle with the recipe each came from.
- `shop-tick` ticks an item into "In the basket" and back.
- `shop-manual` adds a typed item such as `2 lemons`.
- `shop-offline` keeps changes made without a connection on screen, also after leaving the list or reloading, and sends them from any page once it's back; changes to a list deleted meanwhile are given up with a message.
- `shop-sub-recipes` puts the ingredients of a recipe used in another on the list, or that recipe as one item to buy ready-made (`sub-recipes-week.mjs`).
- `shop-remove-recipe` takes a recipe off the list, removing only its amounts.

## How to get to it (user POV)

- Recipe page `/r/<slug>` → `Add to list` → `Add for <n>` (or `Add ingredients` when the recipe has no servings).
- Meal plan `/plan` → `Shop for the week` (see meal-plan.md).
- Sidebar `Shopping` → `/lists` → a list link → `/lists/<id>`.

## Driving it with Playwright (drive.mjs)

Preconditions:

- Baseline; no lists yet.

- **Add from recipe.** `page.goto('/')`, click `getByRole('link', { name: /Verify Tomato Soup/ })`, then `getByRole('button', { name: 'Add to list' })`, then `getByRole('button', { name: 'Add for 4' })`. With one or zero lists there is no list picker; with several a `List` select appears.
- **Open the list.** `page.goto('/lists')`, heading `Shopping lists`, click link `Groceries`. The region `Recipes on this list` contains `Verify Tomato Soup`; buttons `Got onion`, `Got olive oil` … exist, under aisle headings `MEAT & FISH`, `PANTRY`, `PRODUCE`.
- **Read back.** `api('/api/lists')` → find `Groceries` → `api('/api/lists/<id>')`: `items[].food` include olive oil, onion, tomatoes, chicken stock, salt; `recipes[].slug` includes `verify-tomato-soup`.
- **Tick.** Click `Got onion`; button `Put onion back` appears under `IN THE BASKET · 1`. Poll `api('/api/lists/<id>')` until the onion item has `checked: true`.
- **Manual item.** Fill textbox `Add item` with `2 lemons`, press Enter; a `Got lemons` button appears; read back shows food `lemons`, quantity 2.
- **Remove recipe.** Click `Take Verify Tomato Soup off this list` (confirm dialog is auto-accepted); recipe items disappear, `lemons` stays.
- **Offline.** `offline-list.mjs`: status `Offline · <n> saved`, the queue in `localStorage` under `ladlewell:queue:<id>:<user id>`.
- **Proof.** `shopping-from-recipe.mjs` covers add, view, read-back and tick: shots `01-recipe-page`, `05-list-with-items`, `07-onion-ticked`, JSON `06-list-stored`, `08-list-after-tick`.

## Gotchas

- The first `Add to list` creates the list `Groceries`; `/api/lists` is `[]` before it.
- Ticks and typed items are optimistic and queued for offline sync; the UI updates before the server does. Poll the API, do not assert on the UI alone.
- `Skip what's in my pantry` is checked by default in the add popover: pantry items are silently left out (see pantry.md).
- Without Organize → Add defaults the aisles come from built-in guesses; aisle names can differ after defaults are added.
- `Got <food>` uses the food name as stored (`tomatoes` plural, `onion` singular).
