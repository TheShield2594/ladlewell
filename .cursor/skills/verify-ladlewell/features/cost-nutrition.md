# Cost and nutrition from ingredients

Food records (Organize → Foods → edit → Price & nutrition) can hold:

- a price: an amount for a quantity of a unit (empty unit: per piece), in the site currency (Settings → Site);
- nutrition per 100 g, typed from a label or looked up at USDA FoodData Central (`USDA_API_KEY`, default `DEMO_KEY`);
- what one piece weighs, and what 1 ml weighs (water when empty), to move between pieces, weights and volumes.

A recipe page then shows **Cost** (per serving and in all, with how many ingredients have a price) and, when the
recipe has no nutrition of its own, **Nutrition … estimated**, per serving or for the whole recipe.

Journey: `journeys/cost-nutrition.mjs` prices oats and butter, then checks the flapjacks' cost
($2.50, $0.21 a serving, 2 of 3 ingredients), 156 kcal per serving, and that more servings scale only the total.
