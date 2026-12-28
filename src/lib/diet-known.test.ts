import { describe, expect, it } from 'vitest';
import { guessFood, recognised } from './diet';

describe('recognised', () => {
	it.each(['red lentils', '200g red lentils', '1 can coconut milk', 'salt to taste', 'all-purpose flour', 'boneless skinless chicken breast', 'extra virgin olive oil', 'vegetable stock', 'chicken stock',
		'kidney beans', '2 tbsp tomato paste', 'free-range eggs', 'frisch gemahlener Pfeffer', 'Schweinefleisch', 'pommes de terre', 'huile d’olive', 'crème fraîche', 'butter at room temperature'])(
		'knows every word of “%s”', (n) => expect(recognised(n)).toBe(true));

	it.each(['stock', 'broth', 'curry paste', 'chilli bean paste', 'chocolate', 'pesto', 'ground round', 'short ribs', 'vegan sausage', 'vegetable lasagna', 'mushroom ravioli', 'pork sausages', 'mixed seeds',
		'worldfood', 'Fleischwurstbrät', 'арахис', '계란', 'maapähkinä', 'öl', 'kasza', 'piersi', 'もも', 'カレールー', '鸡精汤底', 'gluten-free mix', '', '200 g'])(
		'doesn’t vouch for “%s”', (n) => expect(recognised(n)).toBe(false));
});

describe('guessFood in other languages', () => {
	it.each([
		['Erdnüsse', ['peanuts'], 'vegan'], ['100 g Schweinefleisch', [], 'meat'], ['Käse', ['milk'], 'vegetarian'], ['Eier', ['eggs'], 'vegetarian'], ['Weizenmehl', ['gluten'], 'vegan'],
		['beurre de cacahuète', ['peanuts'], 'vegan'], ['pâtes', ['gluten'], 'vegan'], ['œufs', ['eggs'], 'vegetarian'], ['lait de coco', [], 'vegan'], ['noix de muscade', [], 'vegan'],
		['leche', ['milk'], 'vegetarian'], ['pechuga de pollo', [], 'meat'], ['gamberetti', ['crustaceans'], 'pescatarian'], ['pindakaas', ['peanuts'], 'vegan'], ['amêndoas', ['nuts'], 'vegan']
	] as const)('reads “%s”', (n, allergens, diet) => {
		expect(guessFood(n)).toEqual({ allergens, diet });
		expect(recognised(n)).toBe(true);
	});
});

describe('guessFood in the languages of diet-words-more', () => {
	it.each([
		// Polish
		['mąki pszennej', ['gluten'], 'vegan'], ['mąki ziemniaczanej', [], 'vegan'], ['masła orzechowego', ['peanuts'], 'vegan'], ['mleko kokosowe', [], 'vegan'], ['żółtka jajek', ['eggs'], 'vegetarian'],
		['pierś z kurczaka', [], 'meat'], ['świeżo mielony pieprz', [], 'vegan'], ['gałki muszkatołowej', [], 'vegan'], ['orzechów włoskich', ['nuts'], 'vegan'], ['sosu sojowego', ['gluten', 'soy'], 'vegan'],
		// Czech
		['hladké mouky', ['gluten'], 'vegan'], ['kuřecí prsa', [], 'meat'], ['másla', ['milk'], 'vegetarian'], ['lžíce medu', [], 'vegetarian'], ['citronová kůra', [], 'vegan'], ['arašídové máslo', ['peanuts'], 'vegan'],
		// Hungarian
		['finomliszt', ['gluten'], 'vegan'], ['tejföl', ['milk'], 'vegetarian'], ['darált marhahús', [], 'meat'], ['mogyoró', ['peanuts', 'nuts'], 'vegan'], ['tojássárgája', ['eggs'], 'vegetarian'],
		// Swedish, Danish, Norwegian
		['jordnötter', ['peanuts'], 'vegan'], ['vispgrädde', ['milk'], 'vegetarian'], ['räkor', ['crustaceans'], 'pescatarian'], ['nötfärs', [], 'meat'], ['kokosmjölk', [], 'vegan'],
		['hvedemel', ['gluten'], 'vegan'], ['æggeblommer', ['eggs'], 'vegetarian'], ['and', [], 'meat'], ['tomater med basilikum', [], 'vegan'], ['smør', ['milk'], 'vegetarian'],
		['kjøttdeig', [], 'meat'], ['blåskjell', ['molluscs'], 'pescatarian'], ['rømme', ['milk'], 'vegetarian'], ['peanøtter', ['peanuts'], 'vegan'],
		// Ukrainian
		['пшеничного борошна', ['gluten'], 'vegan'], ['вершкового масла', ['milk'], 'vegetarian'], ['оливкова олія', [], 'vegan'], ['м’ясо', [], 'meat'], ['яйця', ['eggs'], 'vegetarian'], ['волоські горіхи', ['nuts'], 'vegan'],
		['томатна паста', [], 'vegan'], ['кокосове молоко', [], 'vegan'],
		// Japanese
		['薄力粉', ['gluten'], 'vegan'], ['鶏もも肉', [], 'meat'], ['醤油', ['gluten', 'soy'], 'vegan'], ['パン粉', ['gluten'], 'vegan'], ['バター', ['milk'], 'vegetarian'], ['スイカ', [], 'vegan'], ['牛蒡', [], 'vegan'],
		['ココナッツミルク', [], 'vegan'], ['白いりごま', ['sesame'], 'vegan'], ['玉ねぎ', [], 'vegan'], ['卵', ['eggs'], 'vegetarian'], ['黒豆', ['soy'], 'vegan'], ['１００グラム米', [], 'vegan'], ['だし汁', ['fish'], 'pescatarian'],
		// Chinese, simplified and traditional
		['鸡胸肉', [], 'meat'], ['雞蛋', ['eggs'], 'vegetarian'], ['花生醬', ['peanuts'], 'vegan'], ['牛油果', [], 'vegan'], ['生抽', ['gluten', 'soy'], 'vegan'], ['鲜虾仁', ['crustaceans'], 'pescatarian'], ['肉桂粉', [], 'vegan'],
		['蚝油', ['gluten', 'soy', 'molluscs'], 'pescatarian'], ['嫩豆腐', ['soy'], 'vegan'], ['土豆淀粉', [], 'vegan'], ['高筋麵粉', ['gluten'], 'vegan']
	] as const)('reads “%s”', (n, allergens, diet) => {
		expect(guessFood(n)).toEqual({ allergens, diet });
		expect(recognised(n)).toBe(true);
	});
	it('still takes these for what they are', () => {
		expect(guessFood('Öl')).toEqual({ allergens: [], diet: 'vegan' });
		expect(recognised('Olivenöl')).toBe(true);
		expect(guessFood('salt and pepper')).toEqual({ allergens: [], diet: 'vegan' });
		// What isn't known in a run of characters keeps the whole name from being vouched for.
		expect(guessFood('鸡肉肠')).toMatchObject({ diet: 'meat' });
		expect(recognised('特製肉醬')).toBe(false);
	});
});

describe('guessFood: names that used to mislead it', () => {
	it('sees what’s in filled pasta and lesser-known shapes', () => {
		for (const n of ['vegetable lasagna', 'mushroom ravioli', 'orzo', 'rigatoni', 'rolled oats']) expect(guessFood(n).allergens, n).toContain('gluten');
	});
	it('doesn’t take plants for the animals they’re named after', () => {
		expect(guessFood('kidney beans')).toEqual({ allergens: [], diet: 'vegan' });
		expect(guessFood('oyster mushrooms')).toEqual({ allergens: [], diet: 'vegan' });
		expect(guessFood('butter beans')).toEqual({ allergens: [], diet: 'vegan' });
	});
});

describe('words that mislead', () => {
	it.each([
		['lait de riz', []], ['leche de arroz', []], ['latte di riso', []], ['leite de arroz', []], ['Reismilch', []], ['rijstmelk', []],
		["lait d'avoine", ['gluten']], ['leche de avena', ['gluten']], ["latte d'avena", ['gluten']], ['leite de aveia', ['gluten']], ['Hafermilch', ['gluten']], ['havermelk', ['gluten']]
	])('%s is a plant milk', (name, allergens) => {
		expect(guessFood(name)).toEqual({ allergens, diet: 'vegan' });
		expect(recognised(name)).toBe(true);
	});

	it('a pan is only bread in Spanish', () => {
		for (const n of ['pan-roasted carrots', 'pan fried potatoes', 'pan-seared mushrooms']) {
			expect(guessFood(n).allergens, n).toEqual([]);
			expect(recognised(n), n).toBe(true);
		}
		expect(guessFood('pan rallado').allergens).toEqual(['gluten']);
	});
});
