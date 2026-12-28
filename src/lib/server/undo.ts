import { all, get, run } from './db';

/**
 * Rows deleted with one tap (list items, pantry items, planned meals) are kept as they were for a day, so the page's
 * Undo can put them back. Kept in the database rather than with the page: a restart in between loses nothing, and
 * what comes back is what was there, not what a browser says was.
 */
type Table = 'shopping_items' | 'shopping_list_recipes' | 'pantry_items' | 'meal_plan';
type Row = Record<string, string | number | null>;

/** Keep a row that is about to be deleted. `also` is anything stored beside it that goes with it. */
export function keepRemoved(table: Table, householdId: string, id: string, also: unknown = null) {
	const row = get<Row>(`SELECT * FROM ${table} WHERE id = ?`, id);
	if (!row) return;
	run("DELETE FROM removed_rows WHERE removed_at < datetime('now', '-1 day')");
	run('INSERT OR REPLACE INTO removed_rows (kind, household_id, id, data) VALUES (?,?,?,?)', table, householdId, id, JSON.stringify({ row, also }));
}

/** A kept row, which is then no longer kept: for one that has to be merged with what's there now. */
export function takeKept<T extends object>(table: Table, householdId: string, id: string): T | null {
	const kept = get<{ data: string }>('SELECT data FROM removed_rows WHERE kind = ? AND household_id = ? AND id = ?', table, householdId, id);
	if (!kept) return null;
	run('DELETE FROM removed_rows WHERE kind = ? AND household_id = ? AND id = ?', table, householdId, id);
	return (JSON.parse(kept.data) as { row: T }).row;
}

/**
 * Put a kept row back, unless it's there already. `accept` can turn it down. Links to a recipe or person deleted
 * since are dropped. Returns what was kept beside it, or null when nothing was put back.
 */
export function putBack<T>(table: Table, householdId: string, id: string, accept: (row: Row) => boolean = () => true): { also: T } | null {
	const kept = get<{ data: string }>('SELECT data FROM removed_rows WHERE kind = ? AND household_id = ? AND id = ?', table, householdId, id);
	if (!kept || get(`SELECT 1 FROM ${table} WHERE id = ?`, id)) return null;
	const { row, also } = JSON.parse(kept.data) as { row: Row; also: T };
	if (!accept(row)) return null;
	if (row.recipe_id && !get('SELECT 1 FROM recipes WHERE id = ?', row.recipe_id)) row.recipe_id = null;
	if (row.created_by && !get('SELECT 1 FROM users WHERE id = ?', row.created_by)) row.created_by = null;
	// Only columns the table still has: an upgrade may have come in between.
	const columns = all<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`).map((c) => c.name).filter((c) => c in row);
	run(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, ...columns.map((c) => row[c]));
	run('DELETE FROM removed_rows WHERE kind = ? AND household_id = ? AND id = ?', table, householdId, id);
	return { also };
}
