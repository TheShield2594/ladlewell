import { existsSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { all, db, DATA_DIR, IMAGE_DIR, run } from './db';
import { ASSET_DIR } from './assets';
import { cleanSizes, SIZES_DIR } from './photo-sizes';

// A file may go between listing and measuring it, as photos' smaller versions do while they're written.
const dirSize = (dir: string) => (existsSync(dir) ? readdirSync(dir).reduce((n, f) => n + (statSync(join(dir, f), { throwIfNoEntry: false })?.size ?? 0), 0) : 0);

function orphans() {
	const usedImages = new Set(all<{ f: string }>('SELECT image AS f FROM recipes WHERE image IS NOT NULL UNION SELECT image FROM journal WHERE image IS NOT NULL UNION SELECT image FROM recipe_versions WHERE image IS NOT NULL UNION SELECT avatar FROM users WHERE avatar IS NOT NULL').map((r) => r.f));
	const usedAssets = new Set(all<{ f: string }>('SELECT file AS f FROM recipe_assets').map((r) => r.f));
	return {
		images: existsSync(IMAGE_DIR) ? readdirSync(IMAGE_DIR).filter((f) => !usedImages.has(f)) : [],
		assets: existsSync(ASSET_DIR) ? readdirSync(ASSET_DIR).filter((f) => !usedAssets.has(f)) : []
	};
}

export function report() {
	const o = orphans();
	const dbFile = join(DATA_DIR, 'ladlewell.db');
	return {
		dataDir: DATA_DIR,
		node: process.version,
		uptime: Math.round(process.uptime()),
		dbSize: existsSync(dbFile) ? statSync(dbFile).size + (existsSync(dbFile + '-wal') ? statSync(dbFile + '-wal').size : 0) : 0,
		imageSize: dirSize(IMAGE_DIR) + dirSize(SIZES_DIR),
		assetSize: dirSize(ASSET_DIR),
		orphanImages: o.images.length,
		orphanAssets: o.assets.length,
		unusedTerms: all<{ n: number }>('SELECT count(*) AS n FROM terms WHERE id NOT IN (SELECT term_id FROM recipe_terms)')[0].n,
		sessions: all<{ n: number }>('SELECT count(*) AS n FROM sessions')[0].n,
		counts: all<Record<string, number>>(
			`SELECT (SELECT count(*) FROM recipes) AS recipes, (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM meal_plan) AS meals,
			 (SELECT count(*) FROM shopping_items) AS shopping, (SELECT count(*) FROM pantry_items) AS pantry, (SELECT count(*) FROM journal) AS journal`
		)[0]
	};
}

export function cleanOrphans() {
	const o = orphans();
	for (const f of o.images) unlinkSync(join(IMAGE_DIR, f));
	for (const f of o.assets) unlinkSync(join(ASSET_DIR, f));
	cleanSizes();
	return o.images.length + o.assets.length;
}

export function cleanTerms() {
	return Number(run('DELETE FROM terms WHERE id NOT IN (SELECT term_id FROM recipe_terms)').changes);
}

export function vacuum() {
	db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;');
}
