import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, newRecoveryCodes, newTotpSecret, otpauthUrl, totpCode, totpStep, verifyTotp } from './totp';

// RFC 6238 appendix B, SHA-1: the ASCII secret "12345678901234567890".
const RFC = base32Encode(new TextEncoder().encode('12345678901234567890'));

describe('totp', () => {
	it('matches the RFC 6238 test vectors', () => {
		expect(totpCode(RFC, totpStep(59_000), 8)).toBe('94287082');
		expect(totpCode(RFC, totpStep(1_111_111_109_000), 8)).toBe('07081804');
		expect(totpCode(RFC, totpStep(20_000_000_000_000), 8)).toBe('65353130');
		expect(totpCode(RFC, totpStep(59_000))).toBe('287082');
	});

	it('round-trips base32', () => {
		const bytes = new Uint8Array([0, 1, 2, 250, 255, 7, 9]);
		expect([...base32Decode(base32Encode(bytes))]).toEqual([...bytes]);
		expect(base32Decode('mzxw 6ytb-oi')).toEqual(new TextEncoder().encode('foobar'));
		expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
	});

	it('accepts the code of this step and its neighbours, and nothing else', () => {
		const now = 1_700_000_000_000;
		const s = totpStep(now);
		expect(verifyTotp(RFC, totpCode(RFC, s), { now })).toBe(s);
		expect(verifyTotp(RFC, totpCode(RFC, s - 1), { now })).toBe(s - 1);
		expect(verifyTotp(RFC, totpCode(RFC, s + 1).replace(/(\d{3})/, '$1 '), { now })).toBe(s + 1);
		expect(verifyTotp(RFC, totpCode(RFC, s - 2), { now })).toBeNull();
		expect(verifyTotp(RFC, '12345', { now })).toBeNull();
		expect(verifyTotp(RFC, 'abcdef', { now })).toBeNull();
	});

	it('refuses a code that was already used', () => {
		const now = 1_700_000_000_000;
		const s = totpStep(now);
		expect(verifyTotp(RFC, totpCode(RFC, s), { now, after: s })).toBeNull();
		expect(verifyTotp(RFC, totpCode(RFC, s + 1), { now, after: s })).toBe(s + 1);
	});

	it('makes otpauth links and recovery codes', () => {
		expect(otpauthUrl('ABC', 'ann@x.test', 'Ladlewell')).toBe('otpauth://totp/Ladlewell%3Aann%40x.test?secret=ABC&issuer=Ladlewell&algorithm=SHA1&digits=6&period=30');
		const codes = newRecoveryCodes();
		expect(codes).toHaveLength(10);
		expect(new Set(codes).size).toBe(10);
		for (const c of codes) expect(c).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);
	});
});
