/** Recipe actions (Settings → Site): links in every recipe's ⋯ menu, or a POST of the recipe as JSON, like Mealie's. */
import { createHash } from 'node:crypto';
import { getSetting } from './settings';
import { postJson, type OutboundResult } from './outbound';
import type { Recipe } from '$lib/types';

export type RecipeActionType = 'link' | 'post';
export interface RecipeAction { label: string; url: string; type: RecipeActionType }

export const recipeActions = (): RecipeAction[] =>
	getSetting<Partial<RecipeAction>[]>('recipe_actions', []).map((a) => ({ label: String(a.label ?? ''), url: String(a.url ?? ''), type: a.type === 'post' ? 'post' : 'link' }));

/** Names one action's definition, so a menu opened before the actions changed can't run whatever took its place. */
export const actionKey = (a: RecipeAction) => createHash('sha256').update(JSON.stringify([a.label, a.url, a.type])).digest('hex').slice(0, 16);

/** {name}, {slug}, {id} and {url} (the source page) in an action's address. */
export const fillUrl = (url: string, r: Pick<Recipe, 'name' | 'slug' | 'id' | 'sourceUrl'>) =>
	url.replace(/\{(name|slug|url|id)\}/g, (_, k) => encodeURIComponent(k === 'name' ? r.name : k === 'slug' ? r.slug : k === 'id' ? r.id : (r.sourceUrl ?? '')));

/** The body a POST action sends: the same shape as Mealie's, so receivers written for it keep working. */
export function actionPayload(action: RecipeAction, recipe: Recipe, scale: number, origin: string) {
	return {
		action: { title: action.label, url: action.url, actionType: action.type },
		content: { ...recipe, url: `${origin}/r/${recipe.slug}`, image: recipe.image ? (/^https?:/.test(recipe.image) ? recipe.image : `${origin}/images/${recipe.image}`) : null },
		recipeScale: scale
	};
}

export function runPostAction(action: RecipeAction, recipe: Recipe, scale: number, origin: string): Promise<OutboundResult> {
	return postJson(fillUrl(action.url, recipe), actionPayload(action, recipe, scale, origin), { userAgent: 'Ladlewell recipe actions', timeoutMs: 15000 });
}
