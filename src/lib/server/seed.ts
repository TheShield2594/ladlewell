/**
 * Starter foods, units and aisles for each supported language (Organize → Add defaults).
 * Seeding only adds what's missing; it never changes a record you already have.
 */
import { get, run, tx } from './db';
import { invalidate } from './foods';

/** name, plural, abbreviation, show the abbreviation, show fractions, other names */
type U = [string, string | null, string | null, boolean, boolean, string[]?];
/** name, plural, aisle (index into the language's labels) */
type F = [string, string | null, number];

const COLORS = ['#6B9E5A', '#C2574B', '#E3B94F', '#B9834E', '#8C7A6B', '#5B8FB9', '#7B6BB0', '#7A8A8C'];
const P = 0, M = 1, D = 2, B = 3, S = 4, Z = 5;

interface Seed { labels: string[]; units: U[]; foods: F[] }

const SEEDS: Record<string, Seed> = {
	en: {
		labels: ['Produce', 'Meat & fish', 'Dairy & eggs', 'Bakery', 'Pantry', 'Frozen', 'Drinks', 'Household'],
		units: [
			['teaspoon', 'teaspoons', 'tsp', true, true, ['tsps']], ['tablespoon', 'tablespoons', 'tbsp', true, true, ['tbs', 'tbl', 'tbsps']],
			['cup', 'cups', 'c', false, true], ['fluid ounce', 'fluid ounces', 'fl oz', true, true], ['pint', 'pints', 'pt', false, true],
			['quart', 'quarts', 'qt', false, true], ['gallon', 'gallons', 'gal', false, true], ['ounce', 'ounces', 'oz', true, true],
			['pound', 'pounds', 'lb', true, true, ['lbs']], ['gram', 'grams', 'g', true, false, ['gr']], ['kilogram', 'kilograms', 'kg', true, false],
			['milliliter', 'milliliters', 'ml', true, false, ['millilitre', 'millilitres']], ['liter', 'liters', 'l', true, false, ['litre', 'litres']],
			['pinch', 'pinches', null, false, true], ['dash', 'dashes', null, false, true], ['clove', 'cloves', null, false, true],
			['can', 'cans', null, false, true, ['tin', 'tins']], ['package', 'packages', 'pkg', false, true, ['packet', 'packets']],
			['slice', 'slices', null, false, true], ['bunch', 'bunches', null, false, true], ['sprig', 'sprigs', null, false, true],
			['handful', 'handfuls', null, false, true], ['piece', 'pieces', 'pc', false, true]
		],
		foods: [
			['onion', 'onions', P], ['garlic', null, P], ['tomato', 'tomatoes', P], ['potato', 'potatoes', P], ['carrot', 'carrots', P],
			['lemon', 'lemons', P], ['lime', 'limes', P], ['apple', 'apples', P], ['bell pepper', 'bell peppers', P], ['parsley', null, P],
			['chicken breast', 'chicken breasts', M], ['ground beef', null, M], ['bacon', null, M], ['salmon', null, M],
			['egg', 'eggs', D], ['butter', null, D], ['milk', null, D], ['heavy cream', null, D], ['parmesan', null, D],
			['bread', null, B], ['all-purpose flour', null, S], ['sugar', null, S], ['salt', null, S], ['black pepper', null, S],
			['olive oil', null, S], ['rice', null, S], ['pasta', null, S], ['chicken stock', null, S], ['frozen peas', null, Z]
		]
	},
	de: {
		labels: ['Obst & Gemüse', 'Fleisch & Fisch', 'Milchprodukte & Eier', 'Backwaren', 'Vorrat', 'Tiefkühl', 'Getränke', 'Haushalt'],
		units: [
			['Teelöffel', 'Teelöffel', 'TL', true, true], ['Esslöffel', 'Esslöffel', 'EL', true, true], ['Tasse', 'Tassen', null, false, true],
			['Gramm', 'Gramm', 'g', true, false], ['Kilogramm', 'Kilogramm', 'kg', true, false], ['Milliliter', 'Milliliter', 'ml', true, false],
			['Liter', 'Liter', 'l', true, false], ['Prise', 'Prisen', null, false, true], ['Zehe', 'Zehen', null, false, true],
			['Dose', 'Dosen', null, false, true], ['Packung', 'Packungen', 'Pck.', true, true, ['Päckchen']], ['Scheibe', 'Scheiben', null, false, true],
			['Bund', 'Bund', null, false, true], ['Zweig', 'Zweige', null, false, true], ['Stück', 'Stück', 'Stk.', false, true],
			['Becher', 'Becher', null, false, true], ['Handvoll', 'Handvoll', null, false, true]
		],
		foods: [
			['Zwiebel', 'Zwiebeln', P], ['Knoblauch', null, P], ['Tomate', 'Tomaten', P], ['Kartoffel', 'Kartoffeln', P], ['Karotte', 'Karotten', P],
			['Zitrone', 'Zitronen', P], ['Apfel', 'Äpfel', P], ['Paprika', 'Paprika', P], ['Petersilie', null, P],
			['Hähnchenbrust', 'Hähnchenbrüste', M], ['Hackfleisch', null, M], ['Speck', null, M], ['Lachs', null, M],
			['Ei', 'Eier', D], ['Butter', null, D], ['Milch', null, D], ['Sahne', null, D], ['Parmesan', null, D],
			['Brot', null, B], ['Mehl', null, S], ['Zucker', null, S], ['Salz', null, S], ['Pfeffer', null, S],
			['Olivenöl', null, S], ['Reis', null, S], ['Nudeln', null, S], ['Gemüsebrühe', null, S], ['Erbsen (TK)', null, Z]
		]
	},
	es: {
		labels: ['Frutas y verduras', 'Carne y pescado', 'Lácteos y huevos', 'Panadería', 'Despensa', 'Congelados', 'Bebidas', 'Hogar'],
		units: [
			['cucharadita', 'cucharaditas', 'cdta', true, true], ['cucharada', 'cucharadas', 'cda', true, true], ['taza', 'tazas', null, false, true],
			['gramo', 'gramos', 'g', true, false], ['kilogramo', 'kilogramos', 'kg', true, false], ['mililitro', 'mililitros', 'ml', true, false],
			['litro', 'litros', 'l', true, false], ['pizca', 'pizcas', null, false, true], ['diente', 'dientes', null, false, true],
			['lata', 'latas', null, false, true], ['paquete', 'paquetes', null, false, true], ['rebanada', 'rebanadas', null, false, true, ['loncha', 'lonchas']],
			['manojo', 'manojos', null, false, true], ['ramita', 'ramitas', null, false, true], ['pieza', 'piezas', null, false, true], ['puñado', 'puñados', null, false, true]
		],
		foods: [
			['cebolla', 'cebollas', P], ['ajo', 'ajos', P], ['tomate', 'tomates', P], ['patata', 'patatas', P], ['zanahoria', 'zanahorias', P],
			['limón', 'limones', P], ['manzana', 'manzanas', P], ['pimiento', 'pimientos', P], ['perejil', null, P],
			['pechuga de pollo', 'pechugas de pollo', M], ['carne picada', null, M], ['beicon', null, M], ['salmón', null, M],
			['huevo', 'huevos', D], ['mantequilla', null, D], ['leche', null, D], ['nata', null, D], ['parmesano', null, D],
			['pan', null, B], ['harina', null, S], ['azúcar', null, S], ['sal', null, S], ['pimienta negra', null, S],
			['aceite de oliva', null, S], ['arroz', null, S], ['pasta', null, S], ['caldo de pollo', null, S], ['guisantes congelados', null, Z]
		]
	},
	fr: {
		labels: ['Fruits et légumes', 'Viande et poisson', 'Produits laitiers et œufs', 'Boulangerie', 'Épicerie', 'Surgelés', 'Boissons', 'Maison'],
		units: [
			['cuillère à café', 'cuillères à café', 'c. à c.', true, true, ['cc']], ['cuillère à soupe', 'cuillères à soupe', 'c. à s.', true, true, ['cs']],
			['tasse', 'tasses', null, false, true], ['gramme', 'grammes', 'g', true, false], ['kilogramme', 'kilogrammes', 'kg', true, false],
			['millilitre', 'millilitres', 'ml', true, false], ['litre', 'litres', 'l', true, false], ['centilitre', 'centilitres', 'cl', true, false],
			['pincée', 'pincées', null, false, true], ['gousse', 'gousses', null, false, true], ['boîte', 'boîtes', null, false, true],
			['paquet', 'paquets', null, false, true, ['sachet', 'sachets']], ['tranche', 'tranches', null, false, true], ['botte', 'bottes', null, false, true],
			['brin', 'brins', null, false, true], ['pièce', 'pièces', null, false, true], ['poignée', 'poignées', null, false, true]
		],
		foods: [
			['oignon', 'oignons', P], ['ail', null, P], ['tomate', 'tomates', P], ['pomme de terre', 'pommes de terre', P], ['carotte', 'carottes', P],
			['citron', 'citrons', P], ['pomme', 'pommes', P], ['poivron', 'poivrons', P], ['persil', null, P],
			['blanc de poulet', 'blancs de poulet', M], ['bœuf haché', null, M], ['lardons', null, M], ['saumon', null, M],
			['œuf', 'œufs', D], ['beurre', null, D], ['lait', null, D], ['crème fraîche', null, D], ['parmesan', null, D],
			['pain', null, B], ['farine', null, S], ['sucre', null, S], ['sel', null, S], ['poivre', null, S],
			["huile d'olive", null, S], ['riz', null, S], ['pâtes', null, S], ['bouillon de volaille', null, S], ['petits pois surgelés', null, Z]
		]
	},
	it: {
		labels: ['Frutta e verdura', 'Carne e pesce', 'Latticini e uova', 'Panetteria', 'Dispensa', 'Surgelati', 'Bevande', 'Casa'],
		units: [
			['cucchiaino', 'cucchiaini', null, false, true], ['cucchiaio', 'cucchiai', null, false, true], ['tazza', 'tazze', null, false, true],
			['grammo', 'grammi', 'g', true, false, ['gr']], ['chilogrammo', 'chilogrammi', 'kg', true, false], ['millilitro', 'millilitri', 'ml', true, false],
			['litro', 'litri', 'l', true, false], ['pizzico', 'pizzichi', null, false, true], ['spicchio', 'spicchi', null, false, true],
			['lattina', 'lattine', null, false, true, ['barattolo', 'barattoli']], ['confezione', 'confezioni', null, false, true], ['fetta', 'fette', null, false, true],
			['mazzetto', 'mazzetti', null, false, true], ['rametto', 'rametti', null, false, true], ['pezzo', 'pezzi', null, false, true], ['manciata', 'manciate', null, false, true]
		],
		foods: [
			['cipolla', 'cipolle', P], ['aglio', null, P], ['pomodoro', 'pomodori', P], ['patata', 'patate', P], ['carota', 'carote', P],
			['limone', 'limoni', P], ['mela', 'mele', P], ['peperone', 'peperoni', P], ['prezzemolo', null, P],
			['petto di pollo', 'petti di pollo', M], ['carne macinata', null, M], ['pancetta', null, M], ['salmone', null, M],
			['uovo', 'uova', D], ['burro', null, D], ['latte', null, D], ['panna', null, D], ['parmigiano', null, D],
			['pane', null, B], ['farina', null, S], ['zucchero', null, S], ['sale', null, S], ['pepe nero', null, S],
			["olio d'oliva", null, S], ['riso', null, S], ['pasta', null, S], ['brodo di pollo', null, S], ['piselli surgelati', null, Z]
		]
	},
	nl: {
		labels: ['Groente en fruit', 'Vlees en vis', 'Zuivel en eieren', 'Bakkerij', 'Voorraadkast', 'Diepvries', 'Dranken', 'Huishouden'],
		units: [
			['theelepel', 'theelepels', 'tl', true, true], ['eetlepel', 'eetlepels', 'el', true, true], ['kopje', 'kopjes', null, false, true],
			['gram', 'gram', 'g', true, false], ['kilogram', 'kilogram', 'kg', true, false], ['milliliter', 'milliliter', 'ml', true, false],
			['liter', 'liter', 'l', true, false], ['snufje', 'snufjes', null, false, true], ['teentje', 'teentjes', null, false, true],
			['blik', 'blikken', null, false, true], ['pak', 'pakken', null, false, true, ['zakje', 'zakjes']], ['plak', 'plakken', null, false, true],
			['bos', 'bossen', null, false, true], ['takje', 'takjes', null, false, true], ['stuk', 'stuks', null, false, true], ['handje', 'handjes', null, false, true]
		],
		foods: [
			['ui', 'uien', P], ['knoflook', null, P], ['tomaat', 'tomaten', P], ['aardappel', 'aardappelen', P], ['wortel', 'wortels', P],
			['citroen', 'citroenen', P], ['appel', 'appels', P], ['paprika', "paprika's", P], ['peterselie', null, P],
			['kipfilet', 'kipfilets', M], ['gehakt', null, M], ['spek', null, M], ['zalm', null, M],
			['ei', 'eieren', D], ['boter', null, D], ['melk', null, D], ['slagroom', null, D], ['Parmezaanse kaas', null, D],
			['brood', null, B], ['bloem', null, S], ['suiker', null, S], ['zout', null, S], ['zwarte peper', null, S],
			['olijfolie', null, S], ['rijst', null, S], ['pasta', null, S], ['kippenbouillon', null, S], ['diepvrieserwten', null, Z]
		]
	},
	pt: {
		labels: ['Frutas e legumes', 'Carne e peixe', 'Laticínios e ovos', 'Padaria', 'Despensa', 'Congelados', 'Bebidas', 'Casa'],
		units: [
			['colher de chá', 'colheres de chá', 'c. chá', true, true], ['colher de sopa', 'colheres de sopa', 'c. sopa', true, true],
			['chávena', 'chávenas', null, false, true, ['xícara', 'xícaras']], ['grama', 'gramas', 'g', true, false], ['quilograma', 'quilogramas', 'kg', true, false],
			['mililitro', 'mililitros', 'ml', true, false], ['litro', 'litros', 'l', true, false], ['pitada', 'pitadas', null, false, true],
			['dente', 'dentes', null, false, true], ['lata', 'latas', null, false, true], ['pacote', 'pacotes', null, false, true],
			['fatia', 'fatias', null, false, true], ['molho', 'molhos', null, false, true], ['raminho', 'raminhos', null, false, true],
			['unidade', 'unidades', 'un.', false, true], ['mão-cheia', 'mãos-cheias', null, false, true]
		],
		foods: [
			['cebola', 'cebolas', P], ['alho', null, P], ['tomate', 'tomates', P], ['batata', 'batatas', P], ['cenoura', 'cenouras', P],
			['limão', 'limões', P], ['maçã', 'maçãs', P], ['pimento', 'pimentos', P], ['salsa', null, P],
			['peito de frango', 'peitos de frango', M], ['carne picada', null, M], ['bacon', null, M], ['salmão', null, M],
			['ovo', 'ovos', D], ['manteiga', null, D], ['leite', null, D], ['natas', null, D], ['queijo parmesão', null, D],
			['pão', null, B], ['farinha', null, S], ['açúcar', null, S], ['sal', null, S], ['pimenta preta', null, S],
			['azeite', null, S], ['arroz', null, S], ['massa', null, S], ['caldo de galinha', null, S], ['ervilhas congeladas', null, Z]
		]
	}
};

export const SEED_LANGUAGES = Object.keys(SEEDS);

/** Add a language's starter records. Returns how many were new. */
export function seedDefaults(lang: string, what: { foods?: boolean; units?: boolean; labels?: boolean } = { foods: true, units: true, labels: true }) {
	const s = SEEDS[lang] ?? SEEDS.en;
	let n = 0;
	const added = (r: { changes: number | bigint }) => (n += Number(r.changes));
	tx(() => {
		if (what.labels || what.foods)
			s.labels.forEach((l, k) => added(run('INSERT OR IGNORE INTO labels (name, color) VALUES (?, ?)', l, COLORS[k])));
		if (what.units)
			for (const [name, plural, abbr, useAbbr, fraction, aliases] of s.units)
				added(run('INSERT OR IGNORE INTO units (name, plural, abbreviation, use_abbreviation, fraction, aliases) VALUES (?,?,?,?,?,?)',
					name, plural, abbr, useAbbr, fraction, JSON.stringify(aliases ?? [])));
		if (what.foods)
			for (const [name, plural, label] of s.foods)
				if (!get('SELECT 1 FROM foods WHERE name = ?', name)) added(run('INSERT INTO foods (name, plural, label) VALUES (?,?,?)', name, plural, s.labels[label]));
	});
	invalidate();
	return n;
}
