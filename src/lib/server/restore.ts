import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openZip } from './zip-stream';

/* What happens to the data before db.ts opens it: a restore staged from Settings → Backups, and the copy made
   before an upgrade. No db imports here. */

export const RESTORE_FILE = 'restore-pending.zip';
/** A restore that couldn't be applied is set aside under this name, so the next start doesn't try it again. */
export const FAILED_FILE = 'restore-failed.zip';
/** Being unpacked; gets the second name once all of it is there, and only then does the current data go. */
const UNPACKING = '.restore-unpacking';
const UNPACKED = '.restore-unpacked';
const DB_NAME = 'ladlewell.db';
const FOLDERS = ['images', 'assets', 'brand'];

export const NEWER = 'It comes from a newer version of Ladlewell. Update Ladlewell first.';

/** Why a file can't be used as this version's database (`newest` is the last migration it knows), or null when it can. */
export function problemWithDatabase(file: string, newest: number): string | null {
	let db: DatabaseSync | undefined;
	try {
		db = new DatabaseSync(file);
		const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
		const tables = db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('users', 'recipes', 'settings')").get() as { n: number };
		if (version < 1 || tables.n < 3) return 'The database in it isn’t Ladlewell’s.';
		if (version > newest) return NEWER;
		const { quick_check: said } = db.prepare('PRAGMA quick_check(1)').get() as { quick_check: string };
		return said === 'ok' ? null : 'The database in it is damaged.';
	} catch {
		return 'The database in it is damaged.';
	} finally {
		db?.close();
	}
}

/** Rename, or copy when the two are on different disks (LADLEWELL_DB may be anywhere). */
function move(from: string, to: string) {
	try {
		renameSync(from, to);
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
		cpSync(from, to, { recursive: true });
	}
}

/** Unpack a backup into `to`, throwing when its database can't be used or the disk is full. */
function unpack(zipFile: string, to: string, newest: number) {
	rmSync(to, { recursive: true, force: true });
	for (const dir of FOLDERS) mkdirSync(join(to, dir), { recursive: true });
	const zip = openZip(zipFile);
	let unreadable = 0;
	try {
		for (const e of zip.entries) {
			if (e.name === DB_NAME) zip.extract(e, join(to, DB_NAME));
			else if (/^(images\/[\w-]+\.\w+|assets\/[0-9a-f-]{36}|brand\/[\w-]+\.(png|svg|jpg|webp))$/.test(e.name)) {
				try {
					zip.extract(e, join(to, e.name));
				} catch (err) {
					// One damaged photo doesn't cost the rest. A full disk does: those errors have a code in words.
					if (typeof (err as NodeJS.ErrnoException).code === 'string') throw err;
					rmSync(join(to, e.name), { force: true });
					unreadable++;
				}
			}
		}
	} finally {
		zip.close();
	}
	if (!existsSync(join(to, DB_NAME))) throw new Error('There’s no ladlewell.db in it.');
	const wrong = problemWithDatabase(join(to, DB_NAME), newest);
	if (wrong) throw new Error(wrong);
	if (unreadable) console.warn(`[ladlewell] ${unreadable} photos or attachments in the backup are damaged and were left out`);
}

/** Put unpacked data in place of the current data. Stopped halfway, the next start carries on from what's left. */
function putInPlace(dataDir: string, dbFile: string) {
	const from = join(dataDir, UNPACKED);
	if (existsSync(join(from, DB_NAME))) {
		for (const suffix of ['', '-wal', '-shm']) rmSync(dbFile + suffix, { force: true });
		mkdirSync(dirname(dbFile), { recursive: true });
		move(join(from, DB_NAME), dbFile);
	}
	for (const dir of FOLDERS) {
		if (!existsSync(join(from, dir))) continue;
		rmSync(join(dataDir, dir), { recursive: true, force: true });
		move(join(from, dir), join(dataDir, dir));
	}
	rmSync(join(dataDir, RESTORE_FILE), { force: true });
	rmSync(from, { recursive: true, force: true });
	console.log('[ladlewell] restored a backup');
}

/**
 * Called by db.ts before it opens the database: applies a staged backup. It's unpacked and checked beside the
 * current data first; when that fails the current data stays, and the answer says why.
 */
export function applyPendingRestore(dataDir: string, dbFile: string, newest: number): { restored: boolean; failed?: string } {
	const pending = join(dataDir, RESTORE_FILE);
	if (existsSync(join(dataDir, UNPACKED))) {
		putInPlace(dataDir, dbFile);
		return { restored: true };
	}
	if (!existsSync(pending)) return { restored: false };
	const unpacking = join(dataDir, UNPACKING);
	try {
		unpack(pending, unpacking, newest);
		renameSync(unpacking, join(dataDir, UNPACKED));
	} catch (e) {
		const failed = (e as Error).message;
		rmSync(unpacking, { recursive: true, force: true });
		renameSync(pending, join(dataDir, FAILED_FILE));
		console.error(`[ladlewell] the restore couldn't be applied, so the data stays as it was. The backup is now ${FAILED_FILE}. ${failed}`);
		return { restored: false, failed };
	}
	putInPlace(dataDir, dbFile);
	return { restored: true };
}

const COPY = /^ladlewell-before-upgrade-from-\d+\.db$/;
const KEEP_COPIES = 3;

/** Copy the database into the backups folder before migrations change it, keeping the last few. Throws when it can't. */
export function copyBeforeUpgrade(db: DatabaseSync, version: number, dir: string): string {
	mkdirSync(dir, { recursive: true });
	const name = `ladlewell-before-upgrade-from-${version}.db`;
	const partial = join(dir, `.${name}.partial`);
	rmSync(partial, { force: true });
	try {
		db.exec(`VACUUM INTO '${partial.replace(/'/g, "''")}'`);
		renameSync(partial, join(dir, name));
	} catch (e) {
		rmSync(partial, { force: true });
		throw new Error(`The database has to be upgraded, but the copy to make first failed, so nothing was changed: ${(e as Error).message}`, { cause: e });
	}
	const copies = readdirSync(dir).filter((f) => COPY.test(f)).map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs })).sort((a, b) => b.at - a.at);
	for (const { f } of copies.slice(KEEP_COPIES)) unlinkSync(join(dir, f));
	return name;
}
