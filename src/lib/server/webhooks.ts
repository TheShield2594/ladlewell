import { VISIBLE_TO } from './recipe-filter';
import { all, get, run, uid } from './db';
import { jsonListStrict } from './json';
import { isoDate } from '$lib/format';
import { postJson } from './outbound';
import { libraryVisible } from './households';

/** Marks a label for the translation catalog; translated where it's shown. */
const t = (s: string) => s;

export const EVENTS = {
	'recipe.created': t('A recipe is added'),
	'recipe.updated': t('A recipe is edited'),
	'recipe.deleted': t('A recipe is deleted'),
	'recipe.made': t('Someone logs “I made this”'),
	'mealplan.created': t('A meal is planned'),
	'shopping.updated': t('A shopping list changes'),
	'import.finished': t('An import finishes')
} as const;
export type EventName = keyof typeof EVENTS;

interface Hook { id: string; name: string; url: string; events: string; daily_at: string | null; last_daily: string | null; household_id: string }

async function post(hook: Hook, body: unknown) {
	try {
		const res = await postJson(hook.url, body, { userAgent: 'Ladlewell webhooks' });
		run('UPDATE webhooks SET last_status = ? WHERE id = ?', `${res.status} · ${new Date().toISOString()}`, hook.id);
		return res.ok;
	} catch (e) {
		run('UPDATE webhooks SET last_status = ? WHERE id = ?', `failed: ${(e as Error).message} · ${new Date().toISOString()}`, hook.id);
		return false;
	}
}

/** Fire-and-forget: tell every enabled webhook that listens for this event (only the household's own, for household events). */
export function emit(event: EventName, data: Record<string, unknown>, householdId?: string) {
	send(event, data, (hook) => !householdId || hook === householdId);
}

/** The household a recipe belongs to, for emitRecipe. */
export const recipeOwner = (recipeId: string) => get<{ h: string | null }>('SELECT household_id AS h FROM recipes WHERE id = ?', recipeId)?.h ?? null;

/** Tell webhooks about a recipe of household `owner`: only those of households that may see it. */
export function emitRecipe(event: EventName, owner: string | null, data: Record<string, unknown>) {
	send(event, data, (hook) => libraryVisible(owner, hook));
}

function send(event: EventName, data: Record<string, unknown>, hears: (householdId: string) => boolean) {
	let hooks: Hook[] = [];
	try {
		hooks = all<Hook>('SELECT * FROM webhooks WHERE enabled = 1');
	} catch {
		return;
	}
	const at = new Date().toISOString();
	for (const h of hooks) {
		if (jsonListStrict(h.events).includes(event) && hears(h.household_id)) void post(h, { event, at, data });
	}
}

/* ---------- settings ---------- */

export type Webhook = Omit<Hook, 'last_daily'> & { enabled: number; last_status: string | null };

export const webhookList = () =>
	all<Webhook>('SELECT id, name, url, events, daily_at, enabled, last_status, household_id FROM webhooks ORDER BY name');

export interface WebhookInput {
	name: string;
	url: string;
	events: string[];
	/** "HH:MM" to post the day's meals then, or null */
	daily: string | null;
	householdId: string;
	enabled?: boolean;
}

/** Add a webhook, or change one when given its id. Unknown events are dropped. */
export function saveWebhook(h: WebhookInput, id?: string): string {
	const events = JSON.stringify(h.events.filter((e) => e in EVENTS));
	const daily = h.daily && /^\d{2}:\d{2}$/.test(h.daily) ? h.daily : null;
	if (id) {
		run('UPDATE webhooks SET name=?, url=?, events=?, daily_at=?, enabled=?, household_id=? WHERE id=?', h.name, h.url, events, daily, h.enabled ?? true, h.householdId, id);
		return id;
	}
	id = uid();
	run('INSERT INTO webhooks (id, name, url, events, daily_at, household_id) VALUES (?,?,?,?,?,?)', id, h.name, h.url, events, daily, h.householdId);
	return id;
}

export function removeWebhook(id: string) {
	run('DELETE FROM webhooks WHERE id = ?', id);
}

/* ---------- posting ---------- */

export function todaysMeals(householdId: string, date = isoDate(new Date())) {
	return all(
		`SELECT m.date, m.meal, coalesce(r.name, m.title) AS name, r.slug, m.note, m.scale FROM meal_plan m LEFT JOIN recipes r ON r.id = m.recipe_id AND ${VISIBLE_TO('m.household_id')}
		 WHERE m.household_id = ? AND m.date = ? AND (m.recipe_id IS NULL OR (r.id IS NOT NULL AND r.deleted_at IS NULL)) ORDER BY CASE m.meal WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 WHEN 'dinner' THEN 2 ELSE 3 END`,
		householdId, date
	);
}

/** Like Mealie's meal-plan webhooks: once a day at the hook's time, post today's meals. */
export async function runDailyHooks(now = new Date()) {
	const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
	const today = isoDate(now);
	for (const h of all<Hook>("SELECT * FROM webhooks WHERE enabled = 1 AND daily_at IS NOT NULL AND daily_at != ''")) {
		if (h.daily_at! > hhmm || h.last_daily === today) continue;
		run('UPDATE webhooks SET last_daily = ? WHERE id = ?', today, h.id);
		await post(h, { event: 'mealplan.today', at: now.toISOString(), data: { date: today, meals: todaysMeals(h.household_id, today) } });
	}
}

export async function testHook(id: string) {
	const h = all<Hook>('SELECT * FROM webhooks WHERE id = ?', id)[0];
	if (!h) return false;
	return post(h, { event: 'test', at: new Date().toISOString(), data: { date: isoDate(new Date()), meals: todaysMeals(h.household_id) } });
}
