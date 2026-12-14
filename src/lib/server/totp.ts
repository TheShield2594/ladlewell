import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Time-based one-time codes (RFC 6238: HMAC-SHA1, 30-second steps, 6 digits), the kind every
 * authenticator app makes. Secrets are base32, as otpauth:// links carry them.
 */
const STEP = 30;
const DIGITS = 6;
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Uint8Array): string {
	let bits = 0, value = 0, out = '';
	for (const b of bytes) {
		value = (value << 8) | b;
		bits += 8;
		while (bits >= 5) {
			out += B32[(value >>> (bits - 5)) & 31];
			bits -= 5;
		}
	}
	if (bits > 0) out += B32[(value << (5 - bits)) & 31];
	return out;
}

export function base32Decode(s: string): Uint8Array {
	const clean = s.toUpperCase().replace(/[\s=-]/g, '');
	let bits = 0, value = 0;
	const out: number[] = [];
	for (const c of clean) {
		const i = B32.indexOf(c);
		if (i < 0) throw new Error('Not base32');
		value = (value << 5) | i;
		bits += 5;
		if (bits >= 8) {
			out.push((value >>> (bits - 8)) & 255);
			bits -= 8;
		}
	}
	return new Uint8Array(out);
}

/** A new secret: 20 random bytes, as RFC 4226 recommends. */
export const newTotpSecret = () => base32Encode(randomBytes(20));

/** The time step a moment falls in. */
export const totpStep = (now = Date.now()) => Math.floor(now / 1000 / STEP);

/** The code for one time step. */
export function totpCode(secret: string, step: number, digits = DIGITS): string {
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(step));
	const h = createHmac('sha1', base32Decode(secret)).update(counter).digest();
	const o = h[h.length - 1] & 15;
	const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
	return String(n % 10 ** digits).padStart(digits, '0');
}

/**
 * The time step a typed code belongs to, or null. One step either side is allowed for clock drift; a code
 * from a step at or before `after` (the last one used) is refused, so a code can't be used twice.
 */
export function verifyTotp(secret: string, typed: string, opts: { now?: number; after?: number | null } = {}): number | null {
	const code = typed.replace(/\s/g, '');
	if (!/^\d{6}$/.test(code)) return null;
	const now = totpStep(opts.now);
	for (const step of [now - 1, now, now + 1]) {
		if (opts.after != null && step <= opts.after) continue;
		if (timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))) return step;
	}
	return null;
}

/** The link authenticator apps read (from a QR code, or tapped on the phone itself). */
export function otpauthUrl(secret: string, account: string, issuer: string): string {
	const label = encodeURIComponent(`${issuer}:${account}`);
	return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP}`;
}

/** Ten one-time recovery codes, like "k7qm-2xpd", for when the phone is lost. */
export function newRecoveryCodes(n = 10): string[] {
	const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
	return Array.from({ length: n }, () => {
		const b = randomBytes(8);
		const s = [...b].map((x) => alphabet[x % alphabet.length]).join('');
		return `${s.slice(0, 4)}-${s.slice(4)}`;
	});
}

/** A recovery code as typed, made comparable: lower case, no spaces or dashes. */
export const normalizeRecoveryCode = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
