import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeWebStream } from 'node:stream/web';
import { DATA_DIR, IMAGE_DIR, MIGRATIONS, db } from './db';
import { ASSET_DIR } from './assets';
import { BRAND_DIR } from './brand';
import { getSetting, setSetting, siteSettings } from './settings';
import { clearFailure } from './jobs';
import { FAILED_FILE, NEWER, RESTORE_FILE, problemWithDatabase } from './restore';
import { isWholeZip, openZip, staleFiles, writeZip, type ZipSource } from './zip-stream';

export const BACKUP_DIR = join(DATA_DIR, 'backups');
const PENDING = join(DATA_DIR, RESTORE_FILE);
const NAME = /^ladlewell-backup-[\dTZ-]+\.zip$/;
/** What a backup that's still being made is called. */
const UNFINISHED = /^\.(snapshot|partial)-/;

/** Backups run one after another; this settles when the last one asked for has finished. */
let queue: Promise<unknown> = Promise.resolve();
let waiting = 0;
export const backupRunning = () => waiting > 0;

/**
 * A full backup: a consistent copy of the database (VACUUM INTO) plus every photo and attachment.
 * Unlike the export zip, restoring it brings back everything: users, plans, lists, journal, settings.
 * It's written a piece at a time and gets its name only when it's complete, so a failure (a full disk, a
 * restart) never leaves something that looks like a backup.
 */
export function createBackup(): Promise<string> {
	waiting++;
	const made = queue.then(makeBackup).finally(() => waiting--);
	queue = made.catch(() => {});
	return made;
}

async function makeBackup(): Promise<string> {
	mkdirSync(BACKUP_DIR, { recursive: true });
	await Promise.all((await staleFiles(readdirSync(BACKUP_DIR).filter((f) => UNFINISHED.test(f)).map((f) => join(BACKUP_DIR, f)))).map((f) => rm(f, { force: true })));
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const snapshot = join(BACKUP_DIR, `.snapshot-${stamp}.db`);
	const partial = join(BACKUP_DIR, `.partial-${stamp}.zip`);
	const name = `ladlewell-backup-${stamp}.zip`;
	try {
		db.exec(`VACUUM INTO '${snapshot.replace(/'/g, "''")}'`);
		await writeZip(partial, filesToKeep(snapshot));
		await rename(partial, join(BACKUP_DIR, name));
	} finally {
		await Promise.all([rm(snapshot, { force: true }), rm(partial, { force: true })]);
	}
	clearFailure('backup');
	prune();
	return name;
}

function* filesToKeep(snapshot: string): Generator<ZipSource> {
	yield { name: 'ladlewell.db', path: snapshot };
	for (const [dir, prefix] of [[IMAGE_DIR, 'images/'], [ASSET_DIR, 'assets/'], [BRAND_DIR, 'brand/']] as const) {
		if (!existsSync(dir)) continue;
		for (const f of readdirSync(dir)) yield { name: prefix + f, path: join(dir, f) };
	}
}

const backupFiles = () => (existsSync(BACKUP_DIR) ? readdirSync(BACKUP_DIR).filter((f) => NAME.test(f)) : []);

function prune() {
	const keep = Math.max(1, siteSettings().backupKeep);
	listBackups().slice(keep).forEach((b) => unlinkSync(join(BACKUP_DIR, b.name)));
	// Earlier versions could leave an empty or cut-off file under a backup's name when making it failed.
	for (const f of backupFiles()) if (!isWholeZip(join(BACKUP_DIR, f))) unlinkSync(join(BACKUP_DIR, f));
}

/** The backups that can be restored, newest first: a file that was cut off isn't one, and doesn't count as recent. */
export function listBackups() {
	return backupFiles()
		.filter((name) => isWholeZip(join(BACKUP_DIR, name)))
		.map((name) => {
			const s = statSync(join(BACKUP_DIR, name));
			return { name, size: s.size, at: s.mtime.toISOString() };
		})
		.sort((a, b) => b.at.localeCompare(a.at));
}

export function backupPath(name: string): string | null {
	return NAME.test(name) && existsSync(join(BACKUP_DIR, name)) ? join(BACKUP_DIR, name) : null;
}

export function deleteBackup(name: string) {
	const p = backupPath(name);
	if (p) unlinkSync(p);
}

/**
 * Check an uploaded backup zip and stage it; it's applied the next time the server starts, before the database
 * opens. Today's state is backed up first, in case the restore was a mistake. Returns what's wrong with the
 * file, if anything. An upload can take a while: `stillMay` says whether who sent it (`by`) is still an admin after it.
 */
export async function stageRestore(upload: ReadableStream<Uint8Array>, by: string | null = null, stillMay = () => true): Promise<string | null> {
	const part = join(DATA_DIR, `.restore-${crypto.randomUUID()}.part`);
	try {
		const left = readdirSync(DATA_DIR).filter((f) => /^\.restore-.*\.part$/.test(f)).map((f) => join(DATA_DIR, f));
		await Promise.all((await staleFiles(left)).map((f) => rm(f, { force: true })));
		await pipeline(Readable.fromWeb(upload as NodeWebStream), createWriteStream(part));
		if (!stillMay()) return 'Only admins can change this.';
		const wrong = problemWith(part);
		if (wrong) return wrong;
		await createBackup();
		if (!stillMay()) return 'Only admins can change this.';
		await rename(part, PENDING);
		setSetting('restoreBy', by);
		await forgetFailedRestore();
		return null;
	} finally {
		await rm(part, { force: true });
	}
}

/** Don't apply the staged restore after all. */
export const cancelRestore = () => rmSync(PENDING, { force: true });

/** The same for one staged by someone who is no longer an admin. */
export function dropRestoreOf(userId: string) {
	if (getSetting<string | null>('restoreBy', null) === userId) cancelRestore();
}

/** Forget a restore that couldn't be applied, with the file it was set aside in. */
export async function forgetFailedRestore() {
	await rm(join(DATA_DIR, FAILED_FILE), { force: true });
	clearFailure('restore');
}

/** The database is taken out of the zip and opened: finding out at the next start that it can't be used is too late. */
function problemWith(path: string): string | null {
	let zip: ReturnType<typeof openZip>;
	try {
		zip = openZip(path);
	} catch {
		return 'That isn’t a zip file.';
	}
	const copy = path.replace(/\.part$/, '.db.part');
	try {
		const e = zip.entries.find((x) => x.name === 'ladlewell.db');
		if (!e) return 'That zip isn’t a Ladlewell backup (no ladlewell.db inside).';
		try {
			zip.extract(e, copy);
		} catch (err) {
			if (typeof (err as NodeJS.ErrnoException).code === 'string') throw err; // a full disk, not the file
			return DAMAGED;
		}
		const wrong = problemWithDatabase(copy, MIGRATIONS.length);
		return wrong === NEWER ? 'That backup comes from a newer version of Ladlewell. Update Ladlewell first.' : wrong && DAMAGED;
	} finally {
		zip.close();
		for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(copy + suffix, { force: true });
	}
}

const DAMAGED = 'The database in that backup is damaged, or isn’t Ladlewell’s.';

export const restorePending = () => existsSync(PENDING);

export function lastBackupAt(): number {
	const [latest] = listBackups();
	return latest ? Date.parse(latest.at) : 0;
}
