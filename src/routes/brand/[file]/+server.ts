import { redirect } from '@sveltejs/kit';
import { brandFile } from '$lib/server/brand';

export const GET = ({ params, url }) => {
	const f = brandFile(params.file);
	if (!f) throw redirect(302, params.file === 'logo' ? '/favicon.svg' : `/icons/${params.file.replace(/[^\w.-]/g, '')}`);
	return new Response(new Uint8Array(f.body), {
		headers: {
			'content-type': f.type,
			'cache-control': url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
			'x-content-type-options': 'nosniff',
			// An uploaded SVG is only ever an image here: no scripts, no outside fetches.
			'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox"
		}
	});
};
