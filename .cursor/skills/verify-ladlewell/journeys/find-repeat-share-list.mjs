// Features: search that forgives spelling, nutrition limits, meals that repeat, a shopping list that
// follows what someone else does to it, and a recipe read from a PDF.
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const PDFDocument = createRequire(join(repo, 'package.json'))('pdfkit');

export default async ({ page, step, shot, api, expect }) => {
  const add = (data) => page.request.post('/api/recipes', { data });
  await add({ name: 'Verify Zucchini Bake', ingredients: ['2 zucchini'], steps: ['Bake.'], nutrition: { calories: '320 kcal', protein: '12 g' } });
  await add({ name: 'Verify Steak', ingredients: ['1 steak'], steps: ['Fry.'], nutrition: { calories: '780 kcal', protein: '60 g' } });

  step('a misspelt search finds the recipe and says it guessed');
  await page.goto('/');
  const q = page.getByRole('searchbox', { name: 'Search recipes' });
  await q.fill('zuchini');
  await page.getByText('Nothing matches “zuchini” exactly. These come close.').waitFor();
  await page.getByRole('link', { name: /Verify Zucchini Bake/ }).waitFor();
  await shot('close-search');
  await page.getByRole('button', { name: 'All', exact: true }).first().click();
  await page.waitForURL((u) => !u.search);

  step('limits on nutrition, as chips that come off again');
  await page.getByRole('button', { name: 'Filters' }).click();
  const calories = page.getByRole('spinbutton', { name: 'Calories at most (kcal)' });
  await calories.fill('500');
  await calories.press('Tab');
  await page.waitForURL(/maxCalories=500/);
  await page.getByRole('link', { name: /Verify Zucchini Bake/ }).waitFor();
  expect((await page.getByRole('link', { name: /Verify Steak/ }).count()) === 0, 'the steak is over the limit');
  await shot('nutrition-filter');
  await page.getByRole('button', { name: 'Remove filter Calories ≤ 500 kcal' }).click();
  await page.waitForURL((u) => !u.search);

  step('plan a meal every week from the recipe, then stop it from a later week');
  await page.goto('/r/verify-steak');
  await page.getByRole('button', { name: 'Add to plan' }).click();
  const pop = page.getByRole('dialog', { name: 'Add to plan' });
  await pop.getByRole('textbox', { name: 'Day' }).fill('2031-01-03');
  await pop.getByLabel('Repeat').selectOption('weekly');
  expect((await pop.getByLabel('Until').inputValue()) === '2031-01-31', 'a last day is offered');
  await shot('repeat');
  await pop.getByRole('button', { name: 'Plan it' }).click();
  await page.getByText('Planned 5 times').waitFor();
  const planned = async () => (await api('/api/mealplans?start=2031-01-01&end=2031-02-28')).map((m) => m.date);
  expect((await planned()).join() === '2031-01-03,2031-01-10,2031-01-17,2031-01-24,2031-01-31', 'five Fridays');
  await page.goto('/plan?week=2031-01-17');
  await page.getByRole('button', { name: 'More about Verify Steak' }).click();
  await shot('series');
  await page.getByRole('button', { name: 'Remove this and all later ones' }).click();
  await page.getByRole('button', { name: 'More about Verify Steak' }).waitFor({ state: 'detached' });
  expect((await planned()).join() === '2031-01-03,2031-01-10', 'the first two stay');

  step('repeat from the plan itself');
  await page.goto('/plan?week=2031-03-03');
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  const picker = page.getByRole('dialog', { name: /Add to/ });
  await picker.getByLabel('Repeat').selectOption('daily');
  await shot('picker');
  await picker.getByRole('button', { name: 'Verify Steak' }).click();
  await page.getByText('Planned 7 times').waitFor();

  step('two people on one list: a tick and an addition show up on the other screen');
  await page.goto('/r/verify-tomato-soup');
  await page.getByRole('button', { name: 'Add to list' }).click();
  await page.getByRole('button', { name: 'Add for 4' }).click();
  await page.getByText('Added 5 items to your list').waitFor();
  const [list] = await api('/api/lists');
  await page.goto(`/lists/${list.id}`);
  await page.getByRole('textbox', { name: 'Add item' }).fill('2 lemons');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Got lemons' }).waitFor();
  const other = await page.context().newPage();
  await other.goto(`/lists/${list.id}`);
  await other.getByRole('textbox', { name: 'Add item' }).fill('milk');
  await other.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Got milk' }).waitFor({ timeout: 12000 });
  await page.getByRole('textbox', { name: 'Add item' }).fill('half typed');
  await other.getByRole('button', { name: /Got lemons?/ }).click();
  await page.getByRole('button', { name: /Put lemons? back/ }).waitFor({ timeout: 12000 });
  expect((await page.getByRole('textbox', { name: 'Add item' }).inputValue()) === 'half typed', 'what was being typed is still there');
  await shot('live-list');

  step('an item being edited is left alone until it is saved');
  await page.getByRole('button', { name: 'milk', exact: true }).click();
  await page.getByRole('textbox', { name: 'Item', exact: true }).fill('oat milk');
  await other.getByRole('button', { name: 'Got milk' }).click();
  await other.getByRole('button', { name: 'Put milk back' }).waitFor();
  await other.getByRole('textbox', { name: 'Add item' }).fill('bread');
  await other.keyboard.press('Enter');
  await page.waitForTimeout(5500); // longer than one round of asking
  expect((await page.getByRole('textbox', { name: 'Item', exact: true }).inputValue()) === 'oat milk', 'the edit is untouched');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Got bread' }).waitFor({ timeout: 12000 });
  await page.getByRole('button', { name: 'Put oat milk back' }).waitFor();
  await other.close();

  step('a PDF becomes a draft to check');
  const pdf = await new Promise((ok) => {
    const d = new PDFDocument();
    const parts = [];
    d.on('data', (b) => parts.push(b)).on('end', () => ok(Buffer.concat(parts)));
    d.fontSize(20).text('Verify Scones').fontSize(12).moveDown().text('Serves 8').moveDown().text('Ingredients').text('350 g flour').text('85 g butter').moveDown().text('Method').text('1. Rub in the butter.').text('2. Bake for 10 minutes.');
    d.end();
  });
  await page.goto('/r/new');
  await page.getByRole('tab', { name: 'Paste' }).click();
  await page.getByLabel('Or read a PDF').setInputFiles({ name: 'scones.pdf', mimeType: 'application/pdf', buffer: pdf });
  await shot('pdf');
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.getByRole('button', { name: /^Save/ }).first().click();
  await page.waitForURL(/\/r\/verify-scones/);
  const r = await api('/api/recipes/verify-scones');
  expect(r.servings === 8 && r.ingredients.length === 2 && r.steps.length === 2, 'servings, ingredients and steps read');
};
