// Feature: shopping-list (shop-from-recipe, shop-list-view, shop-tick).
// Recipe page -> "Add to list" -> "Add for 4" -> open the list -> tick an item.
export default async ({ page, step, shot, aria, api, save, expect }) => {
  step('open the seed recipe from the library');
  await page.goto('/');
  await page.getByRole('link', { name: /Verify Tomato Soup/ }).first().click();
  await page.getByRole('heading', { level: 1, name: 'Verify Tomato Soup' }).waitFor();
  await shot('recipe-page');

  const before = await api('/api/lists');
  save('lists-before', before);

  step('Add to list -> Add for 4');
  await page.getByRole('button', { name: 'Add to list' }).click();
  await page.getByRole('button', { name: /^Add (for 4|ingredients)$/ }).click();
  await page.waitForLoadState('networkidle');
  await shot('after-add');

  step('open the list from Shopping');
  await page.goto('/lists');
  await page.getByRole('heading', { level: 1, name: 'Shopping lists' }).waitFor();
  await page.getByRole('link', { name: /Groceries/ }).first().click();
  await page.getByRole('region', { name: 'Recipes on this list' }).getByText('Verify Tomato Soup').waitFor();
  await page.getByRole('button', { name: 'Got onion' }).waitFor();
  await aria('list-with-items');
  await shot('list-with-items');

  step('read the stored list (second view)');
  const lists = await api('/api/lists');
  const id = (lists.find?.((l) => l.name === 'Groceries') ?? lists[0]).id;
  const stored = await api(`/api/lists/${id}`);
  save('list-stored', stored);
  const foods = stored.items.map((i) => i.food.toLowerCase());
  for (const f of ['olive oil', 'onion', 'tomato', 'chicken stock', 'salt']) expect(foods.some((x) => x.includes(f)), `list has ${f}`);
  expect(stored.recipes.some((r) => r.slug === 'verify-tomato-soup'), 'list records the recipe it came from');

  step('tick onion');
  await page.getByRole('button', { name: 'Got onion' }).click();
  await page.getByRole('button', { name: 'Put onion back' }).waitFor();
  await shot('onion-ticked');
  // The tick syncs in the background (offline queue); poll the stored list instead of sleeping.
  let after;
  for (let i = 0; i < 20; i++) {
    after = await api(`/api/lists/${id}`);
    if (after.items.find((x) => x.food.toLowerCase().includes('onion'))?.checked) break;
    await page.waitForTimeout(250);
  }
  save('list-after-tick', after);
  expect(after.items.find((i) => i.food.toLowerCase().includes('onion'))?.checked === true, 'onion stored as checked');
};
