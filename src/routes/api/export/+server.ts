import { exportAll } from '$lib/server/export';
export const GET = ({ locals }) => {
	const bytes = exportAll(locals.user!.id);
	return new Response(bytes as unknown as BodyInit, {
		headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="ladlewell-${new Date().toISOString().slice(0, 10)}.zip"` }
	});
};
