// Feature: recipe-create (recipe-paste, recipe-manual save, recipe-scale).
// New recipe -> Paste -> Sort it out -> Save recipe -> read back -> More servings.
// recipe-link is not covered: it needs outbound network to a recipe site.
export default async ({ page, step, shot, aria, api, save, expect }) => {
  const NAME = 'Verify Pasted Scones';
  step('New recipe from the sidebar, Paste tab');
  await page.goto('/');
  await page.getByRole('link', { name: 'New recipe' }).first().click();
  await page.getByRole('heading', { level: 1, name: 'New recipe' }).waitFor();
  await page.getByRole('tab', { name: 'Paste' }).click();
  await page.locator('textarea[name=text]').fill(
    `${NAME}\nServes 8\n\nIngredients\n350g self-raising flour\n85g butter, cubed\n150 ml milk\n\nMethod\n1. Heat the oven to 220°C.\n2. Rub the butter into the flour, add the milk and bake for 12 minutes.`
  );
  await shot('pasted-text');

  step('Sort it out -> editor draft (nothing stored yet)');
  await page.getByRole('button', { name: 'Sort it out' }).click();
  await page.getByRole('button', { name: 'Save recipe' }).waitFor();
  expect((await page.getByRole('textbox', { name: 'Name' }).inputValue()) === NAME, 'editor Name holds the pasted title');
  const draftList = await api('/api/recipes?limit=200');
  save('recipes-before-save', draftList);
  const names = (draftList.items ?? draftList).map((r) => r.name);
  expect(!names.includes(NAME), 'draft is not stored before Save recipe');
  await shot('editor-draft');

  step('Save recipe');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await page.getByRole('heading', { level: 1, name: NAME }).waitFor();
  const slug = new URL(page.url()).pathname.split('/')[2];
  await aria('recipe-page', page.locator('main').first());
  await shot('recipe-page');

  step('read back the stored recipe');
  const r = await api(`/api/recipes/${slug}`);
  save('recipe-stored', r);
  const ing = (food) => r.ingredients.find((i) => (i.food ?? '').includes(food));
  expect(ing('flour')?.quantity === 350 && ing('flour')?.unit === 'g', 'flour parsed as 350 g');
  expect(ing('butter')?.quantity === 85, 'butter parsed as 85');
  expect(ing('milk')?.quantity === 150 && ing('milk')?.unit === 'ml', 'milk parsed as 150 ml');
  expect(r.steps.length === 2, 'two method steps');
  expect(r.steps[1].timerSeconds === 12 * 60, 'step 2 timer picked up as 12 minutes');
  expect(r.servings === 8, 'servings 8');

  step('scale: More servings 8 -> 16 doubles amounts');
  const flourRow = page.getByRole('listitem').filter({ hasText: 'self-raising flour' }).first();
  const before = (await flourRow.innerText()).replace(/\s+/g, ' ');
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByText('16', { exact: true }).first().waitFor();
  const after = (await flourRow.innerText()).replace(/\s+/g, ' ');
  save('flour-row-scaled', { before, after });
  expect(/350/.test(before) && /700/.test(after), `flour row scaled (${before} -> ${after})`);
  await shot('scaled-16');
};
