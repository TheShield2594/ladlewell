import { error } from '@sveltejs/kit';
import { getRecipe } from '$lib/server/recipes';

/** One recipe as schema.org JSON-LD: readable by Ladlewell, Mealie, and most other recipe apps. */
export const GET = ({ params, url }) => {
	const r = getRecipe(params.slug);
	if (!r) throw error(404);
	const iso = (m: number | null | undefined) => (m ? `PT${Math.floor(m / 60) ? Math.floor(m / 60) + 'H' : ''}${m % 60 ? (m % 60) + 'M' : ''}` : undefined);
	let section: string | null = null;
	const doc = {
		'@context': 'https://schema.org',
		'@type': 'Recipe',
		name: r.name,
		description: r.description || undefined,
		image: r.image ? `${url.origin}/images/${r.image}` : undefined,
		url: r.sourceUrl || undefined,
		prepTime: iso(r.prepMinutes),
		cookTime: iso(r.cookMinutes),
		totalTime: iso(r.totalMinutes),
		recipeYield: r.yieldText || (r.servings ? String(r.servings) : undefined),
		recipeCategory: r.categories,
		keywords: r.tags.join(', ') || undefined,
		recipeIngredient: r.ingredients.map((i) => i.originalText || [i.quantity, i.unit, i.food].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '')),
		recipeInstructions: r.steps.reduce<any[]>((out, s) => {
			const step = { '@type': 'HowToStep', text: s.text };
			if (s.section && s.section !== section) out.push({ '@type': 'HowToSection', name: s.section, itemListElement: [step] });
			else if (s.section) out[out.length - 1].itemListElement.push(step);
			else out.push(step);
			section = s.section ?? null;
			return out;
		}, []),
		additionalProperty: Object.keys(r.extras).length ? Object.entries(r.extras).map(([name, value]) => ({ '@type': 'PropertyValue', name, value })) : undefined,
		nutrition: r.nutrition ? { '@type': 'NutritionInformation', ...Object.fromEntries(Object.entries(r.nutrition).map(([k, v]) => [k === 'calories' ? k : `${k}Content`, v])) } : undefined
	};
	return new Response(JSON.stringify(doc, null, 2), {
		headers: { 'content-type': 'application/ld+json; charset=utf-8', 'content-disposition': `attachment; filename="${r.slug}.json"` }
	});
};
