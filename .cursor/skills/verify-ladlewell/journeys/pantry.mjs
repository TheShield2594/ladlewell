// Feature: pantry (pantry-add, pantry-use, pantry-skip, pantry-remove).
export default async ({ page, step, shot, aria, api, save, expect }) => {
  step('open Pantry from the sidebar');
  await page.goto('/');
  await page.getByRole('link', { name: 'Pantry' }).first().click();
  await page.getByRole('heading', { level: 1, name: 'Pantry' }).waitFor();
  save('pantry-before', await api('/api/pantry'));
  await shot('pantry-empty');

  step('add "2 kg salt" in Cupboard');
  await page.getByRole('textbox', { name: 'Item' }).fill('2 kg salt');
  await page.getByRole('combobox', { name: 'Location' }).first().fill('Cupboard');
  await page.getByRole('textbox', { name: 'Item' }).press('Enter');
  await page.getByRole('button', { name: 'Remove salt' }).waitFor();
  await aria('pantry-with-salt', page.locator('main').first());
  await shot('pantry-with-salt');
  let p = await api('/api/pantry');
  save('pantry-after-add', p);
  const salt = () => p.find((i) => i.food === 'salt');
  expect(salt()?.quantity === 2 && salt()?.unit === 'kg' && salt()?.location === 'Cupboard', 'stored salt 2 kg in Cupboard');

  step('Use one salt');
  await page.getByRole('button', { name: 'Use one salt' }).click();
  for (let i = 0; i < 20 && salt()?.quantity !== 1; i++) { await page.waitForTimeout(250); p = await api('/api/pantry'); }
  save('pantry-after-use', p);
  expect(salt()?.quantity === 1, 'salt quantity 2 -> 1');
  await shot('after-use-one');

  step('Add to list with "Skip what\'s in my pantry" on (default)');
  await page.goto('/r/verify-tomato-soup');
  await page.getByRole('button', { name: 'Add to list' }).click();
  expect(await page.getByRole('checkbox', { name: /Skip what.s in my pantry/ }).isChecked(), 'pantry skip checkbox on by default');
  await page.getByRole('button', { name: 'Add for 4' }).click();
  await page.waitForLoadState('networkidle');
  const lists = await api('/api/lists');
  const list = await api(`/api/lists/${lists[0].id}`);
  save('list-after-add', list);
  const foods = list.items.map((i) => i.food);
  expect(!foods.some((f) => f.includes('salt')), 'salt (in pantry) left off the list');
  expect(['olive oil', 'onion', 'tomato', 'chicken stock'].every((f) => foods.some((x) => x.includes(f))), 'other four ingredients on the list');

  step('Remove salt from the pantry');
  await page.goto('/pantry');
  await page.getByRole('button', { name: 'Remove salt' }).click();
  await page.getByRole('button', { name: 'Remove salt' }).waitFor({ state: 'detached' });
  p = await api('/api/pantry');
  save('pantry-after-remove', p);
  expect(!salt(), 'salt removed from stored pantry');
  await shot('pantry-after-remove');
};
