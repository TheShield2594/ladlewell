import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A fresh database for these tests, made before the db module opens one.
const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const auth = await import('./auth');
const tf = await import('./two-factor');
const { totpCode, totpStep } = await import('./totp');
const accounts = await import('./accounts');

/** A stand-in for SvelteKit's cookies. */
const jar = () => {
	const m = new Map<string, string>();
	return { get: (k: string) => m.get(k), set: (k: string, v: string) => void m.set(k, v), delete: (k: string) => void m.delete(k) } as never;
};

describe('two-step sign-in', () => {
	const id = auth.createUser('ann@x.test', 'Ann', 'password1');
	const now = 1_800_000_000_000;

	it('turns on only after a right code from the pending secret', () => {
		const { secret, url, qr } = tf.beginTwoFactor(id, 'ann@x.test', 'Ladlewell')!;
		expect(url).toContain(`secret=${secret}`);
		expect(qr).toMatch(/^<svg/);
		expect(tf.pendingTwoFactor(id, 'ann@x.test', 'Ladlewell')?.secret).toBe(secret);
		expect(tf.confirmTwoFactor(id, '000000', now)).toBeNull();
		expect(tf.twoFactorEnabled(id)).toBe(false);
		const codes = tf.confirmTwoFactor(id, totpCode(secret, totpStep(now)), now)!;
		expect(codes).toHaveLength(10);
		expect(tf.twoFactorStatus(id)).toEqual({ enabled: true, codesLeft: 10 });
		expect(tf.pendingTwoFactor(id, 'ann@x.test', 'Ladlewell')).toBeNull();

		// The code that confirmed it can't be used again; the next one can, once.
		expect(tf.checkSecondStep(id, totpCode(secret, totpStep(now)), now)).toBeNull();
		const later = now + 30_000;
		expect(tf.checkSecondStep(id, totpCode(secret, totpStep(later)), later)).toBe('app');
		expect(tf.checkSecondStep(id, totpCode(secret, totpStep(later)), later)).toBeNull();

		// A recovery code works once, typed any old way.
		expect(tf.checkSecondStep(id, codes[0].toUpperCase().replace('-', ' '), later)).toBe('recovery');
		expect(tf.checkSecondStep(id, codes[0], later)).toBeNull();
		expect(tf.twoFactorStatus(id).codesLeft).toBe(9);

		const fresh = tf.renewRecoveryCodes(id);
		expect(tf.checkSecondStep(id, codes[1], later)).toBeNull();
		expect(tf.checkSecondStep(id, fresh[1], later)).toBe('recovery');

		tf.disableTwoFactor(id);
		expect(tf.twoFactorStatus(id)).toEqual({ enabled: false, codesLeft: 0 });
		expect(tf.checkSecondStep(id, fresh[2], later)).toBeNull();
	});

	it('gives a challenge five tries, then ends it', () => {
		const cookies = jar();
		expect(tf.takeChallengeAttempt(cookies)).toBeNull();
		tf.startChallenge(id, cookies, false, '/plan');
		expect(tf.hasChallenge(cookies)).toBe(true);
		for (let i = 0; i < 5; i++) expect(tf.takeChallengeAttempt(cookies)).toEqual({ userId: id, next: '/plan' });
		expect(tf.takeChallengeAttempt(cookies)).toBeNull();
		expect(tf.hasChallenge(cookies)).toBe(false);
	});
});

describe('review follow-ups', () => {
	const id = auth.createUser('bo@x.test', 'Bo', 'password1');
	const now = 1_800_000_000_000;
	const { secret } = tf.beginTwoFactor(id, 'bo@x.test', 'L')!;
	tf.confirmTwoFactor(id, totpCode(secret, totpStep(now)), now);

	it('won’t set up a second factor over one that is on', () => {
		expect(tf.beginTwoFactor(id, 'bo@x.test', 'L')).toBeNull();
		expect(tf.confirmTwoFactor(id, totpCode(secret, totpStep(now + 30_000)), now + 30_000)).toBeNull();
	});
	it('limits wrong codes in Settings, then waits', () => {
		const t = now + 60_000;
		for (let i = 0; i < 5; i++) expect(tf.checkSettingsCode(id, '000000', t)).toBeNull();
		expect(tf.settingsCodeWait(id, t)).toBe(15);
		// Even a right code waits
		expect(tf.checkSettingsCode(id, totpCode(secret, totpStep(t)), t)).toBeNull();
		const after = t + 16 * 60_000;
		expect(tf.checkSettingsCode(id, totpCode(secret, totpStep(after)), after)).toBe('app');
	});
	it('keeps a lock through a password reset, which says nothing about the code', () => {
		const lock = (who: string) => auth.recordFailedSignIn(who, { attempts: 1, minutes: 30 });
		lock(id);
		accounts.completeReset(auth.createReset(id), 'password3');
		expect(auth.lockedUntil(id)).not.toBeNull();
		auth.unlockUser(id);
		const without = auth.createUser('cy@x.test', 'Cy', 'password1');
		lock(without);
		accounts.completeReset(auth.createReset(without), 'password3');
		expect(auth.lockedUntil(without)).toBeNull();
	});
	it('ends half sign-ins when the password changes', () => {
		const cookies = jar();
		tf.startChallenge(id, cookies, false, null);
		expect(tf.hasChallenge(cookies)).toBe(true);
		accounts.changePassword(id, 'password2', jar());
		expect(tf.hasChallenge(cookies)).toBe(false);
	});
});
