# Meal plan

A household plans the week (breakfast through dessert) from a recipe page or the week view, adds note-only entries, rolls a random dinner, and turns the week into a shopping list in one tap.

## Sub-features

- `plan-from-recipe` plans a recipe for a day and meal from its page.
- `plan-week-view` shows the week with Previous/Next week.
- `plan-note` adds a note-only entry ("eating out").
- `plan-random` picks a random dinner for a day.
- `plan-shop` builds the shopping list for the week.
- `plan-copy` plans last week's meals again; `plan-edit` changes a planned meal's meal, servings and note.
- `plan-numbers` shows the week's cost and nutrition; `plan-week-start` is the household's first day of the week.

## How to get to it (user POV)

- Recipe page → `Add to plan` → day (date input `Day`) and `Meal` select → `Plan it`.
- Sidebar `Plan` → `/plan` (heading `This week`), `Previous week` / `Next week`.

## Driving it with Playwright (drive.mjs)

Preconditions:

- Baseline; plan is empty.

- **Plan from recipe.** `page.goto('/r/verify-tomato-soup')`, click `Add to plan`; date input labelled `Day` defaults to today, select `Meal` defaults to `dinner`; click `Plan it`.
- **Week view.** `page.goto('/plan')`; heading `This week`; link `Cook Verify Tomato Soup` exists in today's column.
- **Read back.** `api('/api/mealplans')` (defaults to today .. +6 days) contains an entry with `recipe: 'verify-tomato-soup'`, `meal: 'dinner'`, today's date.
- **Note entry.** In a day's region (named by its weekday, e.g. `Thu`) click `Add`; a dialog `Add to <Weekday>` opens; fill the input with placeholder `Or just a note: leftovers, eating out…` and click `Add` (exact). The day shows `Eating out`; read back has an entry with `title: 'Eating out'` and no `recipe`.
- **Random dinner.** Click `Random dinner for <weekday>` (e.g. `Random dinner for Tue`); with one recipe it picks the seed recipe, and the region gets a `Cook Verify Tomato Soup` link.
- **Shop for the week.** Click `Shop for the week` (it always skips pantry items); the list `Groceries` then holds the soup's ingredients (read back as in shopping-list.md).
- **Journey:** `../journeys/meal-plan.mjs` covers the first five sub-features; `../journeys/sub-recipes-week.mjs` covers copying, editing, the week's first day and buying a sub-recipe ready-made. It reads `/api/mealplans?start=2000-01-01&end=2100-01-01` because the default window (today..+6) can miss the plan week's earlier days.

## Gotchas

- The `Day` default comes from the server clock (`isoDate(new Date())`); near midnight it can differ from the browser's today. Assert the date from the read-back.
- `Fill the week` and `Random dinner` follow Rules and skip recently cooked recipes; with one seeded recipe results are deterministic, with more they are not.
- Each day is a `<section aria-label="<weekday>">`, so `getByRole('region', { name: 'Thu' })` works. `Add` appears once per day, so scope it to the day.
- Day column labels are short localized weekday names (`Mon`, `Tue`…), from the `en-US` locale.
