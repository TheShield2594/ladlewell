import { all, get, run, tx, uid } from './db';
import { householdExists, householdPreferences, libraryVisible } from './households';
import { slugify } from '$lib/format';
import { MAX_FILTER } from '$lib/types';
import type { ListQuery } from './recipes';

export interface CookbookFilter {
	categories?: string[];
	tags?: string[];
	tools?: string[];
	requireAll?: boolean;
	favorites?: boolean;
	maxMinutes?: number | null;
	q?: string;
}

/** As many values as the filters elsewhere take: each adds to the query of every page that shows the cookbook. */
const few = (values: string[]) => [...new Set(values)].slice(0, MAX_FILTER);
const MAX_Q = 200;

/** A filter from a file or the database: only the fields a cookbook has, and only values of the right kind. */
export function cleanFilter(v: unknown): CookbookFilter {
	const f = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
	const out: CookbookFilter = {};
	for (const k of ['categories', 'tags', 'tools'] as const) if (Array.isArray(f[k])) out[k] = few(f[k].filter((x) => typeof x === 'string'));
	for (const k of ['requireAll', 'favorites'] as const) if (typeof f[k] === 'boolean') out[k] = f[k];
	if (f.maxMinutes === null || (typeof f.maxMinutes === 'number' && f.maxMinutes > 0)) out.maxMinutes = f.maxMinutes;
	if (typeof f.q === 'string') out.q = f.q.slice(0, MAX_Q);
	return out;
}

export interface Cookbook {
	id: string; slug: string; name: string; description: string; position: number; filter: CookbookFilter;
	/** The household that sees it; null when every household does */
	householdId: string | null;
	/** Shown on the explore pages (when the site has them on), with only its public recipes */
	public: boolean;
}

export type Viewer = { isAdmin: boolean; householdId: string };

type Row = { id: string; slug: string; name: string; description: string; position: number; filter: string; household_id: string | null; public: number };

const row = (r: Row): Cookbook => ({
	id: r.id, slug: r.slug, name: r.name, description: r.description, position: r.position, filter: cleanFilter(JSON.parse(r.filter || '{}')),
	householdId: r.household_id ?? null, public: !!r.public
});

/** The cookbooks a person sees: their household's and, unless it keeps a separate library, the shared ones. Without a viewer, all of them. */
export const cookbooks = (viewer?: Viewer) =>
	(viewer
		? all<Row>(
				`SELECT id, slug, name, description, position, filter, household_id, public FROM cookbooks WHERE ${householdPreferences(viewer.householdId).separateLibrary ? '' : 'household_id IS NULL OR '}household_id = ? ORDER BY position, name`,
				viewer.householdId
			)
		: all<Row>('SELECT id, slug, name, description, position, filter, household_id, public FROM cookbooks ORDER BY position, name')
	).map(row);

/** One cookbook, if the viewer may see it (admins may see any, except across a separate library). */
export function cookbook(slug: string, viewer?: Viewer) {
	const r = get<Row>('SELECT id, slug, name, description, position, filter, household_id, public FROM cookbooks WHERE slug = ?', slug);
	if (!r) return null;
	if (viewer && !libraryVisible(r.household_id, viewer.householdId)) return null;
	if (viewer && !viewer.isAdmin && r.household_id && r.household_id !== viewer.householdId) return null;
	return row(r);
}

/**
 * Whether someone may change or delete a cookbook they see. One shared with every household is for the household that
 * made it, and admins; where that isn't known (it's from before this was kept), only admins once there are several.
 */
export function mayChangeCookbook(id: string, viewer: Viewer): boolean {
	if (viewer.isAdmin || !severalHouseholds()) return true;
	const c = get<{ h: string | null }>('SELECT coalesce(household_id, made_by) AS h FROM cookbooks WHERE id = ?', id);
	return c?.h === viewer.householdId;
}

/** `madeBy` is the household of whoever makes a new one. */
export function saveCookbook(input: { id?: string; name: string; description: string; filter: CookbookFilter; householdId?: string | null; public?: boolean }, madeBy: string | null = null) {
	const name = input.name.trim() || 'Cookbook';
	const base = slugify(name);
	const used = new Set(all<{ slug: string }>('SELECT slug FROM cookbooks WHERE slug >= ? AND slug < ? AND id != ?', base, `${base}.`, input.id ?? '').map((c) => c.slug));
	let slug = base;
	for (let i = 2; used.has(slug); i++) slug = `${base}-${i}`;
	const household = input.householdId && householdExists(input.householdId) ? input.householdId : null;
	if (input.id) {
		run('UPDATE cookbooks SET name = ?, slug = ?, description = ?, filter = ?, household_id = ?, public = ? WHERE id = ?',
			name, slug, input.description, JSON.stringify(input.filter), household, !!input.public, input.id);
	} else {
		const pos = get<{ p: number }>('SELECT coalesce(max(position), 0) + 1 AS p FROM cookbooks')!.p;
		run('INSERT INTO cookbooks (id, slug, name, description, position, filter, household_id, public, made_by) VALUES (?,?,?,?,?,?,?,?,?)',
			uid(), slug, name, input.description, pos, JSON.stringify(input.filter), household, !!input.public, madeBy);
	}
	return slug;
}

export function deleteCookbook(id: string) {
	run('DELETE FROM cookbooks WHERE id = ?', id);
}

/** Put the viewer's cookbooks in the given order; ids they can't see are ignored. */
export function reorderCookbooks(viewer: Viewer, ids: string[]) {
	const mine = new Set(cookbooks(viewer).map((c) => c.id));
	tx(() => ids.filter((id) => mine.has(id)).forEach((id, i) => run('UPDATE cookbooks SET position = ? WHERE id = ?', i, id)));
}

/**
 * Who sees a cookbook, from what was chosen: "" is everyone (but a household with a separate library keeps its own); a household only by someone in it, or an admin.
 * False when the chosen household no longer exists, so the cookbook isn't quietly shared with everyone.
 */
export function householdFor(chosen: string, viewer: Viewer): string | null | false {
	const h = chosen || (householdPreferences(viewer.householdId).separateLibrary ? viewer.householdId : '');
	if (!h) return null;
	const id = viewer.isAdmin || h === viewer.householdId ? h : viewer.householdId;
	return householdExists(id) ? id : false;
}

/** The same, from the form. */
export const readHousehold = (f: FormData, viewer: Viewer) => householdFor(String(f.get('household') ?? ''), viewer);

/** The households someone may give a cookbook to: all for admins, otherwise their own. */
export const cookbookHouseholds = (viewer: Viewer) =>
	all<{ id: string; name: string }>(`SELECT id, name FROM households ${viewer.isAdmin ? '' : 'WHERE id = ?'} ORDER BY created_at`, ...(viewer.isAdmin ? [] : [viewer.householdId]));

/** Whether the site has more than one household (only then can a cookbook belong to one). */
export const severalHouseholds = () => (get<{ n: number }>('SELECT count(*) AS n FROM households')?.n ?? 0) > 1;

export const toQuery = (f: CookbookFilter): ListQuery => ({
	categories: f.categories, tags: f.tags, tools: f.tools, requireAll: f.requireAll, favorites: f.favorites, maxMinutes: f.maxMinutes, q: f.q
});

export function readFilter(f: FormData): CookbookFilter {
	const list = (k: string) => f.getAll(k).map(String).filter(Boolean);
	return {
		categories: few(list('categories')),
		tags: few(list('tags')),
		tools: few(list('tools')),
		requireAll: f.get('requireAll') === 'on',
		favorites: f.get('favorites') === 'on',
		maxMinutes: Number(f.get('maxMinutes')) || null,
		q: String(f.get('q') ?? '').trim().slice(0, MAX_Q)
	};
}
