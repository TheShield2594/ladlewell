// Feature: scaling (servings, a multiple, an ingredient you have, another pan) and what carries into cook mode:
// the amounts, the units (inside the steps too), the text size, and all of it offline.
export default async ({ page, step, shot, api, expect }) => {
  const recipe = '/r/verify-tomato-soup';
  const lines = () => page.locator('.ings .leader').allInnerTexts().then((x) => x.map((s) => s.replace(/\s+/g, ' ')));

  step('more servings on the recipe, then cook mode shows the same amounts');
  await page.goto(recipe);
  const more = page.getByRole('button', { name: 'More servings' });
  for (let i = 0; i < 4; i++) await more.click();
  expect((await lines()).some((l) => l.includes('1600 g')), 'tomatoes doubled on the recipe');
  await page.getByRole('link', { name: 'Cook mode' }).click();
  await page.waitForURL(/\/cook#scale=2$/);
  await page.getByText('For 8', { exact: true }).waitFor();
  await page.locator('.uses').getByText('4 tbsp').waitFor();
  await page.getByRole('button', { name: 'Ingredients' }).click();
  const drawer = page.getByRole('dialog', { name: 'Ingredients' });
  await drawer.getByText('1600 g').waitFor();
  await shot('cook-doubled');
  await drawer.getByRole('button', { name: 'Close' }).click();

  step('larger text, kept after a reload along with the scale');
  const size = () => page.locator('.step .text').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const before = await size();
  await page.getByRole('button', { name: 'Text size: 1 of 3' }).click();
  await page.getByRole('button', { name: 'Text size: 2 of 3' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Text size: 3 of 3' }).waitFor();
  expect((await size()) > before * 1.5, 'the step text grew and stayed');
  await page.getByText('For 8', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Text size: 3 of 3' }).click();

  step('back on the recipe the amounts are still doubled');
  await page.getByRole('link', { name: 'Leave cook mode' }).click();
  await page.getByRole('heading', { level: 1, name: 'Verify Tomato Soup' }).waitFor();
  await page.getByRole('group', { name: 'Servings' }).getByText('8').waitFor();

  step('scale by a multiple, by an ingredient and for another pan');
  await page.getByRole('button', { name: 'Scale…' }).click();
  const panel = page.getByRole('dialog', { name: 'Scale the recipe' });
  await panel.getByRole('button', { name: '½×' }).click();
  await panel.getByText('serves 2').waitFor();
  await panel.getByRole('combobox', { name: 'Ingredient' }).selectOption({ label: 'tomatoes' });
  await panel.getByRole('textbox', { name: 'Amount you have' }).fill('1200');
  await panel.getByRole('button', { name: 'Set', exact: true }).first().click();
  await panel.getByText('serves 6').waitFor();
  expect((await lines()).some((l) => l.includes('1200 g')), 'scaled to the tomatoes on hand');
  await shot('scale-panel');
  const across = panel.getByRole('textbox', { name: 'Across' });
  await across.nth(0).fill('20');
  await across.nth(1).fill('40');
  await panel.getByRole('button', { name: 'Set 4×' }).click();
  await panel.getByText('serves 16').waitFor();
  await panel.getByRole('button', { name: 'Done' }).click();

  step('a recipe with no serving count scales, and US units reach inside its steps');
  const made = await page.request.post('/api/recipes', { data: { name: 'Verify Traybake', ingredients: ['200 g flour', '100 g sugar'], steps: ['Heat the oven to 180°C.', 'Pour 250 ml water into a 23 cm tin.'], cookTemp: '180°C' } });
  const { slug } = await made.json();
  await page.goto(`/r/${slug}`);
  await page.getByRole('button', { name: 'Make more' }).click();
  expect((await lines()).some((l) => l.includes('300 g')), 'one and a half times the flour');
  await page.getByRole('combobox', { name: 'Units' }).selectOption('us');
  await page.getByText('Heat the oven to 350 °F.').waitFor();
  await page.getByText('Pour 1 cup water into a 9″ tin.').waitFor();
  await page.getByRole('link', { name: 'Cook mode' }).click();
  await page.getByText('Heat the oven to 350 °F.').waitFor();
  await page.getByText('1½×').waitFor();
  await shot('cook-us');
  await page.getByRole('link', { name: 'Leave cook mode' }).click();
  await page.getByRole('combobox', { name: 'Units' }).selectOption('original');

  step('offline, cook mode opens at a scale it was never opened at online');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.goto(recipe);
  await page.getByRole('link', { name: 'Cook mode' }).click();
  await page.getByText('Soften the onion').waitFor();
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Leave cook mode' }).click();
  await page.getByRole('heading', { level: 1, name: 'Verify Tomato Soup' }).waitFor();
  await page.context().setOffline(true);
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('link', { name: 'Cook mode' }).click();
  await page.getByText('For 12', { exact: true }).waitFor();
  await page.context().setOffline(false);

  step('the plan keeps its scale through to cook mode');
  const today = new Date().toISOString().slice(0, 10);
  const planned = await page.request.post('/api/mealplans', { data: { date: today, meal: 'dinner', recipe: 'verify-tomato-soup', scale: 3 } });
  expect(planned.status() === 201, 'planned at three times');
  await page.goto('/plan');
  await page.getByRole('link', { name: 'Cook Verify Tomato Soup' }).click();
  await page.getByText('For 12', { exact: true }).waitFor();
  expect((await api('/api/mealplans')).length >= 1, 'the plan is there');
};
