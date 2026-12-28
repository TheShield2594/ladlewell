import { exportAll } from '$lib/server/export';

export const GET = async ({ locals, url }) => {
	const ids = url.searchParams.get('ids')?.split(',').filter(Boolean);
	const { stream, size } = await exportAll(locals.user!.id, ids?.length ? ids : undefined, locals.user!.householdId);
	return new Response(stream, {
		headers: {
			'content-type': 'application/zip', 'content-length': String(size),
			'content-disposition': `attachment; filename="ladlewell-${new Date().toISOString().slice(0, 10)}.zip"`
		}
	});
};
