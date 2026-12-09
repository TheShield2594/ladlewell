import { fail } from '@sveltejs/kit';
import { all, get, run } from '$lib/server/db';
import { createUser, hashPassword, verifyPassword } from '$lib/server/auth';

export const load = ({ locals }) => ({
	members: locals.user!.isAdmin ? all<{ id: string; name: string; email: string; is_admin: number }>('SELECT id, name, email, is_admin FROM users ORDER BY created_at') : [],
	stats: get<Record<string, number>>(
		`SELECT (SELECT count(*) FROM recipes) AS recipes, (SELECT count(*) FROM recipes WHERE image IS NOT NULL) AS photos,
		 (SELECT count(*) FROM journal WHERE kind = 'made') AS cooked, (SELECT count(*) FROM meal_plan) AS planned`
	)
});

export const actions = {
	profile: async ({ request, locals }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim();
		const email = String(f.get('email') ?? '').trim();
		if (!name || !email.includes('@')) return fail(400, { profileError: 'Name and a valid email, please.' });
		if (get('SELECT 1 FROM users WHERE email = ? AND id != ?', email, locals.user!.id)) return fail(400, { profileError: 'Someone already uses that email.' });
		run('UPDATE users SET name = ?, email = ? WHERE id = ?', name, email, locals.user!.id);
		return { profileSaved: true };
	},
	password: async ({ request, locals }) => {
		const f = await request.formData();
		const u = get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', locals.user!.id)!;
		if (!verifyPassword(String(f.get('current') ?? ''), u.password_hash)) return fail(400, { pwError: 'Current password is wrong.' });
		const next = String(f.get('next') ?? '');
		if (next.length < 8) return fail(400, { pwError: 'Use at least 8 characters.' });
		run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(next), locals.user!.id);
		run('DELETE FROM sessions WHERE user_id = ? AND id != ?', locals.user!.id, '');
		return { pwSaved: true };
	},
	invite: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return fail(403);
		const f = await request.formData();
		const email = String(f.get('email') ?? '').trim();
		const name = String(f.get('name') ?? '').trim() || email.split('@')[0];
		if (!email.includes('@')) return fail(400, { memberError: 'Add an email.' });
		if (get('SELECT 1 FROM users WHERE email = ?', email)) return fail(400, { memberError: 'That person already has an account.' });
		const temp = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
		createUser(email, name, temp, f.get('admin') === 'on');
		return { invited: { email, temp } };
	},
	removeMember: async ({ request, locals }) => {
		if (!locals.user!.isAdmin) return fail(403);
		const id = String((await request.formData()).get('id'));
		if (id === locals.user!.id) return fail(400);
		run('DELETE FROM users WHERE id = ?', id);
	}
};
