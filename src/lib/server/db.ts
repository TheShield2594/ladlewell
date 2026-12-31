import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { applyPendingRestore, copyBeforeUpgrade } from './restore';
import { termSlug } from '$lib/format';

export const DATA_DIR = process.env.LADLEWELL_DATA ?? join(process.cwd(), 'data');
export const IMAGE_DIR = join(DATA_DIR, 'images');
mkdirSync(IMAGE_DIR, { recursive: true });

/** One numbered migration: SQL to run, a JS step with the database, or both (the SQL first). */
export type Migration = string | { sql?: string; run?: (db: DatabaseSync) => void };

export const MIGRATIONS: Migration[] = [
	/* 1: initial schema */ `
	CREATE TABLE users (
		id TEXT PRIMARY KEY,
		email TEXT NOT NULL UNIQUE COLLATE NOCASE,
		name TEXT NOT NULL,
		password_hash TEXT NOT NULL,
		is_admin INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE sessions (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		expires_at INTEGER NOT NULL
	);
	CREATE TABLE recipes (
		id TEXT PRIMARY KEY,
		slug TEXT NOT NULL UNIQUE,
		name TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		image TEXT,
		source_url TEXT,
		prep_minutes INTEGER,
		cook_minutes INTEGER,
		total_minutes INTEGER,
		servings REAL,
		yield_text TEXT,
		cook_temp TEXT,
		nutrition TEXT,
		created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
		import_source TEXT,
		external_id TEXT,
		created_at TEXT NOT NULL DEFAULT (datetime('now')),
		updated_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE INDEX recipes_external ON recipes(import_source, external_id);
	CREATE TABLE recipe_ingredients (
		id INTEGER PRIMARY KEY,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		position INTEGER NOT NULL,
		section TEXT,
		quantity REAL,
		unit TEXT,
		food TEXT,
		note TEXT,
		original_text TEXT
	);
	CREATE INDEX ri_recipe ON recipe_ingredients(recipe_id, position);
	CREATE TABLE recipe_steps (
		id INTEGER PRIMARY KEY,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		position INTEGER NOT NULL,
		section TEXT,
		text TEXT NOT NULL,
		timer_seconds INTEGER
	);
	CREATE INDEX rs_recipe ON recipe_steps(recipe_id, position);
	CREATE TABLE recipe_notes (
		id INTEGER PRIMARY KEY,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		position INTEGER NOT NULL,
		title TEXT NOT NULL DEFAULT '',
		text TEXT NOT NULL DEFAULT ''
	);
	CREATE TABLE terms (
		id TEXT PRIMARY KEY,
		kind TEXT NOT NULL CHECK (kind IN ('tag','category','tool')),
		name TEXT NOT NULL,
		slug TEXT NOT NULL,
		UNIQUE(kind, slug)
	);
	CREATE TABLE recipe_terms (
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		term_id TEXT NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
		PRIMARY KEY (recipe_id, term_id)
	);
	CREATE TABLE user_recipes (
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		rating REAL,
		favorite INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (user_id, recipe_id)
	);
	CREATE TABLE journal (
		id TEXT PRIMARY KEY,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
		kind TEXT NOT NULL DEFAULT 'made' CHECK (kind IN ('made','comment','note')),
		subject TEXT NOT NULL DEFAULT '',
		body TEXT NOT NULL DEFAULT '',
		at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE INDEX journal_recipe ON journal(recipe_id, at);
	CREATE TABLE meal_plan (
		id TEXT PRIMARY KEY,
		date TEXT NOT NULL,
		meal TEXT NOT NULL DEFAULT 'dinner',
		recipe_id TEXT REFERENCES recipes(id) ON DELETE CASCADE,
		title TEXT NOT NULL DEFAULT '',
		note TEXT NOT NULL DEFAULT '',
		scale REAL NOT NULL DEFAULT 1,
		created_by TEXT REFERENCES users(id) ON DELETE SET NULL
	);
	CREATE INDEX meal_plan_date ON meal_plan(date);
	CREATE TABLE shopping_lists (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE shopping_items (
		id TEXT PRIMARY KEY,
		list_id TEXT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
		position INTEGER NOT NULL DEFAULT 0,
		checked INTEGER NOT NULL DEFAULT 0,
		quantity REAL,
		unit TEXT,
		food TEXT,
		note TEXT,
		aisle TEXT,
		recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL
	);
	CREATE INDEX shopping_items_list ON shopping_items(list_id, position);
	CREATE TABLE pantry_items (
		id TEXT PRIMARY KEY,
		food TEXT NOT NULL,
		quantity REAL,
		unit TEXT,
		minimum_quantity REAL,
		location TEXT,
		expires_on TEXT,
		note TEXT,
		updated_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE imports (
		id TEXT PRIMARY KEY,
		source TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'running',
		summary TEXT,
		log TEXT NOT NULL DEFAULT '[]',
		created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now')),
		finished_at TEXT
	);
	`,
	/* 2: key/value settings (share tokens, preferences), API tokens, cookbooks */ `
	CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
	CREATE TABLE api_tokens (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		name TEXT NOT NULL,
		token_hash TEXT NOT NULL UNIQUE,
		created_at TEXT NOT NULL DEFAULT (datetime('now')),
		last_used_at TEXT
	);
	CREATE TABLE cookbooks (
		id TEXT PRIMARY KEY,
		slug TEXT NOT NULL UNIQUE,
		name TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		position INTEGER NOT NULL DEFAULT 0,
		filter TEXT NOT NULL DEFAULT '{}'
	);
	`,
	/* 3: parity — recipe settings, sub-recipes, assets, journal photos, aisles, invites, resets, rules, webhooks */ `
	ALTER TABLE recipes ADD COLUMN settings TEXT NOT NULL DEFAULT '{}';
	ALTER TABLE recipe_ingredients ADD COLUMN ref_recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL;
	ALTER TABLE journal ADD COLUMN image TEXT;
	CREATE TABLE recipe_assets (
		id TEXT PRIMARY KEY,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		name TEXT NOT NULL,
		file TEXT NOT NULL,
		mime TEXT NOT NULL DEFAULT 'application/octet-stream',
		size INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE TABLE aisle_overrides (food TEXT PRIMARY KEY COLLATE NOCASE, aisle TEXT NOT NULL);
	CREATE TABLE invites (
		token TEXT PRIMARY KEY,
		created_by TEXT REFERENCES users(id) ON DELETE CASCADE,
		is_admin INTEGER NOT NULL DEFAULT 0,
		uses_left INTEGER NOT NULL DEFAULT 1,
		expires_at INTEGER NOT NULL
	);
	CREATE TABLE password_resets (
		token TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		expires_at INTEGER NOT NULL
	);
	CREATE TABLE meal_rules (
		id TEXT PRIMARY KEY,
		day INTEGER,
		meal TEXT,
		categories TEXT NOT NULL DEFAULT '[]',
		tags TEXT NOT NULL DEFAULT '[]'
	);
	CREATE TABLE webhooks (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		url TEXT NOT NULL,
		events TEXT NOT NULL DEFAULT '[]',
		daily_at TEXT,
		enabled INTEGER NOT NULL DEFAULT 1,
		last_daily TEXT,
		last_status TEXT
	);
	`,
	/* 4: households, sign-in providers, languages, ingredient ↔ step links */ `
	CREATE TABLE households (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	INSERT INTO households (id, name) VALUES ('home', 'Home');
	ALTER TABLE users ADD COLUMN household_id TEXT NOT NULL DEFAULT 'home';
	ALTER TABLE users ADD COLUMN locale TEXT;
	ALTER TABLE users ADD COLUMN auth_provider TEXT;
	ALTER TABLE users ADD COLUMN auth_subject TEXT;
	CREATE UNIQUE INDEX users_auth ON users(auth_provider, auth_subject) WHERE auth_subject IS NOT NULL;
	ALTER TABLE meal_plan ADD COLUMN household_id TEXT NOT NULL DEFAULT 'home';
	ALTER TABLE shopping_lists ADD COLUMN household_id TEXT NOT NULL DEFAULT 'home';
	ALTER TABLE pantry_items ADD COLUMN household_id TEXT NOT NULL DEFAULT 'home';
	ALTER TABLE meal_rules ADD COLUMN household_id TEXT NOT NULL DEFAULT 'home';
	ALTER TABLE webhooks ADD COLUMN household_id TEXT NOT NULL DEFAULT 'home';
	ALTER TABLE invites ADD COLUMN household_id TEXT NOT NULL DEFAULT 'home';
	CREATE INDEX meal_plan_household ON meal_plan(household_id, date);
	ALTER TABLE recipe_steps ADD COLUMN ingredient_refs TEXT;
	`,
	/* 5: food, unit and label records; substitutions; list recipes and store order */ `
	CREATE TABLE labels (name TEXT PRIMARY KEY COLLATE NOCASE, color TEXT);
	INSERT INTO labels (name, color) VALUES
		('Produce', '#6B9E5A'), ('Meat & fish', '#C2574B'), ('Dairy & eggs', '#E3B94F'), ('Bakery', '#B9834E'),
		('Pantry', '#8C7A6B'), ('Frozen', '#5B8FB9'), ('Drinks', '#7B6BB0'), ('Household', '#7A8A8C');
	INSERT OR IGNORE INTO labels (name) SELECT DISTINCT aisle FROM aisle_overrides;
	CREATE TABLE foods (
		name TEXT PRIMARY KEY COLLATE NOCASE,
		plural TEXT,
		aliases TEXT NOT NULL DEFAULT '[]',
		label TEXT,
		on_hand INTEGER NOT NULL DEFAULT 0,
		substitutes TEXT NOT NULL DEFAULT '[]'
	);
	INSERT INTO foods (name, label) SELECT food, aisle FROM aisle_overrides;
	DROP TABLE aisle_overrides;
	CREATE TABLE units (
		name TEXT PRIMARY KEY COLLATE NOCASE,
		plural TEXT,
		abbreviation TEXT,
		use_abbreviation INTEGER NOT NULL DEFAULT 0,
		fraction INTEGER NOT NULL DEFAULT 1,
		aliases TEXT NOT NULL DEFAULT '[]'
	);
	ALTER TABLE recipe_ingredients ADD COLUMN substitutes TEXT;
	ALTER TABLE shopping_lists ADD COLUMN label_order TEXT NOT NULL DEFAULT '[]';
	-- 1 when a recipe made the item; anything else (typed, restocked, imported) is the person's own and outlives its recipes.
	ALTER TABLE shopping_items ADD COLUMN from_recipe INTEGER NOT NULL DEFAULT 0;
	CREATE TABLE shopping_list_recipes (
		list_id TEXT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		scale REAL NOT NULL DEFAULT 1,
		added_at TEXT NOT NULL DEFAULT (datetime('now')),
		PRIMARY KEY (list_id, recipe_id)
	);
	CREATE TABLE shopping_item_sources (
		item_id TEXT NOT NULL REFERENCES shopping_items(id) ON DELETE CASCADE,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		quantity REAL,
		PRIMARY KEY (item_id, recipe_id)
	);
	`,
	/* 6: user names for sign-in; the household a recipe belongs to (edits can be locked to it) */ `
	ALTER TABLE users ADD COLUMN username TEXT COLLATE NOCASE;
	CREATE UNIQUE INDEX users_username ON users(username) WHERE username IS NOT NULL;
	ALTER TABLE recipes ADD COLUMN household_id TEXT;
	UPDATE recipes SET household_id = (SELECT household_id FROM users WHERE users.id = recipes.created_by);
	`,
	/* 7: free-form key/value "extras" on recipes (Mealie's extras), kept in order */ `
	ALTER TABLE recipes ADD COLUMN extras TEXT NOT NULL DEFAULT '{}';
	`,
	/* 8: finer permissions, sign-in lockout, meal-plan rules by food and household, household and public cookbooks */ `
	-- Members could already organize and manage data, so those start on; inviting and managing the household start off.
	ALTER TABLE users ADD COLUMN can_invite INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE users ADD COLUMN can_manage INTEGER NOT NULL DEFAULT 1;
	ALTER TABLE users ADD COLUMN can_organize INTEGER NOT NULL DEFAULT 1;
	ALTER TABLE users ADD COLUMN can_manage_household INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE users ADD COLUMN login_attempts INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE users ADD COLUMN locked_until INTEGER;
	ALTER TABLE meal_rules ADD COLUMN foods TEXT NOT NULL DEFAULT '[]';
	ALTER TABLE meal_rules ADD COLUMN exclude_foods TEXT NOT NULL DEFAULT '[]';
	ALTER TABLE meal_rules ADD COLUMN households TEXT NOT NULL DEFAULT '[]';
	-- NULL: every household sees the cookbook (as all of them did before).
	ALTER TABLE cookbooks ADD COLUMN household_id TEXT REFERENCES households(id) ON DELETE CASCADE;
	ALTER TABLE cookbooks ADD COLUMN public INTEGER NOT NULL DEFAULT 0;
	`,
	/* 9: profile pictures; AI providers and prompt overrides */ `
	ALTER TABLE users ADD COLUMN avatar TEXT;
	CREATE TABLE ai_providers (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		base_url TEXT NOT NULL,
		api_key TEXT,
		model TEXT NOT NULL,
		headers TEXT NOT NULL DEFAULT '{}',
		params TEXT NOT NULL DEFAULT '{}',
		timeout_seconds INTEGER NOT NULL DEFAULT 60,
		position INTEGER NOT NULL DEFAULT 0
	);
	`,
	/* 10: a recipe's share link lives on the recipe (it was a pair of "share:"/"sharetoken:" settings rows), so it goes with it */ `
	ALTER TABLE recipes ADD COLUMN share_token TEXT;
	UPDATE recipes SET share_token = (SELECT value FROM settings WHERE key = 'share:' || recipes.id);
	CREATE UNIQUE INDEX recipes_share_token ON recipes(share_token) WHERE share_token IS NOT NULL;
	DELETE FROM settings WHERE key LIKE 'share:%' OR key LIKE 'sharetoken:%';
	`,
	/* 11: calendar links, household preferences and kitchen tools move from settings rows onto their user or household */ `
	ALTER TABLE users ADD COLUMN ical_token TEXT;
	UPDATE users SET ical_token = (SELECT substr(key, 6) FROM settings WHERE key LIKE 'ical:%' AND value = users.id LIMIT 1);
	CREATE UNIQUE INDEX users_ical_token ON users(ical_token) WHERE ical_token IS NOT NULL;
	ALTER TABLE households ADD COLUMN preferences TEXT NOT NULL DEFAULT '{}';
	-- NULL: the household hasn't picked its tools yet, so the pantry's finder doesn't consider them.
	ALTER TABLE households ADD COLUMN kitchen_tools TEXT;
	UPDATE households SET
		preferences = coalesce((SELECT value FROM settings WHERE key = 'household:' || households.id), '{}'),
		kitchen_tools = (SELECT value FROM settings WHERE key = 'tools:' || households.id);
	DELETE FROM settings WHERE key LIKE 'ical:%' OR key LIKE 'household:%' OR key LIKE 'tools:%';
	`,
	/* 12: remembered renames of the built-in aisles were "aisle-rename:<builtin>" rows in settings — the last
	   domain data there — and move to their own table, so settings holds only site settings */
	`CREATE TABLE builtin_aisles (builtin TEXT PRIMARY KEY, name TEXT NOT NULL);
	INSERT INTO builtin_aisles (builtin, name) SELECT substr(key, 14), value FROM settings WHERE key LIKE 'aisle-rename:%';
	DELETE FROM settings WHERE key LIKE 'aisle-rename:%';
	`,
	/* 13: accounts that predate user names get one here, not by a lazy step on every start */
	{ run: backfillUsernames },
	/* 14: the single provider of earlier versions (Settings → AI, its key sometimes only in AI_API_KEY) becomes
	   the first saved providers. An install whose lazy predecessor already moved it has empty ai settings, so
	   this moves nothing there and just clears the leftover ai.migrated flag: the version number says it now. */
	{ run: moveSingleAiProvider },
	/* 15: deleting a recipe moves it to the trash, where it waits (and can be restored) until it is purged */ `
	ALTER TABLE recipes ADD COLUMN deleted_at TEXT;
	ALTER TABLE recipes ADD COLUMN deleted_by TEXT REFERENCES users(id) ON DELETE SET NULL;
	CREATE INDEX recipes_deleted ON recipes(deleted_at) WHERE deleted_at IS NOT NULL;
	`,
	/* 16: two-step sign-in with an authenticator app. totp_pending holds a secret being set up until a code confirms it;
	   recovery_codes are SHA-256 hashes; a sign-in challenge is the step between a right password and a right code */ `
	ALTER TABLE users ADD COLUMN totp_secret TEXT;
	ALTER TABLE users ADD COLUMN totp_pending TEXT;
	ALTER TABLE users ADD COLUMN totp_last_step INTEGER;
	ALTER TABLE users ADD COLUMN recovery_codes TEXT NOT NULL DEFAULT '[]';
	CREATE TABLE signin_challenges (
		token TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		next TEXT,
		attempts INTEGER NOT NULL DEFAULT 0,
		expires_at INTEGER NOT NULL
	);
	`,
	/* 17: allergens and diets. A food record may say what it contains (NULL: worked out from its name); each recipe
	   keeps the result for its ingredients, so the library can filter by it (filled in on the next start, see diet.ts) */ `
	ALTER TABLE foods ADD COLUMN allergens TEXT;
	ALTER TABLE foods ADD COLUMN diet TEXT;
	ALTER TABLE recipes ADD COLUMN allergens TEXT NOT NULL DEFAULT '[]';
	ALTER TABLE recipes ADD COLUMN diet TEXT;
	`,
	/* 18: cost and nutrition worked out from the ingredients. A food record may hold a price (JSON: amount for a
	   quantity and unit), nutrition per 100 g (JSON), what one piece weighs and how heavy a millilitre is */ `
	ALTER TABLE foods ADD COLUMN price TEXT;
	ALTER TABLE foods ADD COLUMN nutrition TEXT;
	ALTER TABLE foods ADD COLUMN grams_each REAL;
	ALTER TABLE foods ADD COLUMN grams_per_ml REAL;
	`,
	/* 19: meals planned to repeat share a series; each recipe keeps its nutrition per serving as numbers (JSON), so the
	   library can filter by it (filled in on the next start, with the allergens, see diet.ts) */ `
	ALTER TABLE meal_plan ADD COLUMN series_id TEXT;
	CREATE INDEX meal_plan_series ON meal_plan(series_id) WHERE series_id IS NOT NULL;
	ALTER TABLE recipes ADD COLUMN nutrients TEXT;
	`,
	/* 20: journal entries an import brought are marked, so importing again replaces only those. Each recipe keeps the
	   foods nothing is known about (JSON: names for allergens and for diet; NULL: nothing to go by), so the filters
	   leave it out rather than call it safe (filled in on the next start, see diet.ts) */ `
	ALTER TABLE journal ADD COLUMN imported INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE recipes ADD COLUMN unknown_foods TEXT;
	`,
	/* 21: indexes for large libraries: filtering by food and term, ratings, the newest first, the recipes that use a
	   recipe, and an import finding a recipe by its name or its id in the other app */ `
	CREATE INDEX ri_food ON recipe_ingredients(food COLLATE NOCASE, recipe_id);
	CREATE INDEX ri_ref ON recipe_ingredients(ref_recipe_id) WHERE ref_recipe_id IS NOT NULL;
	CREATE INDEX user_recipes_recipe ON user_recipes(recipe_id, user_id, rating, favorite);
	CREATE INDEX recipes_created ON recipes(created_at DESC) WHERE deleted_at IS NULL;
	CREATE INDEX recipe_terms_term ON recipe_terms(term_id, recipe_id);
	CREATE INDEX recipes_name ON recipes(name COLLATE NOCASE);
	CREATE INDEX recipes_external_id ON recipes(external_id) WHERE external_id IS NOT NULL;
	`,
	/* 22: list items, pantry items and planned meals deleted in the last day (JSON), so Undo can put them back, see undo.ts */ `
	CREATE TABLE removed_rows (
		kind TEXT NOT NULL,
		household_id TEXT NOT NULL,
		id TEXT NOT NULL,
		data TEXT NOT NULL,
		removed_at TEXT NOT NULL DEFAULT (datetime('now')),
		PRIMARY KEY (kind, household_id, id)
	);
	CREATE INDEX removed_rows_at ON removed_rows(removed_at);
	`,
	/* 23: slugs of tags, categories and tools keep the letters of every script; without a-z they all became "recipe" */
	{ run: respellTermSlugs },
	/* 24: a column nothing ever read */ `
	ALTER TABLE shopping_list_recipes DROP COLUMN added_at;
	`,
	/* 25: each time a recipe goes on a list gets a number that's never used again, so Undo knows which one a deleted
	   item belonged to and where that recipe was in the list, see shopping.ts */ `
	CREATE TABLE list_recipes_new (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		list_id TEXT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		scale REAL NOT NULL DEFAULT 1,
		UNIQUE (list_id, recipe_id)
	);
	INSERT INTO list_recipes_new (list_id, recipe_id, scale) SELECT list_id, recipe_id, scale FROM shopping_list_recipes ORDER BY rowid;
	DROP TABLE shopping_list_recipes;
	ALTER TABLE list_recipes_new RENAME TO shopping_list_recipes;
	`,
	/* 26: what a recipe was before each of its last edits (JSON) and the photo it had, see recipe-history.ts */ `
	CREATE TABLE recipe_versions (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
		data TEXT NOT NULL,
		image TEXT,
		edited_by TEXT REFERENCES users(id) ON DELETE SET NULL,
		edited_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
	CREATE INDEX recipe_versions_recipe ON recipe_versions(recipe_id, id);
	CREATE INDEX recipe_versions_image ON recipe_versions(image) WHERE image IS NOT NULL;
	`,
	/* 27: how many batches of another recipe an ingredient line uses, where a person set it, see sub-recipes.ts */ `
	ALTER TABLE recipe_ingredients ADD COLUMN ref_share REAL;
	`,
	/* 28: addresses take a recipe's slug or its id, so no slug may be another recipe's id */ `
	UPDATE recipes SET slug = 'recipe-' || lower(hex(randomblob(8))) WHERE EXISTS (SELECT 1 FROM recipes o WHERE o.id = recipes.slug AND o.id != recipes.id);
	`,
	/* 29: who made a reset link, which provider an outside sign-in belongs to, and browsers people signed in with, see known-devices.ts */ `
	ALTER TABLE password_resets ADD COLUMN created_by TEXT REFERENCES users(id) ON DELETE CASCADE;
	ALTER TABLE users ADD COLUMN auth_issuer TEXT;
	DROP INDEX users_auth;
	CREATE UNIQUE INDEX users_auth ON users(auth_provider, auth_subject, coalesce(auth_issuer, '')) WHERE auth_subject IS NOT NULL;
	CREATE TABLE known_devices (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		login_attempts INTEGER NOT NULL DEFAULT 0,
		locked_until INTEGER,
		used_at INTEGER NOT NULL
	);
	CREATE INDEX known_devices_user ON known_devices(user_id);
	`,
	/* 30: whose household made a cookbook, so others can't change one shared with them; who imported someone else's journal entry */ `
	ALTER TABLE cookbooks ADD COLUMN made_by TEXT REFERENCES households(id) ON DELETE SET NULL;
	ALTER TABLE journal ADD COLUMN imported_by TEXT REFERENCES users(id) ON DELETE SET NULL;
	`,
	/* 31: when someone last signed in through OpenID Connect; their API tokens work for so long after. Those here now start today */ `
	ALTER TABLE users ADD COLUMN provider_seen_at INTEGER;
	UPDATE users SET provider_seen_at = unixepoch() * 1000 WHERE auth_provider = 'oidc';
	`,
	/* 32: when the last wrong password or code was, so an old one isn't counted along with today's */ `
	ALTER TABLE users ADD COLUMN failed_at INTEGER;
	ALTER TABLE known_devices ADD COLUMN failed_at INTEGER;
	`
];

/**
 * Migration 23: new slugs for the terms whose old one lost letters. Saved cookbooks, meal rules and the "tools we own"
 * keep slugs, so they follow. Terms already merged into one can't be told apart any more and stay one.
 */
function respellTermSlugs(db: DatabaseSync) {
	type Term = { id: string; kind: string; name: string; slug: string };
	const moved: Record<string, Map<string, string>> = { tag: new Map(), category: new Map(), tool: new Map() };
	const terms = db.prepare('SELECT id, kind, name, slug FROM terms ORDER BY rowid').all() as Term[];
	const changed = terms.map((t) => ({ ...t, to: termSlug(t.name) })).filter((t) => t.to !== t.slug);
	// Out of the way first: a new slug may be one another term is about to leave.
	const respell = db.prepare('UPDATE terms SET slug = ? WHERE id = ?');
	for (const t of changed) respell.run(`moving:${t.id}`, t.id);
	for (const t of changed) {
		moved[t.kind]?.set(t.slug, t.to);
		const other = db.prepare('SELECT id FROM terms WHERE kind = ? AND slug = ?').get(t.kind, t.to) as { id: string } | undefined;
		if (!other) {
			respell.run(t.to, t.id);
			continue;
		}
		db.prepare('INSERT OR IGNORE INTO recipe_terms (recipe_id, term_id) SELECT recipe_id, ? FROM recipe_terms WHERE term_id = ?').run(other.id, t.id);
		db.prepare('DELETE FROM recipe_terms WHERE term_id = ?').run(t.id);
		db.prepare('DELETE FROM terms WHERE id = ?').run(t.id);
	}
	/** Rewrites the slug lists in a JSON column; `at` is where each kind's list is, or null when the column is the list. */
	const follow = (table: string, column: string, lists: { kind: string; at: string | null }[]) => {
		for (const r of db.prepare(`SELECT id, ${column} AS json FROM ${table} WHERE ${column} IS NOT NULL`).all() as { id: string; json: string }[]) {
			let value: any;
			try {
				value = JSON.parse(r.json);
			} catch {
				continue;
			}
			const was = JSON.stringify(value);
			for (const { kind, at } of lists) {
				const list = at ? value?.[at] : value;
				if (!Array.isArray(list)) continue;
				const next = [...new Set(list.map((v) => moved[kind].get(v) ?? v))];
				if (at) value[at] = next;
				else value = next;
			}
			const now = JSON.stringify(value);
			if (now !== was) db.prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`).run(now, r.id);
		}
	};
	follow('cookbooks', 'filter', [{ kind: 'tag', at: 'tags' }, { kind: 'category', at: 'categories' }, { kind: 'tool', at: 'tools' }]);
	follow('meal_rules', 'tags', [{ kind: 'tag', at: null }]);
	follow('meal_rules', 'categories', [{ kind: 'category', at: null }]);
	follow('households', 'kitchen_tools', [{ kind: 'tool', at: 'owned' }]);
}

/** Migration 13: gives accounts without one a user name. Was a lazy step on every start until it was versioned. */
function backfillUsernames(db: DatabaseSync) {
	const rows = db.prepare('SELECT id, email, name FROM users WHERE username IS NULL').all() as { id: string; email: string; name: string }[];
	for (const r of rows) {
		const base = usernameBase(r.email.split('@')[0] || r.name);
		for (let i = 1; ; i++) {
			const name = i === 1 ? base : `${base}${i}`;
			if (!db.prepare('SELECT 1 FROM users WHERE username = ?').get(name)) {
				db.prepare('UPDATE users SET username = ? WHERE id = ?').run(name, r.id);
				break;
			}
		}
	}
}

/**
 * Migration 14: the one provider earlier versions had (Settings → AI) becomes the first saved providers, with
 * a second one when a vision model was set (that one reads photos, so it becomes the default for that task).
 * The old settings rows and the ai.migrated flag are cleared either way: the version number says it from now on.
 */
function moveSingleAiProvider(db: DatabaseSync) {
	const setting = (k: string) => {
		const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(`site:ai.${k}`) as { value: string } | undefined;
		if (!row) return '';
		try {
			const v = JSON.parse(row.value);
			return typeof v === 'string' ? v : '';
		} catch {
			return '';
		}
	};
	const baseUrl = setting('baseUrl');
	const model = setting('model');
	if (baseUrl && model && !db.prepare('SELECT 1 FROM ai_providers LIMIT 1').get()) {
		// Earlier versions took each field from the environment or the form, so a key may have lived only in AI_API_KEY.
		// Not after a restore: the address then comes from the backup, and this server's key isn't for it.
		const apiKey = setting('apiKey') || (restoring ? '' : process.env.AI_API_KEY?.trim()) || null;
		const id = uid();
		db.prepare('INSERT INTO ai_providers (id, name, base_url, api_key, model, timeout_seconds, position) VALUES (?,?,?,?,?,120,0)').run(id, model, baseUrl, apiKey, model);
		const vision = setting('visionModel');
		if (vision && vision !== model) {
			const vid = uid();
			db.prepare('INSERT INTO ai_providers (id, name, base_url, api_key, model, timeout_seconds, position) VALUES (?,?,?,?,?,120,1)').run(vid, vision, baseUrl, apiKey, vision);
			db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('site:ai.task.image', JSON.stringify(vid));
		}
	}
	const drop = db.prepare('DELETE FROM settings WHERE key = ?');
	for (const k of ['baseUrl', 'model', 'apiKey', 'visionModel', 'migrated']) drop.run(`site:ai.${k}`);
}

/** Whether the database being opened just came out of a backup. */
let restoring = false;

/** Letters, digits, dots, dashes and underscores; 2–40 characters. */
export const USERNAME_RE = /^[\p{L}\p{N}._-]{2,40}$/u;
export function usernameBase(s: string): string {
	const clean = s.slice(0, 200).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}._-]+/gu, '').replace(/^[._-]+|[._-]+$/g, '').slice(0, 36);
	return clean.length >= 2 ? clean : `cook${clean}`;
}

/** Runs one migration — plain SQL, or a JS step — on a database; the runner and the tests of old databases use it. */
export function applyMigration(db: DatabaseSync, m: Migration) {
	if (typeof m === 'string') db.exec(m);
	else {
		if (m.sql) db.exec(m.sql);
		if (m.run) m.run(db);
	}
}

function open() {
	const file = process.env.LADLEWELL_DB ?? join(DATA_DIR, 'ladlewell.db');
	const restore = applyPendingRestore(DATA_DIR, file, MIGRATIONS.length);
	restoring = restore.restored;
	const db = openDatabase(file, join(DATA_DIR, 'backups'));
	restoring = false;
	// Shown in Settings → Backups, see jobs.ts. A backup may hold an old note of its own.
	if (restore.failed) db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('site:failed.restore', ?)").run(JSON.stringify({ at: new Date().toISOString(), message: restore.failed }));
	else if (restore.restored) {
		db.exec("DELETE FROM settings WHERE key IN ('site:failed.restore', 'site:restoreBy')");
		// Sign-ins, API tokens and one-time links from back then may have been ended or used since.
		for (const t of ['sessions', 'api_tokens', 'signin_challenges', 'password_resets', 'invites', 'known_devices']) db.exec(`DELETE FROM ${t}`);
	}
	return db;
}

/**
 * Open a database and bring it up to this version, after putting a copy of it in `copies`. One that a newer version
 * has already changed is refused: this one could misread it, or lose what it doesn't know about.
 */
export function openDatabase(file: string, copies: string): DatabaseSync {
	const db = new DatabaseSync(file);
	const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
	if (version > MIGRATIONS.length) {
		db.close();
		throw new Error(`${file} was last used by a newer version of Ladlewell (its data is at version ${version}, this one knows up to ${MIGRATIONS.length}). Nothing was changed. Run that version or a later one, or go back to a copy from before the upgrade: see “Run it” in the README.`);
	}
	db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
	if (version > 0 && version < MIGRATIONS.length) {
		const name = copyBeforeUpgrade(db, version, copies);
		console.log(`[ladlewell] upgrading the database; as it was, it's in backups/${name}`);
	}
	for (let v = version; v < MIGRATIONS.length; v++) {
		db.exec('BEGIN');
		try {
			applyMigration(db, MIGRATIONS[v]);
			db.exec(`PRAGMA user_version = ${v + 1}`);
			db.exec('COMMIT');
		} catch (e) {
			db.exec('ROLLBACK');
			throw e;
		}
	}
	return db;
}

const g = globalThis as unknown as { __ladlewellDb?: DatabaseSync };
export const db: DatabaseSync = (g.__ladlewellDb ??= open());

type Params = SQLInputValue[];
const norm = (p: unknown[]): Params => p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v)) as Params;

export const all = <T = Record<string, unknown>>(sql: string, ...p: unknown[]) =>
	db.prepare(sql).all(...norm(p)) as T[];
export const get = <T = Record<string, unknown>>(sql: string, ...p: unknown[]) =>
	db.prepare(sql).get(...norm(p)) as T | undefined;
export const run = (sql: string, ...p: unknown[]) => db.prepare(sql).run(...norm(p));

let depth = 0;
export function tx<T>(fn: () => T): T {
	if (depth > 0) return fn();
	depth++;
	db.exec('BEGIN');
	try {
		const r = fn();
		db.exec('COMMIT');
		return r;
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	} finally {
		depth--;
	}
}

export const uid = () => crypto.randomUUID();
