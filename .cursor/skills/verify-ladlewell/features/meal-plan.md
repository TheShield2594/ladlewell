# Meal plan

A household plans the week (breakfast through dessert) from a recipe page or the week view, adds note-only entries, rolls a random dinner, and turns the week into a shopping list in one tap.

## Sub-features

- `plan-from-recipe` plans a recipe for a day and meal from its page.
- `plan-week-view` shows the week with Previous/Next week.
- `plan-note` adds a note-only entry ("eating out").
- `plan-random` picks a random dinner for a day.
- `plan-shop` builds the shopping list for the week.

## How to get to it (user POV)

- Recipe page → `Add to plan` → day (date input `Day`) and `Meal` select → `Plan it`.
- Sidebar `Plan` → `/plan` (heading `This week`), `Previous week` / `Next week`.

## Driving it with Playwright (drive.mjs)

Preconditions:

- Baseline; plan is empty.

- **Plan from recipe.** `page.goto('/r/verify-tomato-soup')`, click `Add to plan`; date input labelled `Day` defaults to today, select `Meal` defaults to `dinner`; click `Plan it`.
- **Week view.** `page.goto('/plan')`; heading `This week`; link `Cook Verify Tomato Soup` exists in today's column.
- **Read back.** `api('/api/mealplans')` (defaults to today .. +6 days) contains an entry with `recipe: 'verify-tomato-soup'`, `meal: 'dinner'`, today's date.
- **Random dinner.** Click `Random dinner for <weekday>` (e.g. `Random dinner for Tue`); with one recipe it picks the seed recipe.
- **Shop for the week.** Click `Shop for the week` (it always skips pantry items); the list `Groceries` then holds the soup's ingredients (read back as in shopping-list.md).

## Gotchas

- The `Day` default comes from the server clock (`isoDate(new Date())`); near midnight it can differ from the browser's today. Assert the date from the read-back.
- `Fill the week` and `Random dinner` follow Rules and skip recently cooked recipes; with one seeded recipe results are deterministic, with more they are not.
- Day column labels are short localized weekday names (`Mon`, `Tue`…), from the `en-US` locale.
