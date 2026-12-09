import { all, get, run, uid } from './db';
import { slugify } from '$lib/format';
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

export interface Cookbook { id: string; slug: string; name: string; description: string; position: number; filter: CookbookFilter }

const row = (r: Record<string, any>): Cookbook => ({ ...r, filter: JSON.parse(r.filter || '{}') }) as Cookbook;

export const cookbooks = () => all<Record<string, any>>('SELECT * FROM cookbooks ORDER BY position, name').map(row);

export function cookbook(slug: string) {
	const r = get<Record<string, any>>('SELECT * FROM cookbooks WHERE slug = ?', slug);
	return r ? row(r) : null;
}

export function saveCookbook(input: { id?: string; name: string; description: string; filter: CookbookFilter }) {
	const name = input.name.trim() || 'Cookbook';
	let slug = slugify(name);
	for (let i = 2; get('SELECT 1 FROM cookbooks WHERE slug = ? AND id != ?', slug, input.id ?? ''); i++) slug = `${slugify(name)}-${i}`;
	if (input.id) {
		run('UPDATE cookbooks SET name = ?, slug = ?, description = ?, filter = ? WHERE id = ?', name, slug, input.description, JSON.stringify(input.filter), input.id);
	} else {
		const pos = get<{ p: number }>('SELECT coalesce(max(position), 0) + 1 AS p FROM cookbooks')!.p;
		run('INSERT INTO cookbooks (id, slug, name, description, position, filter) VALUES (?,?,?,?,?,?)', uid(), slug, name, input.description, pos, JSON.stringify(input.filter));
	}
	return slug;
}

export const toQuery = (f: CookbookFilter): ListQuery => ({
	categories: f.categories, tags: f.tags, tools: f.tools, requireAll: f.requireAll, favorites: f.favorites, maxMinutes: f.maxMinutes, q: f.q
});

export function readFilter(f: FormData): CookbookFilter {
	const list = (k: string) => f.getAll(k).map(String).filter(Boolean);
	return {
		categories: list('categories'),
		tags: list('tags'),
		tools: list('tools'),
		requireAll: f.get('requireAll') === 'on',
		favorites: f.get('favorites') === 'on',
		maxMinutes: Number(f.get('maxMinutes')) || null,
		q: String(f.get('q') ?? '').trim()
	};
}
