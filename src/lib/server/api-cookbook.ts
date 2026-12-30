import { error } from '@sveltejs/kit';
import { cleanFilter, cookbook, householdFor, mayChangeCookbook, saveCookbook, type Cookbook, type Viewer } from './cookbooks';
import { flagField, nameField, textField, type Body } from './api-body';

/** Save a cookbook as the API sent it, over the one it `was` if there is one: fields left out keep their values. */
export function saveCookbookBody(b: Body, viewer: Viewer, was?: Cookbook): Cookbook {
	if (was && !mayChangeCookbook(was.id, viewer)) throw error(403, 'This cookbook belongs to another household');
	const name = nameField(b, 'name') ?? was?.name;
	if (!name) throw error(400, 'name is required');
	if (b.filter !== undefined && (!b.filter || typeof b.filter !== 'object' || Array.isArray(b.filter))) throw error(400, 'filter is an object');
	const household = b.householdId === undefined && was ? was.householdId : householdFor(textField(b, 'householdId') ?? '', viewer);
	if (household === false) throw error(400, 'That household does not exist');
	const slug = saveCookbook({
		id: was?.id, name, description: textField(b, 'description') ?? was?.description ?? '',
		filter: b.filter === undefined ? (was?.filter ?? {}) : cleanFilter(b.filter), householdId: household, public: flagField(b, 'public') ?? was?.public
	}, viewer.householdId);
	return cookbook(slug, viewer)!;
}
