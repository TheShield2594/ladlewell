import { all, get, run, uid } from './db';
import { removeImage } from './images';
import { recipeWhere } from './recipe-filter';
import { emitRecipe, recipeOwner } from './webhooks';

export type JournalKind = 'made' | 'comment' | 'note';

type Who = { id: string; isAdmin: boolean };

export interface TimelineEntry {
	id: string;
	kind: JournalKind;
	subject: string;
	body: string;
	at: string;
	image: string | null;
	who: string | null;
	avatar: string | null;
	/** Who brought it here in an import, when it's by someone without an account: the name it gives is only that file's word. */
	importedBy: string | null;
	userId: string | null;
	recipe: { slug: string; name: string; image: string | null };
	canChange: boolean;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
/** A real calendar day as YYYY-MM-DD (not 2026-02-30). */
const validDay = (d: string) => DAY.test(d) && !isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
/** Up to tomorrow in UTC, so "today" anywhere on Earth is allowed. */
const notFuture = (d: string) => d <= utcDay(new Date(Date.now() + 86400_000));

const stored = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

/**
 * The stored time for an entry made on a chosen day: now when the day is today or later (or none was chosen),
 * otherwise midday of that day. With `tz`, the browser's getTimezoneOffset in minutes, "today" and midday are the
 * reader's own, so the entry shows the chosen day in UTC+13 too; without it they're UTC's. Null means "now".
 */
export function journalTime(day: string | null | undefined, tz?: number | null): string | null {
	const d = String(day ?? '').trim();
	const offset = (tz ?? 0) * 60_000;
	if (!validDay(d) || d >= utcDay(new Date(Date.now() - offset))) return null;
	return stored(Date.parse(d + 'T12:00:00Z') + offset);
}

/** The author, an admin, or anyone when the entry has no author, can edit or delete it. */
export const canChangeEntry = (e: { user_id: string | null }, user: Who) => user.isAdmin || !e.user_id || e.user_id === user.id;

/** The same, for a change: an entry without an author, only on a recipe the person's household may see. */
function mayChange(e: { user_id: string | null; recipe_id: string }, user: Who): boolean {
	if (!canChangeEntry(e, user)) return false;
	if (user.isAdmin || e.user_id) return true;
	const household = get<{ h: string | null }>('SELECT household_id AS h FROM users WHERE id = ?', user.id)?.h;
	const v = recipeWhere({ ids: [e.recipe_id], visibleTo: household });
	return !!household && !!get(`SELECT 1 FROM recipes r WHERE ${v.sql}`, ...v.params);
}

export function addEntry(recipeId: string, userId: string, kind: JournalKind, subject: string, body: string, opts: { image?: string | null; day?: string | null; tz?: number | null } = {}) {
	const id = uid();
	run(
		"INSERT INTO journal (id, recipe_id, user_id, kind, subject, body, image, at) VALUES (?,?,?,?,?,?,?, coalesce(?, datetime('now')))",
		id, recipeId, userId, kind, subject, body.slice(0, 4000), opts.image ?? null, journalTime(opts.day, opts.tz)
	);
	return id;
}

/** Log "I made this" for a recipe and tell webhooks. Cook mode and the recipe page both come here. */
export function markMade(recipe: { id: string; slug: string }, user: { id: string; name: string }, opts: { body?: string; image?: string | null; day?: string | null; tz?: number | null } = {}) {
	const id = addEntry(recipe.id, user.id, 'made', 'Made this', opts.body ?? '', opts);
	emitRecipe('recipe.made', recipeOwner(recipe.id), { recipe: recipe.slug, by: user.name });
	return id;
}

/**
 * Change an entry's text and, optionally, its day (keeping its time of day). False when not allowed or not found.
 * `dayWas` is the day the form showed at first: times are stored in UTC, where that can be the day before or after,
 * so the entry moves by as many days as the reader moved it, and stays put when they didn't.
 */
export function updateEntry(id: string, user: Who, patch: { body?: string; day?: string | null; dayWas?: string | null }): boolean {
	const e = get<{ user_id: string | null; recipe_id: string; at: string }>('SELECT user_id, recipe_id, at FROM journal WHERE id = ?', id);
	if (!e || !mayChange(e, user)) return false;
	// Once someone has changed it, an entry is theirs: importing again won't replace it.
	run('UPDATE journal SET imported = 0 WHERE id = ?', id);
	if (patch.body !== undefined) run('UPDATE journal SET body = ? WHERE id = ?', patch.body.trim().slice(0, 4000), id);
	const day = String(patch.day ?? '').trim();
	const was = String(patch.dayWas ?? '').trim();
	if (validDay(day) && validDay(was)) {
		if (day !== was) {
			const at = Date.parse(e.at.replace(' ', 'T') + 'Z') + Date.parse(day) - Date.parse(was);
			run('UPDATE journal SET at = ? WHERE id = ?', stored(Math.min(at, Date.now())), id);
		}
	} else if (validDay(day) && notFuture(day)) {
		run('UPDATE journal SET at = ? WHERE id = ?', `${day} ${e.at.slice(11, 19) || '12:00:00'}`, id);
	}
	return true;
}

export function deleteEntry(id: string, user: Who): boolean {
	const e = get<{ user_id: string | null; recipe_id: string; image: string | null }>('SELECT user_id, recipe_id, image FROM journal WHERE id = ?', id);
	if (!e || !mayChange(e, user)) return false;
	run('DELETE FROM journal WHERE id = ?', id);
	removeImage(e.image);
	return true;
}

/** A recipe's journal entry, as its page shows it. */
export interface RecipeJournalEntry {
	id: string;
	kind: JournalKind;
	subject: string;
	body: string;
	at: string;
	image: string | null;
	who: string | null;
	avatar: string | null;
	/** As in the timeline */
	importedBy: string | null;
	canChange: boolean;
}

/** An entry as the API answers it. */
export const journalJson = ({ id, kind, subject, body, at, who, importedBy, canChange }: RecipeJournalEntry) => ({ id, kind, subject, body, at: at.replace(' ', 'T') + 'Z', who, importedBy, canChange });

/** A recipe's latest 50 entries, newest first; with `madeOnly` (comments turned off), only "I made this". */
export function recipeJournal(recipeId: string, user: Who, opts: { madeOnly?: boolean } = {}): RecipeJournalEntry[] {
	return all<Omit<RecipeJournalEntry, 'canChange'> & { user_id: string | null }>(
		`SELECT j.id, j.kind, j.subject, j.body, j.at, j.image, j.user_id, u.name AS who, u.avatar, CASE WHEN j.user_id IS NULL THEN b.name END AS importedBy FROM journal j LEFT JOIN users u ON u.id = j.user_id
		 LEFT JOIN users b ON b.id = j.imported_by
		 WHERE j.recipe_id = ? ${opts.madeOnly ? "AND j.kind = 'made'" : ''} ORDER BY j.at DESC LIMIT 50`, recipeId
	).map(({ user_id, ...j }) => ({ ...j, canChange: canChangeEntry({ user_id }, user) }));
}

export interface TimelineQuery {
	kind?: string;
	person?: string;
	q?: string;
	from?: string;
	to?: string;
	limit?: number;
	offset?: number;
}

/** A timeline row: a journal entry with who wrote it and the recipe it's on (journal rows cascade with their recipe, so the recipe is always there). */
type TimelineRow = { id: string; kind: JournalKind; subject: string; body: string; at: string; image: string | null; user_id: string | null; who: string | null; avatar: string | null; importedBy: string | null; slug: string; name: string; recipe_image: string | null };

/**
 * Everything the household logged, newest first: entries by its members, and entries with no author
 * on recipes that belong to it.
 */
export function householdTimeline(householdId: string, user: Who, query: TimelineQuery = {}) {
	const where = ['(u.household_id = ? OR (j.user_id IS NULL AND r.household_id = ?))'];
	const params: unknown[] = [householdId, householdId];
	if (query.kind === 'made') where.push("j.kind = 'made'");
	else if (query.kind === 'comment' || query.kind === 'note') where.push("j.kind IN ('comment', 'note')");
	if (query.person) {
		where.push('j.user_id = ?');
		params.push(query.person);
	}
	if (query.q?.trim()) {
		const like = `%${query.q.trim().replace(/[%_]/g, '')}%`;
		where.push('(r.name LIKE ? OR j.body LIKE ?)');
		params.push(like, like);
	}
	if (query.from && DAY.test(query.from)) {
		where.push('j.at >= ?');
		params.push(`${query.from} 00:00:00`);
	}
	if (query.to && DAY.test(query.to)) {
		where.push('j.at <= ?');
		params.push(`${query.to} 23:59:59`);
	}
	const v = recipeWhere({ visibleTo: householdId });
	where.push(v.sql);
	params.push(...v.params);
	const from = `FROM journal j JOIN recipes r ON r.id = j.recipe_id LEFT JOIN users u ON u.id = j.user_id LEFT JOIN users b ON b.id = j.imported_by WHERE ${where.join(' AND ')}`;
	const total = get<{ n: number }>(`SELECT count(*) AS n ${from}`, ...params)?.n ?? 0;
	const rows = all<TimelineRow>(
		`SELECT j.id, j.kind, j.subject, j.body, j.at, j.image, j.user_id, u.name AS who, u.avatar, CASE WHEN j.user_id IS NULL THEN b.name END AS importedBy, r.slug, r.name, r.image AS recipe_image
		 ${from} ORDER BY j.at DESC, j.rowid DESC LIMIT ? OFFSET ?`,
		...params, Math.min(query.limit ?? 50, 200), query.offset ?? 0
	);
	const items: TimelineEntry[] = rows.map((r) => ({
		id: r.id, kind: r.kind, subject: r.subject, body: r.body, at: r.at, image: r.image, who: r.who, avatar: r.avatar ?? null, importedBy: r.importedBy, userId: r.user_id,
		recipe: { slug: r.slug, name: r.name, image: r.recipe_image },
		canChange: canChangeEntry(r, user)
	}));
	return { items, total };
}
