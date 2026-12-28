import { CUT_WORDS, FOREIGN_WORDS, PHRASES, SAFE_WORDS } from './diet-words';

/**
 * Allergens and diets of foods and recipes. A food's own record (Organize → Foods) says what it contains;
 * without one, its name is matched against common ingredients, in English and the languages of diet-words.ts.
 * A recipe gets every allergen its foods have and the most restrictive diet all of them fit. A name that isn't
 * recognised says nothing (see `recognised`): it is never taken for free of anything. This reads ingredient
 * names, not labels: the page says so wherever it shows the result.
 */

/** The 14 allergens EU food law names. */
export const ALLERGENS = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'] as const;
export type Allergen = (typeof ALLERGENS)[number];

/** From most to least restrictive: a recipe is the first one every food fits. */
export const DIETS = ['vegan', 'vegetarian', 'pescatarian', 'meat'] as const;
export type Diet = (typeof DIETS)[number];

export interface DietProfile {
	allergens: Allergen[];
	diet: Diet;
}

/** Whole words, plurals included ("egg" matches "eggs", not "eggplant"); compounds are listed on their own. */
const w = (s: string) => new RegExp(`\\b(?:${s})(?:s|es)?\\b`, 'i');

/** English names; order doesn't matter. */
const ALLERGEN_WORDS: Record<Allergen, RegExp> = {
	gluten: w('wheat|oat|oatmeal|flour|bread|breadcrumb|shortbread|flatbread|cornbread|gingerbread|sourdough|panko|pasta|spaghetti|linguine|fettuccine|tagliatelle|penne|macaroni|lasagna|lasagne|noodle|udon|ramen|couscous|bulgur|semolina|barley|rye|spelt|farro|seitan|cracker|biscuit|cookie|cake|cupcake|pancake|cheesecake|pastry|puff pastry|filo|phyllo|pie crust|tortilla|pita|naan|bagel|brioche|croissant|crouton|baguette|ciabatta|focaccia|beer|ale|lager|malt|soy sauce|shoyu|teriyaki|hoisin|wonton|dumpling wrapper|gnocchi|orzo|rigatoni|ravioli|tortellini|tortelloni|cannelloni|agnolotti|fusilli|farfalle|bucatini|orecchiette|pappardelle|vermicelli|ziti|ditalini|durum|freekeh|matzo|matzah|bun|dough|pizza'),
	crustaceans: w('shrimp|prawn|crab|lobster|crayfish|langoustine|scampi|krill'),
	eggs: w('egg|eggnog|mayonnaise|mayo|aioli|meringue|hollandaise|custard|brioche|egg noodle'),
	fish: w('fish|salmon|tuna|cod|haddock|halibut|trout|sardine|anchovy|anchovies|mackerel|herring|tilapia|sea bass|bass|snapper|sole|pollock|swordfish|catfish|carp|bonito|katsuobushi|fish sauce|worcestershire|caesar dressing|dashi'),
	peanuts: w('peanut|groundnut|satay'),
	soy: w('soy|soya|tofu|tempeh|miso|edamame|tamari|shoyu|teriyaki|natto|bean curd|yuba'),
	milk: w('milk|butter|buttermilk|buttercream|cheesecake|cream|creamer|creme|crème|cheese|parmesan|parmigiano|pecorino|mozzarella|burrata|ricotta|mascarpone|cheddar|gruyere|gruyère|feta|halloumi|brie|camembert|gouda|emmental|stilton|gorgonzola|roquefort|provolone|manchego|paneer|yogurt|yoghurt|kefir|ghee|whey|casein|lactose|custard|ice cream|béchamel|bechamel|condensed milk|evaporated milk|half-and-half|labneh|quark|skyr|fromage'),
	nuts: w('almond|walnut|cashew|pecan|hazelnut|pistachio|macadamia|brazil nut|pine nut|chestnut|praline|marzipan|frangipane|nutella|gianduja|nut butter|mixed nuts|nut'),
	celery: w('celery|celeriac'),
	mustard: w('mustard'),
	sesame: w('sesame|tahini|halva|halvah|za\'?atar|gomasio'),
	sulphites: w('wine|balsamic|vermouth|sherry|port|marsala|madeira|mirin|dried apricot|sulphite|sulfite'),
	lupin: w('lupin|lupine'),
	molluscs: w('mussel|clam|oyster|scallop|squid|calamari|octopus|cuttlefish|snail|escargot|abalone|cockle|whelk|oyster sauce')
};

const MEAT = w('beef|steak|veal|pork|bacon|pancetta|guanciale|prosciutto|ham|gammon|lard|sausage|chorizo|salami|pepperoni|mortadella|bresaola|speck|lamb|mutton|goat meat|venison|rabbit|duck|goose|chicken|turkey|quail|pheasant|poultry|mince|ground meat|meatball|burger patty|hot dog|frankfurter|bratwurst|liver|kidney|oxtail|bone marrow|tripe|gelatin|gelatine|suet|dripping|bone broth|beef stock|chicken stock|beef broth|chicken broth|stock cube|bouillon|meat|jerky|pâté|pate|foie gras|anchovy paste');
/** Animal products that aren't meat or fish: what makes a vegetarian recipe not vegan. */
const ANIMAL = w('honey|egg|eggnog|mayonnaise|mayo|aioli|meringue|ghee|whey|casein|beeswax|royal jelly');

/** Phrases whose words would read as something they aren't, each turned into what it is, so the rest of a name still counts. */
const NOT_WHAT_IT_SAYS: [RegExp, string][] = [
	// "Peanut butter", "coconut milk", "almond milk": plant milks and butters aren't dairy (the nut still counts).
	[/\b(peanut|almond|cashew|coconut|oat|soy|soya|rice|nut|cocoa|shea|apple|seed|sunflower|hazelnut)\s+(?:milk|butter|cream|cheese|yogurt|yoghurt)s?\b/gi, '$1'],
	// "Eggplant" is an aubergine; "butternut" a squash.
	[/\beggplants?\b/gi, 'aubergine'],
	[/\bbutternuts?\b/gi, 'squash'],
	// "Kidney beans", "butter beans", "oyster mushrooms", "beef tomatoes": plants named after something else.
	[/\b(?:kidney|butter)\s+(beans?)\b/gi, '$1'],
	[/\bbutter\s+(lettuce)\b/gi, '$1'],
	[/\boyster\s+(mushrooms?)\b/gi, '$1'],
	[/\bbeef\s+(tomato(?:es)?)\b/gi, '$1'],
	// "Vegetable stock" has no meat in it.
	[/\b(vegetable|veggie|mushroom)\s+(?:stock|broth|bouillon)(?:\s+(?:cubes?|powder))?\b/gi, '$1'],
	// "Vegan sausage", "plant-based chicken": no meat or dairy either, but what's in it instead isn't known.
	[/\b(?:vegan|plant-based|meatless|meat-free)\s+[\w']+/gi, 'substitute'],
	[/\b(?:vegetable|veggie|vegetarian|mushroom)\s+(?:sausage|burger|patty|patties|mince|meatball|bacon|ham|chicken)s?\b/gi, 'substitute']
];

/** Dishes whose name leaves out what else is in them: what they surely have counts, but they aren't recognised. */
const DEPENDS = /\b(?:ravioli|tortellini|tortelloni|cannelloni|agnolotti|pizza|cookies?|cakes?(?!\s+flour)|biscuits?|crackers?|satay|sausages?|meatballs?|(?:lasagn[ae])(?!\s+(?:sheets?|noodles?)))\b/;

/** Lower case, without accents, so "Crème fraîche" and "creme fraiche" are the same words. */
const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ß/g, 'ss').replace(/œ/g, 'oe').replace(/[’‘]/g, "'");
const WORD = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu;

/** A name's folded text with misleading phrases turned into what they are. */
function plainly(name: string): string {
	// French "pâtes" are pasta; without its accent that would read as pâté.
	let n = fold(name.normalize('NFC').replace(/pâtes?(?!\p{L})/giu, 'nudeln'));
	for (const [re, to] of PHRASES) n = n.replace(re, to);
	for (const [re, to] of NOT_WHAT_IT_SAYS) n = n.replace(re, to);
	return n;
}

/** The name's words from other languages that say what it contains. */
const foreign = (n: string) => (n.match(WORD) ?? []).flatMap((x) => [x, ...x.split('-')]).flatMap((x) => FOREIGN_WORDS.get(x) ?? []);

/** What a food's name suggests. It finds nothing in names it doesn't know: ask `recognised` before relying on that. */
export function guessFood(name: string): DietProfile {
	const n = plainly(name);
	const others = foreign(n);
	const allergens = ALLERGENS.filter((a) => ALLERGEN_WORDS[a].test(n) || others.some((o) => o.allergens.includes(a)));
	const meat = MEAT.test(n) || others.some((o) => o.diet === 'meat');
	const seafood = allergens.some((a) => a === 'fish' || a === 'crustaceans' || a === 'molluscs');
	const animal = allergens.includes('milk') || allergens.includes('eggs') || ANIMAL.test(n) || others.some((o) => o.diet === 'vegetarian');
	const diet: Diet = meat ? 'meat' : seafood ? 'pescatarian' : animal ? 'vegetarian' : 'vegan';
	return { allergens, diet };
}

const KNOWN = [...Object.values(ALLERGEN_WORDS), MEAT, ANIMAL].map((re) => new RegExp(re.source, 'gi'));

/** Whether every word of a food's name is one we know, so that finding nothing in it means something. */
export function recognised(name: string): boolean {
	let n = plainly(name);
	if (DEPENDS.test(n)) return false;
	for (const re of KNOWN) n = n.replace(re, ' known ');
	const words = (n.match(WORD) ?? []).flatMap((x) => (SAFE_WORDS.has(x) || FOREIGN_WORDS.has(x) ? [x] : x.split('-')));
	// Single Latin letters are units and scraps ("g", "l", "d'"); amounts stuck to a unit read as the unit.
	const said = words.map((x) => x.replace(/^\p{N}+/u, '')).filter((x) => x && !/^[a-z]$/.test(x));
	const animal = ['meat', 'pescatarian'].includes(guessFood(name).diet);
	return said.length > 0 && said.every((x) => x === 'known' || SAFE_WORDS.has(x) || FOREIGN_WORDS.has(x) || (animal && CUT_WORDS.has(x)));
}

/** A recipe's profile from its foods' profiles: every allergen, and the least restrictive diet among them. */
export function combineProfiles(parts: DietProfile[]): DietProfile {
	const allergens = ALLERGENS.filter((a) => parts.some((p) => p.allergens.includes(a)));
	const diet = DIETS[Math.max(0, ...parts.map((p) => DIETS.indexOf(p.diet)))];
	return { allergens, diet };
}

/** Diets a recipe may have for someone who wants `want`: vegetarian recipes include vegan ones, and so on. */
export const dietsWithin = (want: Diet): Diet[] => DIETS.slice(0, DIETS.indexOf(want) + 1);

export const isAllergen = (s: string): s is Allergen => (ALLERGENS as readonly string[]).includes(s);
export const isDiet = (s: string | null | undefined): s is Diet => (DIETS as readonly string[]).includes(s ?? '');
