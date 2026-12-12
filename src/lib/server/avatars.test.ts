import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get, IMAGE_DIR } = await import('./db');
const { createUser } = await import('./auth');
const { setAvatar, removeAvatar, MAX_AVATAR } = await import('./avatars');
const { report } = await import('./maintenance');

const png = (n: number) => { const b = new Uint8Array(64); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); b[20] = n; return b; };
const avatarOf = (id: string) => get<{ avatar: string | null }>('SELECT avatar FROM users WHERE id = ?', id)?.avatar ?? null;

describe('profile pictures', () => {
	it('stores, replaces and removes a picture, and maintenance leaves it alone', () => {
		const id = createUser('pic@x.test', 'Pic', 'password1');
		expect(setAvatar(id, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]))).toBe(null);
		expect(setAvatar(id, new Uint8Array(MAX_AVATAR + 1))).toBe(null);
		const first = setAvatar(id, png(1))!;
		expect(first).toMatch(/^avatar-.+\.png$/);
		expect(avatarOf(id)).toBe(first);
		expect(report().orphanImages).toBe(0);
		const second = setAvatar(id, png(2))!;
		expect(second).not.toBe(first);
		expect(existsSync(join(IMAGE_DIR, first))).toBe(false);
		removeAvatar(id);
		expect(avatarOf(id)).toBe(null);
		expect(existsSync(join(IMAGE_DIR, second))).toBe(false);
	});
});

describe('reading uploads', () => {
	it('stops reading a body as soon as it is too large', async () => {
		const { readCapped, TooLarge, avatarBytes } = await import('./avatars');
		let pulled = 0;
		const body = new ReadableStream({
			pull(c) {
				pulled++;
				c.enqueue(new Uint8Array(1024 * 1024));
				if (pulled > 50) c.close();
			}
		});
		const req = new Request('http://x/', { method: 'POST', body, duplex: 'half' } as RequestInit);
		await expect(readCapped(req, 2 * 1024 * 1024)).rejects.toBeInstanceOf(TooLarge);
		expect(pulled).toBeLessThan(10);
		const form = new FormData();
		form.set('image', new Blob([png(3)]), 'a.png');
		expect((await avatarBytes(new Request('http://x/', { method: 'POST', body: form })))?.length).toBe(64);
	});

	it('refuses a picture for an account that is gone', () => {
		expect(setAvatar('no-such-user', png(4))).toBe(null);
	});
});
