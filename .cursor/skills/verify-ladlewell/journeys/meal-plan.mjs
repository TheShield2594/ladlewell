// Feature: meal-plan (plan-from-recipe, plan-week-view, plan-note, plan-random, plan-shop).
export default async ({ page, step, shot, aria, api, save, expect }) => {
  const weekly = () => api('/api/mealplans');
  save('plan-before', await weekly());

  step('recipe page -> Add to plan -> Plan it (today, dinner)');
  await page.goto('/r/verify-tomato-soup');
  await page.getByRole('button', { name: 'Add to plan' }).click();
  const day = await page.getByLabel('Day').inputValue();
  expect(await page.getByLabel('Meal').inputValue() === 'dinner', 'Meal defaults to dinner');
  await shot('plan-popover');
  await page.getByRole('button', { name: 'Plan it' }).click();
  await page.waitForLoadState('networkidle');
  let mp = await weekly();
  save('plan-after-plan-it', mp);
  expect(mp.some((m) => m.recipe === 'verify-tomato-soup' && m.meal === 'dinner' && m.date === day), `stored dinner on ${day}`);

  step('week view');
  await page.getByRole('link', { name: 'Plan' }).first().click();
  await page.getByRole('heading', { level: 1, name: 'This week' }).waitFor();
  await page.getByRole('link', { name: 'Cook Verify Tomato Soup' }).first().waitFor();
  await aria('week-view', page.locator('main').first());
  await shot('week-view');

  step('note-only entry on the last day of the week');
  // Day columns are <section aria-label="Mon"> etc.; the class is the only handle that lists them in order.
  const days = page.locator('section.day');
  const lastDay = days.last();
  const dow = await lastDay.getAttribute('aria-label');
  await lastDay.getByRole('button', { name: 'Add' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.waitFor();
  await dlg.getByPlaceholder(/Or just a note/).fill('Eating out');
  await dlg.getByRole('button', { name: 'Add', exact: true }).click();
  await dlg.waitFor({ state: 'detached' });
  await page.getByRole('region', { name: dow }).getByText('Eating out').waitFor();
  await shot('note-entry');

  step('random dinner on the second day (only one recipe exists, so it must be the soup)');
  const secondDow = await days.nth(1).getAttribute('aria-label');
  await page.getByRole('button', { name: `Random dinner for ${secondDow}` }).click();
  await page.getByRole('region', { name: secondDow }).getByRole('link', { name: 'Cook Verify Tomato Soup' }).waitFor();

  mp = await api('/api/mealplans?start=2000-01-01&end=2100-01-01');
  save('plan-after-note-and-random', mp);
  expect(mp.some((m) => m.title === 'Eating out' && !m.recipe), 'note-only entry stored');
  expect(mp.filter((m) => m.recipe === 'verify-tomato-soup').length >= 2, 'random dinner stored as a second soup entry');

  step('Shop for the week');
  save('lists-before-shop', await api('/api/lists'));
  await page.getByRole('button', { name: 'Shop for the week' }).click();
  await page.waitForLoadState('networkidle');
  let lists = [];
  for (let i = 0; i < 20 && !lists.length; i++) { lists = await api('/api/lists'); if (!lists.length) await page.waitForTimeout(250); }
  const list = await api(`/api/lists/${lists[0].id}`);
  save('list-after-shop', list);
  expect(list.recipes.some((r) => r.slug === 'verify-tomato-soup'), 'list records the planned recipe');
  expect(['olive oil', 'onion', 'tomato', 'chicken stock', 'salt'].every((f) => list.items.some((x) => x.food.includes(f))), 'list has the soup ingredients');
  await shot('after-shop');
};
