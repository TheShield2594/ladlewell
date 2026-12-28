// Tags in other scripts stay apart and their chips find their recipes; the PDF keeps Cyrillic and the page says when it can't.
export default async ({ page, api, shot, expect }) => {
  const add = (body) => page.request.post(new URL('/api/recipes', page.url()).href, { data: { steps: ['Готувати.'], ...body } }).then((r) => r.json());
  await page.goto('/');
  const soup = await add({ name: 'Борщ', ingredients: ['буряк'], tags: ['суп', 'Crème brûlée'] });
  const miso = await add({ name: '味噌汁', ingredients: ['味噌'], tags: ['和食'] });

  for (const [recipe, tag] of [[soup, 'суп'], [soup, 'Crème brûlée'], [miso, '和食']]) {
    await page.goto(`/r/${recipe.slug}`);
    await page.getByRole('link', { name: `#${tag}` }).click();
    await page.waitForURL(/\?tag=/);
    const name = recipe === soup ? 'Борщ' : '味噌汁';
    await page.locator('main').getByText(name).first().waitFor();
    expect(!(await page.locator('main').innerText()).includes(recipe === soup ? '味噌汁' : 'Борщ'), `#${tag} finds only ${name}`);
  }

  const gap = page.getByText('The PDF will leave out some letters');
  await page.goto(`/r/${miso.slug}`);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await gap.waitFor();
  await shot('pdf-gap');
  await page.goto(`/r/${soup.slug}`);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('link', { name: 'Download PDF' }).waitFor();
  expect((await gap.count()) === 0, 'no warning for a Ukrainian recipe');
  const pdf = await page.request.get(`/r/${soup.slug}/pdf`);
  expect(pdf.ok() && (await pdf.body()).includes('Inter'), 'the PDF embeds the wider font');
};
