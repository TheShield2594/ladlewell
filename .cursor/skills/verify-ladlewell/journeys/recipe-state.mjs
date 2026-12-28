// Features: what belongs to one recipe stays with it, search that opens what was typed, clearing filters,
// "Show more" after a failure, small amounts in the ingredient parser, Organize → Tools counts, print.
export default async ({ page, step, shot, api, expect }) => {
  const add = (data) => page.request.post('/api/recipes', { data });
  await add({ name: 'Verify Zebra Cake', ingredients: [{ quantity: 0.01, unit: 'kg', food: 'yeast' }, { quantity: 0.34, unit: 'l', food: 'milk' }], steps: ['Bake.'], tools: ['Tin'] });

  step('ticks and a half-written note stay behind when another recipe is opened from search');
  await page.goto('/r/verify-tomato-soup');
  await page.getByRole('checkbox', { name: /onion/ }).check();
  await page.getByRole('checkbox', { name: /olive oil/ }).check();
  await page.getByRole('button', { name: 'I made this' }).click();
  await page.getByPlaceholder('How did it go? (optional)').fill('too salty');
  await page.keyboard.press('Control+k');
  const box = page.getByRole('searchbox', { name: 'Search', exact: true });
  await page.getByRole('dialog').getByRole('button', { name: /Verify/ }).first().waitFor();
  // Something else is picked, so opening the old pick would show.
  if (/Zebra/.test(await page.locator('.hit-row.sel').innerText())) await box.press('ArrowDown');
  expect(!/Zebra/.test(await page.locator('.hit-row.sel').innerText()), 'another recipe is picked first');
  await box.fill('zebra');
  await box.press('Enter'); // before the results have caught up
  await page.getByRole('heading', { level: 1, name: 'Verify Zebra Cake' }).waitFor();
  expect((await page.getByRole('checkbox', { checked: true }).count()) === 0, 'nothing is ticked');
  expect((await page.getByPlaceholder('How did it go? (optional)').count()) === 0, 'the note is not open');

  step('small amounts show, and saving the parser page keeps every amount exact');
  await page.getByText('0.01 kg').waitFor();
  await page.goto('/r/verify-zebra-cake/ingredients');
  expect((await page.getByRole('textbox', { name: 'Amount' }).first().inputValue()) === '0.01', 'the box shows 0.01');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.waitForURL(/\/r\/verify-zebra-cake$/);
  expect((await api('/api/recipes/verify-zebra-cake')).ingredients.map((i) => i.quantity).join() === '0.01,0.34', 'amounts unchanged');

  step('Organize → Tools leads to the recipes that use the tool');
  await page.goto('/organize?tab=tools');
  await page.getByRole('link', { name: '1 recipe' }).click();
  await page.getByRole('link', { name: /Verify Zebra Cake/ }).waitFor();

  step('"Clear filters" clears the search box too');
  const q = page.getByRole('searchbox', { name: 'Search recipes' });
  await page.goto('/');
  await q.fill('qqqqqq');
  await page.getByRole('link', { name: 'Clear filters' }).click();
  await page.getByRole('link', { name: /Verify Zebra Cake/ }).first().waitFor();
  expect((await q.inputValue()) === '', 'the box is empty');

  step('"Show more" can be pressed again after a failure');
  for (let i = 0; i < 60; i++) await add({ name: `Filler ${i}`, ingredients: [], steps: [] });
  await page.goto('/');
  await page.context().setOffline(true); // page.route doesn't see what the service worker asks for
  await page.getByRole('button', { name: 'Show more' }).click();
  await page.getByText(/Couldn’t load more recipes/).waitFor();
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Show more' }).click();
  await page.getByRole('button', { name: 'Show more' }).waitFor({ state: 'detached' });
  expect((await page.getByText(/Couldn’t load more recipes/).count()) === 0, 'loaded');

  step('print: only the recipe, across the paper, dark on white even in the dark theme');
  await page.context().addCookies([{ name: 'theme', value: 'dark', url: page.url() }]);
  for (const [name, width, height] of [['portrait', 718, 1047], ['landscape', 1047, 718]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/r/verify-tomato-soup');
    await page.emulateMedia({ media: 'print' });
    for (const gone of ['navigation', 'button', 'textbox', 'combobox', 'checkbox']) expect((await page.getByRole(gone).filter({ visible: true }).count()) === 0, `${name}: no ${gone}`);
    const step1 = await page.locator('.steps').boundingBox();
    expect(step1.width > width * 0.9, `${name}: the method has the width`);
    expect((await page.evaluate(() => getComputedStyle(document.body).color)) === 'rgb(17, 16, 16)', `${name}: dark text`);
    await shot(`print-${name}`);
    await page.emulateMedia({ media: 'screen' });
  }
};
