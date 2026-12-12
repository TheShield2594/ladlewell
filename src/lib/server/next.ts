/** Where to go after signing in: a path on this site, never another host ("//x", "/\\x"). */
export function safeNext(next: string | null | undefined): string {
	if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
	try {
		const u = new URL(next, 'http://ladlewell.invalid');
		return u.origin === 'http://ladlewell.invalid' ? next : '/';
	} catch {
		return '/';
	}
}
