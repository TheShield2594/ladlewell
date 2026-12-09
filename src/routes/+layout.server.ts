export const load = ({ locals, cookies }) => ({ user: locals.user, theme: cookies.get('theme') ?? 'auto' });
