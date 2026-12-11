# Pantry

The pantry tracks what the household has (amount, location, use-by, minimum), lets a user use one up, sends low items to the shopping list with Restock, and keeps pantry items off the list when shopping from a recipe.

## Sub-features

- `pantry-add` adds items from free text (`500 g rice`).
- `pantry-use` uses one / removes an item.
- `pantry-skip` leaves pantry items out of `Add to list`.
- `pantry-what-can-i-make` ranks recipes by what is on hand.

## How to get to it (user POV)

- Sidebar `Pantry` → `/pantry`, heading `Pantry`.
- Recipe page `Add to list` popover checkbox `Skip what's in my pantry`.

## Driving it with Playwright (drive.mjs)

Preconditions:

- Baseline; pantry empty, no shopping list.

- **Add.** `page.goto('/pantry')`, fill textbox `Item` (placeholder `Add: 500 g rice, 6 eggs, saffron…`) with `2 kg salt`, combobox `Location` with `Cupboard`, press Enter. A `Remove salt` button appears.
- **Read back.** `api('/api/pantry')` has `food: 'salt'`, `quantity: 2`, `unit: 'kg'`, `location: 'Cupboard'`.
- **Use one.** Click `Use one salt` (only shown when the item has a quantity); read back quantity `1` (it never goes below 0).
- **Skip when shopping.** On `/r/verify-tomato-soup` click `Add to list` and `Add for 4` with the pantry checkbox left on; the stored list has no `salt` item but has the other four.
- **Remove.** Click `Remove salt`; read back no longer has it.
- **Journey:** `../journeys/pantry.mjs` covers all of the above. `pantry-what-can-i-make` is not covered yet.

## Gotchas

- `Location` has a datalist, so its role is `combobox`; `getByRole('textbox', { name: 'Location' })` times out.

- Free-text parsing needs a recognizable unit; `1 kg salt` parses, `a bag of salt` becomes food `a bag of salt`.
- Pantry matching is by food name; without Organize defaults, plurals may not match (`tomato` vs `tomatoes`).
- The pantry is per household: a second household in the same instance sees a different pantry.
