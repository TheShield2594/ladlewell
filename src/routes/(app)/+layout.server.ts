import { cookbooks } from '$lib/server/cookbooks';

export const load = ({ locals }) => ({ cookbooks: cookbooks(locals.user!).map((c) => ({ slug: c.slug, name: c.name })) });
