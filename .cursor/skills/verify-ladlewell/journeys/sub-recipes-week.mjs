// Feature: meal-plan (plan-copy, plan-edit, plan-numbers, plan-week-start) and shopping-list (shop-sub-recipes).
export default async ({ page, url, step, shot, api, expect }) => {
  const post = async (path, data) => { const r = await page.request.post(path, { data, headers: { origin: url } }); expect(r.ok(), `POST ${path}: ${r.status()}`); return r.json(); };
  const cheese = (q) => `${q} g cheese`;
  await post('/api/recipes', { name: 'White sauce', servings: 4, ingredients: ['40 g butter', '500 ml milk'], steps: ['Stir.'] });
  const bake = await post('/api/recipes', { name: 'Pasta bake', servings: 4, ingredients: ['[[White sauce]]', cheese(200)], steps: ['Bake.'] });
  const items = async () => { const [l] = await api('/api/lists'); return l ? (await api(`/api/lists/${l.id}`)).items.map((i) => i.food) : []; };

  step('the list gets what the sub-recipe is made of');
  await page.goto(`/r/${bake.slug}`);
  await page.getByRole('button', { name: 'Add to list' }).first().click();
  await page.getByText('Buying any of these ready-made?').waitFor();
  await shot('list-panel');
  await page.getByRole('button', { name: /^Add for / }).click();
  await page.waitForLoadState('networkidle');
  let on = await items();
  expect(['butter', 'milk', 'cheese'].every((f) => on.includes(f)), `butter, milk and cheese are on the list: ${on}`);

  step('planned last week, copied to this one, and bought ready-made');
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  await post('/api/mealplans', { date: day(-7), meal: 'dinner', recipe: bake.slug });
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Copy last week' }).click();
  await page.getByText('Planned 1 meal from last week.').waitFor();
  await page.getByRole('button', { name: 'Copy last week' }).click();
  await page.getByText('Nothing from last week is missing here.').waitFor();
  await page.getByText('Buy something ready-made?').click();
  await page.getByRole('checkbox', { name: /White sauce/ }).check();
  await shot('plan-ready-made');
  await page.getByRole('button', { name: 'Shop for the week' }).click();
  await page.getByText(/^Added 2 items from 1 recipes?\./).waitFor();
  on = await items();
  expect(on.some((f) => /white sauce/i.test(f)), `the sauce itself is on the list: ${on}`);

  step('change a planned meal: which meal, how many servings, a note');
  await page.getByRole('button', { name: 'More about Pasta bake' }).click();
  const sheet = page.getByRole('dialog', { name: 'Pasta bake' });
  await sheet.getByLabel('Meal').selectOption('lunch');
  await sheet.getByLabel('Servings').fill('6');
  await sheet.getByLabel('Note').fill('For the neighbours too');
  await shot('edit-sheet');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await sheet.waitFor({ state: 'detached' });
  await page.waitForLoadState('networkidle');
  const meal = (await api('/api/mealplans')).find((m) => m.recipe === bake.slug);
  expect(meal?.meal === 'lunch' && meal.scale === 1.5 && meal.note === 'For the neighbours too', `stored: ${JSON.stringify(meal)}`);

  step('weeks that start on Sunday');
  await page.goto('/settings/household');
  await page.locator('select[name=weekStart]').selectOption('0');
  await page.locator('form', { has: page.locator('select[name=weekStart]') }).getByRole('button', { name: 'Save' }).click();
  await page.waitForLoadState('networkidle');
  await page.goto('/plan');
  const first = await page.locator('section.day').first().getAttribute('aria-label');
  expect(/^Sun/.test(first), `the week starts on ${first}`);
};
