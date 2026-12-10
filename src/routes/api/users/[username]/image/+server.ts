import { error, json } from '@sveltejs/kit';
import { visiblePerson } from '$lib/server/people';
import { avatarBytes, MAX_AVATAR, removeAvatar, setAvatar, TooLarge } from '$lib/server/avatars';
import { translate } from '$lib/i18n/core';

/** Whose picture: your own, or anyone's for an admin. */
function target(locals: App.Locals, who: string) {
	const person = visiblePerson(locals.user!, who);
	if (!person) throw error(404, 'No such person in your household');
	if (person.id !== locals.user!.id && !locals.user!.isAdmin) throw error(403, translate(locals.locale, 'Only admins can change someone else’s picture.'));
	return person;
}

/** Upload a profile picture: multipart with an "image" field, or the image as the body. Square, up to 2 MB. */
export const POST = async ({ params, locals, request }) => {
	const person = target(locals, params.username);
	const tooLarge = () => error(413, translate(locals.locale, 'That picture is too large (2 MB at most).'));
	const bytes = await avatarBytes(request).catch((e) => {
		throw e instanceof TooLarge ? tooLarge() : e;
	});
	if (!bytes) throw error(400, translate(locals.locale, 'Send an image.'));
	if (bytes.length > MAX_AVATAR) throw tooLarge();
	const image = setAvatar(person.id, bytes);
	if (!image) {
		if (!visiblePerson(locals.user!, person.id)) throw error(404, 'No such person in your household');
		throw error(400, translate(locals.locale, 'That isn’t an image.'));
	}
	return json({ image: `/images/${image}` });
};

export const DELETE = ({ params, locals }) => {
	removeAvatar(target(locals, params.username).id);
	return new Response(null, { status: 204 });
};
