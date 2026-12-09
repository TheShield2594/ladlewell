import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync, unzipSync } from 'fflate';
import { DATA_DIR, IMAGE_DIR, db } from './db';
import { ASSET_DIR } from './images';
import { BRAND_DIR } from './brand';
import { siteSettings } from './settings';
import { RESTORE_FILE } from './restore';

export const BACKUP_DIR = join(DATA_DIR, 'backups');
const PENDING = join(DATA_DIR, RESTORE_FILE);
const NAME = /^ladlewell-backup-[\dTZ-]+\.zip$/;

/**
 * A full backup: a consistent copy of the database (VACUUM INTO) plus every photo and attachment.
 * Unlike the export zip, restoring it brings back everything: users, plans, lists, journal, settings.
 */
export function createBackup(): string {
	mkdirSync(BACKUP_DIR, { recursive: true });
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const tmp = join(BACKUP_DIR, `.snapshot-${stamp}.db`);
	db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
	const files: Record<string, Uint8Array> = { 'ladlewell.db': readFileSync(tmp) };
	unlinkSync(tmp);
	for (const [dir, prefix] of [[IMAGE_DIR, 'images/'], [ASSET_DIR, 'assets/'], [BRAND_DIR, 'brand/']] as const) {
		if (!existsSync(dir)) continue;
		for (const f of readdirSync(dir)) files[prefix + f] = readFileSync(join(dir, f));
	}
	const name = `ladlewell-backup-${stamp}.zip`;
	writeFileSync(join(BACKUP_DIR, name), zipSync(files, { level: 0 }));
	prune();
	return name;
}

function prune() {
	const keep = Math.max(1, siteSettings().backupKeep);
	listBackups().slice(keep).forEach((b) => unlinkSync(join(BACKUP_DIR, b.name)));
}

export function listBackups() {
	if (!existsSync(BACKUP_DIR)) return [];
	return readdirSync(BACKUP_DIR)
		.filter((f) => NAME.test(f))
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

/** Check a backup zip and stage it; it's applied the next time the server starts, before the database opens. */
export function stageRestore(bytes: Uint8Array): string | null {
	let files: Record<string, Uint8Array>;
	try {
		files = unzipSync(bytes, { filter: (f) => f.name === 'ladlewell.db' });
	} catch {
		return 'That isn’t a zip file.';
	}
	const dbBytes = files['ladlewell.db'];
	if (!dbBytes || new TextDecoder().decode(dbBytes.slice(0, 15)) !== 'SQLite format 3') return 'That zip isn’t a Ladlewell backup (no ladlewell.db inside).';
	writeFileSync(PENDING, bytes);
	return null;
}

export const restorePending = () => existsSync(PENDING);

export function lastBackupAt(): number {
	return listBackups()[0] ? Date.parse(listBackups()[0].at) : 0;
}
