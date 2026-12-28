/** A plain reference page for the REST API. Public, like Mealie's /docs; it holds no data. */
const ENDPOINTS: [string, string, string][] = [
	['GET', '/api/recipes', 'Search and list. ?q= &favorites=1 (yours) or &favorites=<user name> (a household member’s, with their ratings) &tag= &category= &tool= (slugs) &food= (food names), each repeatable; a recipe matches any of a kind\'s values, or all of them with &tagMode=all, &categoryMode=all, &toolMode=all, &foodMode=all. &diet=vegan|vegetarian|pescatarian (vegetarian includes vegan) &without=<allergen> (repeatable: gluten, crustaceans, eggs, fish, peanuts, soy, milk, nuts, celery, mustard, sesame, sulphites, lupin, molluscs). diet= and without= each leave out recipes with foods they can\'t judge (see unknownFoods in one recipe). &minProtein=20 &maxCalories=600 (min or max of Calories, Protein, Fat, SaturatedFat, Carbohydrate, Sugar, Fiber, Sodium, per serving: kcal, mg of sodium, grams of the rest; recipes whose nutrition isn’t known are left out). When nothing matches q as typed, close spellings and the words in any order are tried, and the answer has close: true. &sort=recent|updated|made|name|rating|quick|random (&seed= keeps a random order across pages) &limit= (60 unless you say, 200 at most) &offset=. Answers {items: [{id, slug, name, description, image, totalMinutes, rating, favorite, tags}], total}'],
	['POST', '/api/recipes', 'Create. Send a recipe (name, ingredients[] as text lines or objects, steps[] …; "[[Pesto]]" in a line links that recipe) or {"url": "https://…"} to import from a website'],
	['GET', '/api/recipes/{slug}', 'One recipe with ingredients, steps, notes, nutrition, tags, extras ({"key": "value"}), your rating, and allergens[] and diet worked out from ingredient names and food records. unknownFoods {allergens: [], diet: []} names the foods that could not be judged for each; null when there are no ingredients to judge'],
	['PUT', '/api/recipes/{slug}', 'Update (PATCH does the same). Fields you leave out keep their values; a list you send replaces the whole list, and ingredients[] and steps[] may be text lines, as when creating. A step gets the timer its text mentions unless it says "timerSeconds" (null: none). An ingredient that is another recipe has refSlug, and refShare where someone set how many batches of it are used (otherwise that comes from its yield)'],
	['PUT', '/api/recipes/{slug}/rating', 'Your rating and favorite (PATCH does the same): {"rating": 4.5, "favorite": true}. Send either or both; "rating": null takes yours away'],
	['GET', '/api/recipes/{slug}/journal', 'A recipe’s latest 50 journal entries: [{id, kind, subject, body, at, who, canChange}]'],
	['POST', '/api/recipes/{slug}/journal', 'Log that you made it: {"kind": "made", "body": "Less salt", "day": "YYYY-MM-DD"} (today unless you say), or leave a comment with "kind": "comment"'],
	['PUT', '/api/journal/{id}', 'Change a journal entry of yours (admins: anyone’s): {"body", "day"}'],
	['DELETE', '/api/journal/{id}', 'Delete a journal entry of yours (admins: anyone’s)'],
	['GET', '/api/cookbooks', 'Cookbooks: [{id, slug, name, description, filter, householdId, public}]'],
	['POST', '/api/cookbooks', 'Create a cookbook: {"name", "description", "filter": {"categories": [], "tags": [], "tools": [] (slugs), "requireAll", "favorites", "maxMinutes", "q"}, "householdId": who sees it (null: everyone), "public"}'],
	['GET', '/api/cookbooks/{slug}', 'One cookbook'],
	['PUT', '/api/cookbooks/{slug}', 'Change a cookbook (PATCH does the same). Fields you leave out keep their values; filter is replaced whole. A new name gives it a new slug'],
	['DELETE', '/api/cookbooks/{slug}', 'Delete a cookbook; its recipes stay'],
	['GET', '/api/foods', 'The foods your library’s recipes use, with how many recipes use each: [{name, count}]'],
	['POST', '/api/recipes/{slug}/ask', 'Ask the AI provider about a recipe: {"question", "scale": 2, "step": 3, "history": [{"role": "user" or "assistant", "content"}]}. Answers {"answer"}'],
	['DELETE', '/api/recipes/{slug}', 'Move to the trash (restored from the Trash page, deleted for good after 30 days); ?permanent=true deletes it now'],
	['GET', '/api/users/{user name}/favorites', 'A household member’s favorite recipes, showing their ratings (admins: anyone’s). ?limit= (60 unless you say, 200 at most) &offset=. Answers {user: {name, username}, items, total}'],
	['POST', '/api/users/{user name}/image', 'Upload a profile picture (yours; admins: anyone’s): multipart with an "image" field, or the image as the body. Up to 2 MB; crop it square first.'],
	['DELETE', '/api/users/{user name}/image', 'Remove a profile picture.'],
	['GET', '/api/users/{user name}/ratings', 'A household member’s ratings and favorites: {user: {name, username}, items: [{recipeId, slug, name, rating, favorite}]}'],
	['GET', '/api/admin/ai-providers', 'Admins: AI providers (keys left out) and which one each task uses: {providers, tasks: {parse, import, image, ask}}'],
	['POST', '/api/admin/ai-providers', 'Admins: add an AI provider: {name, baseUrl, model, apiKey, headers: {"Name": "value"}, params: {"temperature": 0.7}, timeoutSeconds}'],
	['PUT', '/api/admin/ai-providers/{id}', 'Admins: change a provider; fields you leave out keep their values'],
	['DELETE', '/api/admin/ai-providers/{id}', 'Admins: remove a provider'],
	['GET', '/api/admin/prompts', 'Admins: the AI prompts as used, with their built-in text'],
	['GET', '/api/admin/prompts/{name}', 'Admins: one prompt'],
	['PUT', '/api/admin/prompts/{name}', 'Admins: change a prompt: {"text": "…"}; empty text resets it'],
	['DELETE', '/api/admin/prompts/{name}', 'Admins: reset a prompt to the built-in text'],
	['GET', '/api/mealplans', 'Planned meals. ?start=YYYY-MM-DD &end=YYYY-MM-DD (default: the next 7 days)'],
	['POST', '/api/mealplans', 'Plan a meal: {"date", "meal": "dinner", "recipe": "slug"} or {"date", "meal", "title"}. Repeat it with "repeat": "daily", "weekly", "biweekly" or "monthly" and "until": "YYYY-MM-DD"; that answers {id, count}'],
	['PUT', '/api/mealplans/{id}', 'Move or change a planned meal (PATCH does the same): {"date", "meal", "scale", "note", "title"}. Fields you leave out keep their values'],
	['DELETE', '/api/mealplans/{id}', 'Remove a planned meal; ?later=true also removes the later ones planned with it to repeat'],
	['GET', '/api/lists', 'Shopping lists with open and total counts'],
	['POST', '/api/lists', 'Create a list: {"name"}. Answers {id, name}'],
	['PUT', '/api/lists/{id}', 'Rename a list (PATCH does the same): {"name"}'],
	['DELETE', '/api/lists/{id}', 'Delete a list and its items. This can’t be undone'],
	['POST', '/api/lists/{id}/recipes', 'Put a recipe’s ingredients on a list: {"recipe": "slug", "scale": 1, "skipPantry": true, "readyMade": ["slug"]}. A recipe it uses brings its own ingredients unless it’s in readyMade: that goes on as one item. Answers {items}'],
	['GET', '/api/lists/{id}', 'A list, its items, the recipes added to it (with scale) and its store order (labelOrder)'],
	['GET', '/api/lists/{id}/version', 'A short text that changes whenever anything on the list does: {version}'],
	['POST', '/api/lists/{id}', 'Change items, as a JSON array of at most 500 ops: {"op":"add","id":"<uuid>","text":"2 lemons"}, {"op":"check","id","checked":true}, {"op":"edit","id","text"}, {"op":"delete","id"}, {"op":"restore","id"} (undoes a delete made in the last day; ids too old for that come back as gone: []), {"op":"aisle","id","aisle"} (with "remember": true, the food goes there from now on, for everyone; that part needs the Manage data permission), {"op":"order","ids":[…]}, {"op":"removeRecipe","recipeId"} (takes back just what that recipe added)'],
	['GET', '/api/pantry', 'Pantry items'],
	['POST', '/api/pantry', 'Add to the pantry: {"food", "quantity", "unit", "location", "expiresOn"}'],
	['PUT', '/api/pantry/{id}', 'Change a pantry item (PATCH does the same): {"food", "quantity", "unit", "minimumQuantity", "location", "expiresOn", "note"}. Fields you leave out keep their values; null clears one'],
	['DELETE', '/api/pantry/{id}', 'Remove a pantry item'],
	['GET', '/api/pantry/usage/{slug}', 'Which of a recipe\'s ingredients the pantry covers, with the amount to take off. ?scale=2'],
	['POST', '/api/pantry/use', 'Take amounts off pantry items: [{"id", "quantity"}] (in each item\'s own unit; never below zero; at most 500 per request)'],
	['GET', '/api/export', 'Zip of every recipe with its photos, attachments and journal, and the household’s plan, lists, pantry and cookbooks (?ids=a,b for some recipes only, with photos and attachments but no journal or household data)'],
	['GET', '/api/imports/{id}', 'Progress of an import you started (admins: any)']
];

export const GET = ({ url }) => {
	if (url.searchParams.has('json')) return Response.json(ENDPOINTS.map(([method, path, about]) => ({ method, path, about })));
	const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
	const rows = ENDPOINTS.map(([m, p, a]) => `<tr><td><b>${m}</b></td><td><code>${esc(p)}</code></td><td>${esc(a)}</td></tr>`).join('');
	return new Response(
		`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ladlewell API</title>
<style>body{font:15px/1.5 system-ui;max-width:980px;margin:40px auto;padding:0 20px;color:#111;background:#fffaef}td{padding:8px 10px;border-bottom:1px solid #e8d9c9;vertical-align:top}code{font-size:13px}pre{background:#f5e2d4;padding:12px;border-radius:8px;overflow:auto}code{overflow-wrap:anywhere}@media(max-width:700px){td{display:block;padding:0;border:0}tr{display:block;padding:10px 0;border-bottom:1px solid #e8d9c9}td:first-child,td:nth-child(2){display:inline;padding-right:6px}}</style>
<main><h1>Ladlewell API</h1>
<p>Make a token in <a href="/settings">Settings → API tokens</a> and send it with every request:</p>
<pre>curl -H "Authorization: Bearer lw_…" ${esc(url.origin)}/api/recipes?q=dal</pre>
<p>Requests and responses are JSON. Errors come back as <code>{"message": "…"}</code> with a 4xx status, except a missing or wrong token: that is a 401 with <code>{"error": "…"}</code>.</p>
<table>${rows}</table>
<p>Webhooks (Settings → Webhooks) post <code>{"event", "at", "data"}</code> when things change.</p></main></html>`,
		{ headers: { 'content-type': 'text/html; charset=utf-8' } }
	);
};
