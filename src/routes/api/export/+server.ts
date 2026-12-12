import { exportAll } from '$lib/server/export';
export const GET = ({ locals, url }) => {
	const ids = url.searchParams.get('ids')?.split(',').filter(Boolean);
	const bytes = exportAll(locals.user!.id, ids?.length ? ids : undefined, locals.user!.householdId);
	return new Response(bytes as unknown as BodyInit, {
		headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="ladlewell-${new Date().toISOString().slice(0, 10)}.zip"` }
	});
};
