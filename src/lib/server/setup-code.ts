import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { userCount } from './auth';

/* The first account is an admin's, and until there is one anyone who finds the server could make it. So it takes a
   code that only whoever runs the server can read, in its log. It's kept in memory: a restart makes another. */

/** No letters or digits that look alike, and too many codes to guess. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LENGTH = 12;

let code: string | null = null;

/** Make the code and write it to the log, if there's no account yet and it isn't there already. */
export function announceSetupCode() {
	if (code || userCount() > 0) return;
	code = Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('');
	console.log(`[ladlewell] There are no accounts yet. Setup code for the first one: ${code.match(/.{4}/g)!.join('-')}`);
}

const digest = (s: string) => createHash('sha256').update(s).digest();

/** Whether this is the code, however it was typed: case, dashes and spaces don't count. */
export const setupCodeIs = (typed: string) =>
	!!code && timingSafeEqual(digest(typed.slice(0, 100).toUpperCase().replace(/[^A-Z0-9]/g, '')), digest(code));

/** Once the first account is made. */
export const forgetSetupCode = () => void (code = null);
