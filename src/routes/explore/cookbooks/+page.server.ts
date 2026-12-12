import { exploreCookbooks } from '$lib/server/explore';

export const load = () => ({ books: exploreCookbooks()! });
