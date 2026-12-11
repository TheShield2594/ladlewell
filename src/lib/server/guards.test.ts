import { describe, expect, it } from 'vitest';
import { refused, requireAdmin } from './guards';

const locals = (user: Partial<NonNullable<App.Locals['user']>> | null) => ({ user, locale: 'en' }) as unknown as App.Locals;
const can = { invite: false, manage: true, organize: false, manageHousehold: false };

describe('guards', () => {
	it('let admins through and turn others away with a 403', () => {
		expect(requireAdmin(locals({ isAdmin: true, can }))).toMatchObject({ isAdmin: true });
		expect(() => requireAdmin(locals({ isAdmin: false, can }))).toThrow(expect.objectContaining({ status: 403 }));
		expect(() => requireAdmin(locals(null), 'Only admins can see AI prompts.')).toThrow(expect.objectContaining({ body: { message: 'Only admins can see AI prompts.' } }));
	});

	it('put a form action’s refusal where the page shows it', () => {
		expect(refused(locals(null), 'memberError')).toMatchObject({ status: 403, data: { memberError: 'You don’t have permission to do that.' } });
	});
});
