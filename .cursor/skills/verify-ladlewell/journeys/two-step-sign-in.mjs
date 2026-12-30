// Feature: two-step sign-in (TOTP authenticator codes and recovery codes for the password form).
// Settings -> Set up -> type the app's code -> recovery codes shown -> sign out -> password -> code -> signed in;
// then sign out -> password -> recovery code; a wrong code is refused.
import { createHmac } from 'node:crypto';

/** What an authenticator app shows for a base32 secret at a moment (RFC 6238, SHA-1, 6 digits). */
function code(secret, at = Date.now()) {
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, value = 0; const key = [];
  for (const c of secret.replace(/\s/g, '')) { value = (value << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { key.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac('sha1', Buffer.from(key)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0');
}

export default async ({ page, step, shot, aria, save, expect }) => {
  const signOut = () => page.evaluate(() => fetch('/logout', { method: 'POST' }));
  const password = async () => {
    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Email or user name' }).fill('cook');
    await page.getByLabel('Password').fill('verify-pass-123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('textbox', { name: 'Code' }).waitFor();
  };

  step('Settings -> Set up two-step sign-in shows a QR code and the key');
  await page.goto('/settings');
  const start = page.locator('form', { has: page.getByRole('button', { name: 'Set up two-step sign-in' }) });
  await start.getByLabel('Current password').fill('verify-pass-123');
  await start.getByRole('button').click();
  const keyText = await page.locator('code.key').innerText();
  const secret = keyText.replace(/\s/g, '');
  expect(/^[A-Z2-7]{32}$/.test(secret), 'a 32-character base32 key');
  expect(await page.locator('a.qr svg').count() === 1, 'QR code drawn');
  expect((await page.locator('a.qr').getAttribute('href')).startsWith('otpauth://totp/'), 'QR links an otpauth:// URL');
  await shot('setup');

  step('a wrong code keeps it off; the right one turns it on and shows ten recovery codes');
  await page.getByRole('textbox', { name: 'Code' }).fill('000000');
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByText('That code isn’t right').waitFor();
  expect((await page.locator('code.key').innerText()).replace(/\s/g, '') === secret, 'same key offered again');
  await page.getByRole('textbox', { name: 'Code' }).fill(code(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByText('Keep these recovery codes somewhere safe').waitFor();
  const recovery = await page.locator('ol.codes code').allInnerTexts();
  save('recovery-codes', recovery);
  expect(recovery.length === 10, 'ten recovery codes');
  await shot('recovery-codes');

  step('sign out; the password alone is not enough');
  await signOut();
  await password();
  expect((await page.request.get('/api/lists')).status() === 401, 'not signed in after the password step');
  await aria('code-step', page.locator('main, body').first());
  await shot('code-step');

  step('a wrong code is refused, the app code signs in');
  await page.getByRole('textbox', { name: 'Code' }).fill('111111');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('That code isn’t right').waitFor();
  // The code that turned it on can't be reused: wait for the next 30-second step.
  await page.waitForTimeout(30000 - (Date.now() % 30000) + 500);
  await page.getByRole('textbox', { name: 'Code' }).fill(code(secret));
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  expect((await page.request.get('/api/lists')).status() === 200, 'signed in after the code');

  step('a recovery code works once');
  await signOut();
  await password();
  await page.getByRole('textbox', { name: 'Code' }).fill(recovery[0]);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/settings');
  expect(await page.getByText('9 recovery codes left.').count() === 1, 'nine recovery codes left');

  step('turn it off again with a recovery code');
  await page.getByRole('textbox', { name: 'Code from your app, or a recovery code' }).fill(recovery[1]);
  await page.getByRole('button', { name: 'Turn off' }).click();
  await page.getByText('Two-step sign-in is off.').waitFor();
  await signOut();
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email or user name' }).fill('cook');
  await page.getByLabel('Password').fill('verify-pass-123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  expect(true, 'password alone signs in again');
};
