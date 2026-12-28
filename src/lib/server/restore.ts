import { existsSync, mkdirSync, rmSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { openZip } from './zip-stream';

export const RESTORE_FILE = 'restore-pending.zip';

/** Called by db.ts before it opens the database: applies a backup staged from Settings → Backups. No db imports here. */
export function applyPendingRestore(dataDir: string, dbFile: string) {
	const pending = join(dataDir, RESTORE_FILE);
	if (!existsSync(pending)) return;
	// Opened first: a file that can't be read leaves everything as it was.
	const zip = openZip(pending);
	const images = join(dataDir, 'images');
	const assets = join(dataDir, 'assets');
	const brand = join(dataDir, 'brand');
	for (const suffix of ['', '-wal', '-shm']) if (existsSync(dbFile + suffix)) rmSync(dbFile + suffix);
	for (const dir of [images, assets, brand]) {
		rmSync(dir, { recursive: true, force: true });
		mkdirSync(dir, { recursive: true });
	}
	for (const e of zip.entries) {
		if (e.name === 'ladlewell.db') zip.extract(e, dbFile);
		else if (/^images\/[\w-]+\.\w+$/.test(e.name)) zip.extract(e, join(images, e.name.slice(7)));
		else if (/^assets\/[0-9a-f-]{36}$/.test(e.name)) zip.extract(e, join(assets, e.name.slice(7)));
		else if (/^brand\/[\w-]+\.(png|svg|jpg|webp)$/.test(e.name)) zip.extract(e, join(brand, e.name.slice(6)));
	}
	zip.close();
	unlinkSync(pending);
	console.log('[ladlewell] restored a backup');
}
