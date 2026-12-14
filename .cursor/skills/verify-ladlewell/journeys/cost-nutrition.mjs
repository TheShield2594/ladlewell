// Feature: cost-nutrition (prices and nutrition on food records; estimated cost and nutrition on recipes).
// The USDA lookup needs outbound network, so values are typed in as from a label.
export default async ({ page, step, shot, expect }) => {
  step('a recipe with two foods, no nutrition of its own');
  const text = 'Cost Flapjacks\nServes 12\n\nIngredients\n250g oats\n125g butter\n1 pinch salt\n\nMethod\n1. Bake for 20 minutes.';
  await page.goto('/r/new?text=' + encodeURIComponent(text));
  await page.getByRole('button', { name: 'Sort it out' }).click();
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await page.getByRole('heading', { level: 1, name: 'Cost Flapjacks' }).waitFor();
  expect(!(await page.getByRole('heading', { name: 'Cost', exact: true }).count()), 'no cost before any food has a price');

  const priceFood = async (food, amount, quantity, unit, calories) => {
    await page.goto('/organize?tab=foods');
    await page.getByRole('button', { name: `More about ${food}` }).click();
    const form = page.locator('form[action="?/food"]');
    await form.getByText('Price & nutrition').click();
    await form.getByRole('textbox', { name: 'Price in USD' }).fill(amount);
    await form.getByRole('textbox', { name: 'Quantity' }).fill(quantity);
    await form.getByRole('textbox', { name: 'Unit (empty: each)' }).fill(unit);
    await form.locator('input[name=n_calories]').fill(calories);
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Saved.').waitFor();
  };

  step('give oats and butter a price and calories in Organize → Foods');
  await priceFood('oats', '2', '1', 'kg', '389');
  await priceFood('butter', '4', '250', 'g', '717');
  await shot('food-editor');

  step('the recipe shows what it costs and its estimated nutrition');
  await page.goto('/r/cost-flapjacks');
  const cost = page.locator('section[aria-labelledby=cost-h]');
  await cost.waitFor();
  const costText = await cost.innerText();
  expect(costText.includes('$0.21 a serving') && costText.includes('about $2.50 in all'), 'cost $2.50 in all, $0.21 a serving');
  expect(costText.includes('2 of 3 ingredients'), 'says 2 of 3 ingredients are priced');
  const nutrition = page.locator('section', { has: page.getByRole('heading', { name: /Nutrition/ }) });
  const nText = await nutrition.innerText();
  expect(nText.includes('per serving, estimated') && nText.includes('156 kcal'), 'estimated 156 kcal per serving');
  await shot('recipe-estimate');

  step('more servings scale the total, not the per-serving cost');
  await page.getByRole('button', { name: 'More servings' }).click();
  expect((await cost.innerText()).includes('$0.21 a serving') && (await cost.innerText()).includes('$2.71'), 'total scales to 13 servings');
};
