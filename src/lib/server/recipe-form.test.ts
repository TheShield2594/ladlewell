import { beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DATA = dir;
process.env.LADLEWELL_DB = join(dir, 'test.db');
const { get, run } = await import('./db');
const { saveRecipe } = await import('./recipes');
const { handleRecipeForm } = await import('./recipe-form');

const draft = (name: string) => ({ name, description: '', ingredients: [], steps: [], tags: [], categories: [] });
let id = '';
const stamp = () => get<{ updated_at: string }>('SELECT updated_at FROM recipes WHERE id = ?', id)!.updated_at;
const name = () => get<{ name: string }>('SELECT name FROM recipes WHERE id = ?', id)!.name;
/** Resolves to what the form gets back, or the redirect of a save that went through. */
async function save(as: string, updatedAt?: string) {
	const body = new FormData();
	body.set('recipe', JSON.stringify(draft(as)));
	if (updatedAt) body.set('updatedAt', updatedAt);
	return handleRecipeForm(new Request('http://localhost/', { method: 'POST', body }), { id, userId: 'cook' }).catch((e) => e);
}

beforeEach(() => {
	run('DELETE FROM recipes');
	run("INSERT OR IGNORE INTO users (id, email, username, name, password_hash) VALUES ('cook', 'c@example.org', 'cook', 'Cook', '')");
	id = saveRecipe(draft('Soup'), { userId: 'cook' }).id;
	run("UPDATE recipes SET updated_at = '2026-01-01 10:00:00' WHERE id = ?", id);
});

describe('two people editing one recipe', () => {
	it('saves over the version it started from', async () => {
		expect(await save('Better soup', stamp())).toMatchObject({ status: 303 });
		expect(name()).toBe('Better soup');
	});

	it('the second save is told of the first, and goes through when repeated', async () => {
		const opened = stamp();
		await save('Theirs', opened);
		const answer = await save('Mine', opened);
		expect(answer).toMatchObject({ status: 409, data: { conflict: stamp() } });
		expect(name()).toBe('Theirs');
		expect(await save('Mine', answer.data.conflict)).toMatchObject({ status: 303 });
		expect(name()).toBe('Mine');
	});

	it('a third save in the meantime is told apart too', async () => {
		const opened = stamp();
		await save('Theirs', opened);
		const { data } = await save('Mine', opened);
		run("UPDATE recipes SET name = 'Newer', updated_at = '2030-01-01 10:00:00' WHERE id = ?", id);
		expect(await save('Mine', data.conflict)).toMatchObject({ status: 409 });
		expect(name()).toBe('Newer');
	});
});
