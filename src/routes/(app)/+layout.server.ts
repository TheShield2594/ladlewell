import { cookbooks } from '$lib/server/cookbooks';

export const load = () => ({ cookbooks: cookbooks().map((c) => ({ slug: c.slug, name: c.name })) });
