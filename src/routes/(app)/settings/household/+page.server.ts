import { fail } from '@sveltejs/kit';
import { all, get, run } from '$lib/server/db';
import { createInvite, createReset, createUser } from '$lib/server/auth';

export const load = () => ({
	members: all<{ id: string; name: string; email: string; is_admin: number; created_at: string }>('SELECT id, name, email, is_admin, created_at FROM users ORDER BY created_at'),
	invites: all<{ token: string; is_admin: number; uses_left: number; expires_at: number }>('SELECT token, is_admin, uses_left, expires_at FROM invites WHERE expires_at > ? AND uses_left > 0 ORDER BY expires_at DESC', Date.now())
});

const admins = () => get<{ n: number }>('SELECT count(*) AS n FROM users WHERE is_admin = 1')!.n;

export const actions = {
	add: async ({ request }) => {
		const f = await request.formData();
		const email = String(f.get('email') ?? '').trim();
		const name = String(f.get('name') ?? '').trim() || email.split('@')[0];
		if (!email.includes('@')) return fail(400, { memberError: 'Add an email.' });
		if (get('SELECT 1 FROM users WHERE email = ?', email)) return fail(400, { memberError: 'That person already has an account.' });
		const temp = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
		createUser(email, name, temp, f.get('admin') === 'on');
		return { added: { email, temp } };
	},
	invite: async ({ request, locals }) => {
		const f = await request.formData();
		const uses = Math.min(50, Math.max(1, Number(f.get('uses')) || 1));
		return { inviteToken: createInvite(locals.user!.id, f.get('admin') === 'on', uses, 7) };
	},
	revokeInvite: async ({ request }) => {
		run('DELETE FROM invites WHERE token = ?', String((await request.formData()).get('token')));
	},
	reset: async ({ request }) => {
		const id = String((await request.formData()).get('id'));
		const u = get<{ name: string }>('SELECT name FROM users WHERE id = ?', id);
		if (!u) return fail(404);
		return { resetFor: u.name, resetToken: createReset(id) };
	},
	role: async ({ request, locals }) => {
		const f = await request.formData();
		const id = String(f.get('id'));
		const admin = f.get('admin') === '1';
		if (!admin && id === locals.user!.id && admins() <= 1) return fail(400, { memberError: 'Someone has to stay an admin.' });
		run('UPDATE users SET is_admin = ? WHERE id = ?', admin, id);
	},
	remove: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id'));
		if (id === locals.user!.id) return fail(400, { memberError: 'You can’t remove yourself.' });
		run('DELETE FROM users WHERE id = ?', id);
	}
};
