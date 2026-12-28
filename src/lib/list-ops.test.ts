import { expect, it } from 'vitest';
import { withOps } from './list-ops';
import type { ListItem } from './server/shopping';

const row = (id: string, more: Partial<ListItem> = {}): ListItem => ({ id, list_id: 'l', position: 0, checked: 0, quantity: null, unit: null, food: id, note: null, aisle: null, recipe_id: null, from_recipe: 0, recipe_name: null, recipe_slug: null, ...more });

it('shows a list with the changes made to it since', () => {
	const loaded = [row('milk'), row('eggs', { meta: { foodPlural: 'eggs' } }), row('rice')];
	const shown = withOps('l', loaded, [
		{ op: 'check', id: 'milk', checked: true },
		{ op: 'add', id: 'new', text: '2 kg flour, plain' },
		{ op: 'add', id: 'new', text: '2 kg flour, plain' },
		{ op: 'edit', id: 'eggs', text: '6 duck eggs' },
		{ op: 'aisle', id: 'eggs', aisle: 'Dairy' },
		{ op: 'delete', id: 'rice' },
		{ op: 'order', ids: ['new', 'eggs'] },
		{ op: 'check', id: 'gone', checked: true }
	]);
	expect(shown).toMatchObject([
		{ id: 'milk', checked: 1 },
		{ id: 'eggs', quantity: 6, food: 'duck eggs', aisle: 'Dairy', position: 1 },
		{ id: 'new', quantity: 2, unit: 'kg', food: 'flour', note: 'plain', position: 0 }
	]);
	expect(shown[1].meta).toBeUndefined();
	expect(loaded[0].checked).toBe(0);
});

it('shows a deleted row again when that is undone, once', () => {
	const rice = row('rice', { quantity: 2, unit: 'kg', recipe_name: 'Pilaf' });
	const undone = withOps('l', [rice], [{ op: 'delete', id: 'rice' }, { op: 'restore', id: 'rice', item: rice }, { op: 'restore', id: 'rice', item: rice }]);
	expect(undone).toEqual([rice]);
});
