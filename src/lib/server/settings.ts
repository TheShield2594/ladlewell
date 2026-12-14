import { get, run } from './db';

/** Site-wide settings live in the key/value table under "site:" keys. */
export function getSetting<T>(key: string, fallback: T): T {
	const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', `site:${key}`);
	if (!row) return fallback;
	try {
		return JSON.parse(row.value) as T;
	} catch {
		return fallback;
	}
}

export function setSetting(key: string, value: unknown) {
	run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', `site:${key}`, JSON.stringify(value));
}

export interface SiteSettings {
	name: string;
	allowSignup: boolean;
	backupEveryHours: number;
	backupKeep: number;
	/** Anyone can browse recipes marked public, and public cookbooks, under /explore without signing in */
	publicExplore: boolean;
	/** Wrong passwords in a row before an account is locked; 0 turns the lockout off */
	lockoutAttempts: number;
	lockoutMinutes: number;
	/** What food prices are in: an ISO 4217 code, e.g. USD, EUR, GBP */
	currency: string;
}

export const siteSettings = (): SiteSettings => ({
	name: getSetting('name', 'Ladlewell'),
	allowSignup: getSetting('allowSignup', false),
	backupEveryHours: getSetting('backupEveryHours', 24),
	backupKeep: getSetting('backupKeep', 7),
	publicExplore: getSetting('publicExplore', false),
	lockoutAttempts: getSetting('lockoutAttempts', 5),
	lockoutMinutes: getSetting('lockoutMinutes', 30),
	currency: getSetting('currency', 'USD')
});

export const randomToken = (bytes = 24) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url');
