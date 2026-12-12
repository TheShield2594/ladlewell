import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';

export const RESTORE_FILE = 'restore-pending.zip';

/** Called by db.ts before it opens the database: applies a backup staged from Settings → Backups. No db imports here. */
export function applyPendingRestore(dataDir: string, dbFile: string) {
	const pending = join(dataDir, RESTORE_FILE);
	if (!existsSync(pending)) return;
	const files = unzipSync(readFileSync(pending));
	const images = join(dataDir, 'images');
	const assets = join(dataDir, 'assets');
	const brand = join(dataDir, 'brand');
	for (const suffix of ['', '-wal', '-shm']) if (existsSync(dbFile + suffix)) rmSync(dbFile + suffix);
	for (const dir of [images, assets, brand]) {
		rmSync(dir, { recursive: true, force: true });
		mkdirSync(dir, { recursive: true });
	}
	for (const [name, data] of Object.entries(files)) {
		if (name === 'ladlewell.db') writeFileSync(dbFile, data);
		else if (/^images\/[\w-]+\.\w+$/.test(name)) writeFileSync(join(images, name.slice(7)), data);
		else if (/^assets\/[0-9a-f-]{36}$/.test(name)) writeFileSync(join(assets, name.slice(7)), data);
		else if (/^brand\/[\w-]+\.(png|svg|jpg|webp)$/.test(name)) writeFileSync(join(brand, name.slice(6)), data);
	}
	unlinkSync(pending);
	console.log('[ladlewell] restored a backup');
}
