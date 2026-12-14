// Feature: share-target (the phone's Share menu, and the bookmarklet in Settings).
// The manifest declares the target; shared words pre-fill Paste; a shared link is put in the link box and imported at once.
// The link import itself needs outbound network, so it only checks that the import was sent.
export default async ({ page, step, shot, api, save, expect }) => {
  step('the manifest declares a GET share target on /r/new');
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  save('manifest', manifest);
  expect(manifest.share_target?.action === '/r/new' && manifest.share_target?.method === 'GET', 'share_target -> GET /r/new');

  step('shared words without a link fill the Paste tab');
  const text = 'Shared Flapjacks\nServes 12\n\nIngredients\n250g oats\n125g butter\n\nMethod\n1. Bake for 20 minutes.';
  await page.goto('/r/new?title=&text=' + encodeURIComponent(text));
  expect((await page.locator('textarea[name=text]').inputValue()) === text, 'Paste textarea holds the shared text');
  await page.getByRole('button', { name: 'Sort it out' }).click();
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await page.getByRole('heading', { level: 1, name: 'Shared Flapjacks' }).waitFor();
  expect((await api('/api/recipes/shared-flapjacks')).servings === 12, 'saved with 12 servings');

  step('a link inside shared text is pulled out and imported without another tap');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/r/new?/url'), { timeout: 5000 });
  await page.goto('/r/new?title=Lasagne&text=' + encodeURIComponent('Try this! https://recipes.invalid/lasagne.'));
  expect((await page.getByRole('textbox', { name: 'Recipe URL' }).inputValue()) === 'https://recipes.invalid/lasagne', 'link extracted without the full stop');
  const body = (await sent).postData() ?? '';
  expect(body.includes('recipes.invalid'), 'import submitted on its own');
  await shot('shared-link');

  step('a Share-menu launch with only a link imports it too');
  const sentAgain = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/r/new?/url'), { timeout: 5000 });
  await page.goto('/r/new?url=' + encodeURIComponent('https://recipes.invalid/soup_(winter)'));
  expect((await page.getByRole('textbox', { name: 'Recipe URL' }).inputValue()) === 'https://recipes.invalid/soup_(winter)', 'link kept whole, brackets included');
  expect(((await sentAgain).postData() ?? '').includes('soup_'), 'URL-only share imported on its own');

  step('Settings offers the bookmarklet');
  await page.goto('/settings');
  const href = await page.getByRole('link', { name: 'Save to Ladlewell' }).getAttribute('href');
  save('bookmarklet', href);
  expect(href?.startsWith('javascript:') && href.includes('/r/new?go=1&url='), 'bookmarklet opens /r/new?go=1');
};
