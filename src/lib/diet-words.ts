/**
 * What diet.ts knows about food names besides its English patterns: ingredients in the other languages with starter
 * foods (German, French, Spanish, Italian, Dutch, Portuguese), and words that carry no allergen and nothing from an
 * animal. A name counts as recognised only when every word of it is in one of these lists, so leave out anything that
 * depends on the brand (chocolate, stock cubes, pesto…) or means something else in another language ("Rind" is beef in
 * German). The words here are written folded: lower case, no accents, "ss" for "ß", "oe" for "œ". More languages are in
 * diet-words-more.ts.
 */
import type { Allergen, Diet } from './diet';
import { MORE_CUTS, MORE_FOREIGN, MORE_PHRASES, MORE_SAFE } from './diet-words-more';

/** Lower case, without accents, so "Crème fraîche" and "creme fraiche" are the same words. A kana's voicing isn't an accent: パン is bread, ハン isn't. */
export const fold = (s: string) =>
	s.normalize('NFKD').replace(/(?![\u3099\u309a])\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/ß/g, 'ss').replace(/œ/g, 'oe').replace(/[’‘ʼ]/g, "'")
		// Inside a Ukrainian word it's a letter: м'ясо, not м and ясо.
		.replace(/(?<=\p{Script=Cyrillic})'(?=\p{Script=Cyrillic})/gu, '');

const list = (s: string) => s.trim().split(/\s+/);

/** Names of several words that mean something else than their words do; each becomes a word from the lists below. */
export const PHRASES: [RegExp, string][] = [
	[/\bnoix de muscade\b|\bnuez moscada\b|\bnoce moscata\b|\bnoz[- ]moscada\b/g, 'nutmeg'],
	[/\b(?:lait|creme|noix|huile) de coco\b|\b(?:leche|crema|nata|aceite) de coco\b|\b(?:latte|crema|olio|noce) di cocco\b|\b(?:leite|oleo) de coco\b/g, 'coconut'],
	[/\blait d'amandes?\b|\bleche de almendras?\b|\blatte di mandorle?\b|\bleite de amendoas?\b/g, 'almond'],
	// Oat milk keeps its gluten, so these become the plant's own name.
	[/\b(?:lait|leche|latte|leite) (?:de |di |d')(riz|avoine|arroz|avena|riso|aveia)\b/g, '$1'],
	[/\blait de soja\b|\bleche de soja\b|\blatte di soia\b|\bleite de soja\b/g, 'soy'],
	[/\bbeurre de cacahuetes?\b|\b(?:mantequilla|crema) de cacahuetes?\b|\bburro di arachidi\b|\bmanteiga de amendoim\b/g, 'peanut'],
	[/\bcream of tartar\b/g, 'tartar'],
	// "Pan-roasted" is how it's cooked; "pan" on its own is Spanish for bread.
	[/\bpan[- ](?=(?:roasted|fried|seared|grilled|toasted|cooked)\b)/g, ' '],
	[/\b(?:at )?room temperature\b|\bbone[- ]in\b|\bskin[- ]on\b/g, ' '],
	[/\b(?:bouillon|bouillons?) de legumes\b|\bcaldo de (?:verduras|legumes)\b|\bbrodo vegetale\b/g, 'vegetable'],
	// Sauces and pastes of one thing; any other sauce or paste depends on what's in it.
	[/\b(tomato|garlic|ginger|vanilla bean|vanilla) (?:sauce|paste|extract|essence)\b/g, '$1'],
	[/\bhot sauce\b/g, 'chilli'],
	[/\bworcestershire sauce\b/g, 'worcestershire'],
	[/\bswiss chard\b/g, 'chard'],
	[/\bbeefsteak (tomato(?:es)?)\b/g, '$1'],
	[/\bmixed (herbs|berries|greens|peppers)\b/g, '$1'],
	...MORE_PHRASES.map(([words, to]): [RegExp, string] => [new RegExp(`(?<![\\p{L}\\p{N}])(?:${fold(words).replace(/\\p\{([ln])\}/g, (_, c) => `\\p{${c.toUpperCase()}}`)})(?![\\p{L}\\p{N}])`, 'gu'), to])
];

const FOREIGN: [string, Allergen[], Diet][] = [
	// gluten
	[`mehl weizenmehl dinkelmehl roggenmehl vollkornmehl weizen dinkel roggen gerste hafer haferflocken hafermilch haferdrink griess hartweizengriess brot brotchen toastbrot weissbrot
	paniermehl semmelbrosel brosel nudeln spaghetti bandnudeln blatterteig hefeteig filoteig bier malzbier grunkern
	farine ble froment epeautre seigle orge avoine semoule boulgour pain baguette chapelure pates nouilles biere levain
	harina trigo espelta centeno cebada avena semola pan fideos macarrones cerveza galletas hojaldre
	farina frumento grano segale orzo avena semolino pane pangrattato spaghetti tagliatelle birra biscotti
	bloem tarwebloem tarwe volkorenmeel speltmeel rogge gerst haver havermout havermelk griesmeel brood paneermeel noedels bier bladerdeeg beschuit
	farinha centeio cevada aveia pao massa macarrao cerveja bolachas esparguete`, ['gluten'], 'vegan'],
	// eggs
	['ei eier eigelb eigelbe eiweiss eiklar oeuf oeufs huevo huevos yema yemas clara claras uovo uova tuorlo tuorli albume albumi eieren eidooier eidooiers eiwit eiwitten ovo ovos gema gemas mayonesa maionese', ['eggs'], 'vegetarian'],
	// milk
	[`milch vollmilch buttermilch sahne schlagsahne schmand sauerrahm rahm joghurt naturjoghurt quark magerquark kase reibekase bergkase frischkase schafskase ziegenkase hutenkase butterschmalz
	lait beurre fromage yaourt faisselle babeurre
	leche mantequilla nata queso yogur requeson cuajada
	latte burro panna formaggio stracchino grana
	melk karnemelk boter roomboter slagroom kookroom room kaas geitenkaas roomkaas yoghurt kwark
	leite manteiga natas queijo iogurte requeijao crema parmesano parmesao parmezaanse mozarela`, ['milk'], 'vegetarian'],
	// peanuts
	['erdnuss erdnusse erdnussbutter erdnussmus erdnussol cacahuete cacahuetes cacahouete cacahouetes arachide arachides cacahuate cacahuates mani arachidi pinda pindas pindakaas amendoim amendoins', ['peanuts'], 'vegan'],
	// tree nuts
	[`nuss nusse mandel mandeln walnuss walnusse walnussol haselnuss haselnusse haselnussol cashewkerne cashewnusse pistazie pistazien pekannusse paranusse macadamianusse pinienkerne mandelmehl mandelmilch marzipan
	noix noisette noisettes amande amandes pistache pistaches pignon pignons cajou
	nuez nueces almendra almendras avellana avellanas pistacho pistachos anacardo anacardos pinones
	noce noci nocciola nocciole mandorla mandorle pistacchio pistacchi anacardi pinoli
	noot noten amandel amandelen walnoot walnoten hazelnoot hazelnoten cashewnoten pistachenoten pijnboompitten amandelmelk
	noz nozes amendoa amendoas avela avelas pistachio caju pinhoes`, ['nuts'], 'vegan'],
	// soy
	['soja sojabohnen sojamilch sojadrink soia sojamelk sojabonen', ['soy'], 'vegan'],
	['sojasauce sojasosse sojasaus', ['gluten', 'soy'], 'vegan'],
	// sesame, mustard, celery, lupin
	['sesam sesamol sesamsamen sesamzaad sesamo sesame', ['sesame'], 'vegan'],
	['senf senfkorner dijonsenf moutarde mostaza senape mosterd mostarda', ['mustard'], 'vegan'],
	['sellerie knollensellerie staudensellerie selleriestange celeri apio sedano selderij bleekselderij knolselderij aipo', ['celery'], 'vegan'],
	['lupine lupinen lupinenmehl lupins altramuz altramuces lupini tremoco tremocos', ['lupin'], 'vegan'],
	// sulphites
	['wein weisswein rotwein weinessig weissweinessig rotweinessig vin vino wijn wittewijn rodewijn vinho balsamico', ['sulphites'], 'vegan'],
	// fish
	[`fisch lachs lachsfilet raucherlachs thunfisch kabeljau forelle sardellen sardelle hering seelachs makrele fischsauce
	poisson saumon thon cabillaud truite anchois hareng maquereau
	pescado salmon atun bacalao trucha anchoa anchoas boquerones merluza caballa
	pesce salmone tonno merluzzo trota acciuga acciughe alici sgombro
	vis zalm zalmfilet tonijn kabeljauw forel ansjovis haring makreel vissaus
	peixe salmao atum bacalhau truta anchovas pescada cavala sardinha sardinhas`, ['fish'], 'pescatarian'],
	// crustaceans, molluscs
	['garnele garnelen krabben krebs hummer crevette crevettes crabe homard langoustines gamba gambas camaron camarones langostinos cangrejo gamberi gamberetti gambero granchio aragosta garnaal garnalen krab kreeft camarao camaroes caranguejo lagosta', ['crustaceans'], 'pescatarian'],
	['muschel muscheln miesmuscheln tintenfisch austern jakobsmuscheln moules huitres calamars poulpe palourdes mejillones mejillon almejas calamares pulpo ostras vieiras cozze vongole calamari polpo ostriche mosselen inktvis oesters mexilhoes ameijoas lulas polvo', ['molluscs'], 'pescatarian'],
	// meat
	[`fleisch hackfleisch rinderhackfleisch schweinefleisch rindfleisch rinderhack kalbfleisch lammfleisch putenfleisch hahnchen hahnchenbrust hahnchenfleisch hahnchenbrustfilet huhn huhnerbrust pute putenbrust ente gans speck schinken wurst bratwurst salami schweinefilet schweineschulter rinderfilet leber gelatine schmalz huhnerbruhe rinderbruhe fleischbruhe mett kassler
	viande boeuf porc veau agneau poulet dinde canard lardons jambon saucisse saucisses volaille lapin steak
	carne ternera cerdo pollo pavo cordero jamon beicon panceta salchicha salchichas pato conejo manteca tocino morcilla
	manzo maiale vitello agnello tacchino prosciutto salsiccia salsicce anatra coniglio strutto speck guanciale
	vlees gehakt rundergehakt rundvlees varkensvlees kalfsvlees lamsvlees kip kipfilet kipfilets kippenbouillon runderbouillon kalkoen spek spekjes ham worst rookworst eend konijn reuzel
	frango peru porco vaca vitela borrego toucinho presunto fiambre linguica chourico galinha coelho banha`, [], 'meat'],
	// honey
	['honig miel miele honing mel', [], 'vegetarian']
];

/** Folded word → what it contains. */
export const FOREIGN_WORDS = new Map<string, { allergens: Allergen[]; diet: Diet }>();
for (const [words, allergens, diet] of [...FOREIGN, ...MORE_FOREIGN])
	for (const w of list(fold(words))) {
		// A word two languages use for different things ("manteca") counts as both.
		const had = FOREIGN_WORDS.get(w);
		const rank: Diet[] = ['vegan', 'vegetarian', 'pescatarian', 'meat'];
		FOREIGN_WORDS.set(w, had
			? { allergens: [...new Set([...had.allergens, ...allergens])], diet: rank.indexOf(diet) > rank.indexOf(had.diet) ? diet : had.diet }
			: { allergens, diet });
	}

/** Folded words that say nothing against a food: plants, minerals, and how things are measured, cut or kept. */
export const SAFE_WORDS = new Set(list(fold(MORE_SAFE) + `
	onion onions shallot shallots scallion scallions leek leeks chive chives garlic ginger tomato tomatoes potato potatoes carrot carrots parsnip parsnips turnip turnips
	beet beets beetroot radish radishes daikon swede rutabaga yam yams cassava taro celtuce fennel asparagus artichoke artichokes aubergine zucchini courgette courgettes squash pumpkin
	cucumber cucumbers pepper peppers peppercorn peppercorns capsicum chili chilies chilli chillies chile chiles jalapeno jalapenos paprika cayenne chipotle broccoli cauliflower cabbage kale chard
	spinach lettuce rocket arugula watercress cress endive radicchio romaine greens salad collard sprouts brussels okra bok pak choy choi corn sweetcorn cornstarch cornflour cornmeal polenta grits hominy
	pea peas bean beans lentil lentils chickpea chickpeas garbanzo garbanzos mushroom mushrooms shiitake portobello cremini porcini seaweed nori kombu wakame bamboo vegetable vegetables veggie
	olive olives caper capers avocado avocados sauerkraut tamarind plantain plantains jackfruit rhubarb
	apple apples pear pears peach peaches plum plums prune prunes apricot apricots cherry cherries berry berries strawberry strawberries raspberry raspberries blueberry blueberries blackberry blackberries
	cranberry cranberries currant currants raisin raisins sultana sultanas grape grapes fig figs date dates melon watermelon mango mangoes pineapple papaya banana bananas orange oranges lemon lemons lime limes
	grapefruit clementine mandarin tangerine kiwi pomegranate persimmon guava lychee coconut coconuts fruit fruits juice zest peel
	rice basmati jasmine arborio risotto quinoa millet buckwheat amaranth sorghum teff tapioca arrowroot starch
	oil sunflower canola rapeseed avocado grapeseed safflower vinegar cider
	sugar caster icing granulated brown demerara muscovado molasses treacle syrup maple agave stevia jaggery
	salt sea kosher flaky water ice soda bicarbonate baking powder yeast cocoa vanilla pectin agar tartar xanthan gum gelling
	basil parsley cilantro coriander dill mint oregano thyme rosemary sage tarragon marjoram bay laurel lemongrass chervil sorrel lavender
	cumin turmeric cinnamon nutmeg clove cloves cardamom allspice anise aniseed star saffron sumac fenugreek caraway juniper mace annatto poppy chia flax flaxseed linseed hemp seed seeds herb herbs spice spices
	coffee tea espresso rum vodka gin brandy tequila aleppo kaffir makrut
	puree passata
	leaf leaves stalk stalks stick sticks bulb bulbs root roots head heads ear ears kernel kernels wedge wedges half halves quarter quarters piece pieces slice slices strip strips cube cubes chunk chunks floret florets sprig sprigs bunch bunches handful knob
	cup cups tablespoon tablespoons teaspoon teaspoons tbsp tsp tbs oz ounce ounces lb lbs pound pounds gram grams kg ml cl dl liter liters litre litres pint pints quart quarts pinch dash drop drops splash can cans tin tins jar jars bag bags pack packs packet packets package bottle bottles inch cm mm
	fresh freshly dried dry frozen canned tinned raw ripe unripe cooked uncooked boiled roasted toasted fried seared grilled smoked ground grated chopped minced crushed sliced diced peeled seeded deseeded pitted halved quartered cubed shredded julienned washed rinsed drained packed sifted melted softened chilled warm hot cold lukewarm boiling
	small medium large extra big baby young old new spring winter summer red green yellow white black purple golden dark light sweet bitter sour mild spicy hot plain natural pure heavy whipping double single dijon bell flakes organic wild unsalted salted unsweetened sweetened refined unrefined virgin toasted whole split long short thin thick thinly thickly finely coarsely coarse fine roughly lightly good quality free range all purpose self raising rising strong rolled cooking snap on firm soft crisp flat italian french greek thai indian chinese japanese mexican spanish english american persian dutch
	about approximately more less plus to taste for serving garnish garnishing drizzling frying greasing dusting topping optional needed as if desired divided separated separately the of a an and or in with without from into at on each per other your favourite favorite

	zwiebel zwiebeln fruhlingszwiebel fruhlingszwiebeln schalotte schalotten knoblauch knoblauchzehe knoblauchzehen ingwer tomate tomaten tomatenmark kirschtomaten kartoffel kartoffeln karotte karotten mohre mohren gurke gurken paprikapulver paprikaschote paprikaschoten zucchini kurbis lauch porree brokkoli blumenkohl kohl rotkohl weisskohl wirsing spinat salat rucola feldsalat spargel fenchel mais erbse erbsen bohne bohnen kidneybohnen linse linsen kichererbse kichererbsen pilze champignon champignons avocado oliven kapern
	apfel birne birnen banane bananen zitrone zitronen zitronensaft limette limetten orangen erdbeeren himbeeren heidelbeeren kirschen pflaumen trauben rosinen kokosmilch kokosnuss kokosraspeln kokosol
	reis reismilch reismehl maismehl maisstarke speisestarke starke ol olivenol sonnenblumenol rapsol pflanzenol essig apfelessig zucker rohrzucker puderzucker vanillezucker vanille vanilleschote salz meersalz pfeffer wasser backpulver natron hefe trockenhefe kakao zimt muskat muskatnuss kreuzkummel kurkuma nelken lorbeer lorbeerblatt lorbeerblatter
	petersilie basilikum schnittlauch dill thymian rosmarin salbei minze koriander majoran krauter chilischote chilischoten chiliflocken gemuse gemusebruhe
	frisch frische frischer frisches frischen getrocknet getrocknete getrockneter gehackt gehackte gehackter gewurfelt gerieben geriebene geriebener gemahlen gemahlene gemahlener saure saurer rot rote roter roten grun grune gruner grunen gelb gelbe gelber weiss weisse weisser schwarz schwarze schwarzer klein kleine kleiner gross grosse grosser etwas nach geschmack zum zur und oder mit fur el tl stuck prise bund dose dosen zehe zehen scheibe scheiben zweig zweige essloffel teeloffel tasse tassen gramm tk

	oignon oignons echalote echalotes ail gousse gousses gingembre tomates pomme pommes terre carotte carottes concombre poivron poivrons courge potiron poireau poireaux brocoli chou choux chou-fleur epinard epinards salade roquette asperge asperges fenouil petits pois haricot haricots lentille lentilles chiche chiches citron citrons vert verte verts vertes orange fraise fraises framboise framboises myrtilles cerises raisins cocotte avocat avocats
	riz maizena fecule huile vinaigre cidre sucre sel poivre eau levure chimique bicarbonate cacao vanille cannelle muscade persil basilic ciboulette thym romarin sauge menthe coriandre laurier estragon herbes legumes piment
	surgeles surgelee frais fraiche fraiches seche sechees hache hachee haches emince eminces rape rapee moulu rouge rouges jaune blanc blanche noir noire petit petite grand grande cuillere cuilleres soupe cafe pincee brin brins botte tranche tranches boite sachet de du des la le les d l et ou au aux un une en

	cebolla cebollas cebolleta ajo ajos diente dientes jengibre patata patatas papa papas zanahoria zanahorias pepino pepinos pimiento pimientos calabacin calabaza puerro puerros col coliflor espinaca espinacas lechuga esparragos hinojo maiz guisante guisantes judias frijoles alubias lenteja lentejas garbanzo champinon champinones setas aguacate aguacates aceitunas alcaparras
	manzana manzanas pera peras platano platanos limon limones lima naranja naranjas fresas frambuesas arandanos cerezas ciruelas uvas pasas coco pina
	arroz maicena aceite oliva girasol vinagre azucar sal pimienta agua levadura bicarbonato canela moscada perejil albahaca tomillo romero salvia menta cilantro oregano comino curcuma pimenton azafran verduras hierbas guindilla
	congelado congelados congelada congeladas fresco fresca frescos frescas seco seca picado picada picados rallado rallada molido molida rojo roja verde verdes amarillo blanco blanca negro negra pequeno grande cucharada cucharadas cucharadita cucharaditas taza tazas pizca manojo lata latas y o con al gusto del el los las para

	cipolla cipolle cipollotto scalogno aglio spicchio spicchi zenzero pomodoro pomodori pomodorini passata patate patate carota carote cetriolo peperone peperoni peperoncino zucchine zucchina zucca porro porri broccoli cavolo cavolfiore spinaci insalata lattuga asparagi finocchio piselli fagioli fagiolini lenticchie ceci funghi olive capperi
	mela mele pere limone limoni arancia arance fragole lamponi mirtilli ciliegie prugne uvetta cocco
	riso amido fecola olio oliva extravergine girasole aceto zucchero sale pepe acqua lievito cannella prezzemolo basilico timo rosmarino salvia alloro origano erba cipollina verdure
	surgelato surgelati fresca freschi secchi secco tritato tritata grattugiato macinato rosso rossa gialla bianco bianca nero nera cucchiaio cucchiai cucchiaino cucchiaini tazza pizzico mazzetto rametto barattolo di da e un qb

	ui uien lente-ui sjalot sjalotten knoflook teentje teentjes teen gember tomaat aardappel aardappelen aardappels wortel wortels winterpeen komkommer courgettes pompoen prei bloemkool kool spinazie sla andijvie asperges venkel doperwten erwten bonen linzen kikkererwten champignons paddenstoelen olijven kappertjes
	appel appels peer peren banaan bananen citroen citroenen citroensap limoen limoenen sinaasappel aardbeien frambozen bosbessen kersen pruimen rozijnen kokosmelk kokos
	rijst rijstmelk maizena zetmeel olie olijfolie zonnebloemolie azijn suiker basterdsuiker poedersuiker zout zeezout peper water bakpoeder gist kaneel nootmuskaat peterselie basilicum bieslook tijm rozemarijn salie munt koriander laurierblad komijn kurkuma kruiden groente groenten groentebouillon
	verse vers zure diepvries diepvrieserwten gedroogd gedroogde gehakte geraspte gemalen rode rood groene groen gele witte wit zwarte zwart kleine grote eetlepel eetlepels theelepel theelepels snufje takje bosje blik blikje naar smaak en of voor het een van

	cebola cebolas alho alhos dente dentes gengibre batata batatas cenoura cenouras pepino pimento pimentos abobora curgete couve brocolos couve-flor espinafres alface espargos funcho milho ervilhas feijao lentilhas grao grao-de-bico cogumelos abacate azeitonas alcaparras
	maca macas pera limao limoes laranja laranjas morangos framboesas mirtilos cerejas ameixas uvas passas
	arroz amido oleo azeite vinagre acucar pimenta agua fermento canela salsa coentros manjericao tomilho alecrim hortela louro oregaos cominhos acafrao legumes ervas
	picada picado ralado moida vermelho vermelha amarela branco branca preto preta pequena colher colheres cha sopa chavena pitada ramo do da dos das com
`));

/** Cuts and stocks: no news about a name that already says which animal it is, telling on their own ("ground round"). */
export const CUT_WORDS = new Set(list(fold(MORE_CUTS) + `
	lean boneless skinless skin bone trimmed tender round breast breasts thigh thighs leg legs wing wings drumstick drumsticks fillet fillets filet filets loin tenderloin shoulder
	chop chops rib ribs rump sirloin shank shanks neck cutlet cutlets tail tails belly king tiger stock broth cube
	blanc blancs filetto petto petti brodo pechuga pechugas caldo bouillon peito peitos lomo macinata macinato
`));

const IDEOGRAPHS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu;
const UNSPACED = new Set([...FOREIGN_WORDS.keys(), ...SAFE_WORDS, ...CUT_WORDS].filter((x) => x.search(IDEOGRAPHS) === 0));
const LONGEST = Math.max(...[...UNSPACED].map((x) => x.length));

/**
 * Put spaces between the words of Japanese and Chinese, which has none: at each place the longest word that's known,
 * so 牛蒡 is burdock and not beef. What isn't known stays together, a word that isn't recognised.
 */
export const spaced = (text: string) =>
	text.replace(IDEOGRAPHS, (run) => {
		let out = '';
		for (let at = 0; at < run.length; ) {
			let n = Math.min(LONGEST, run.length - at);
			while (n > 0 && !UNSPACED.has(run.slice(at, at + n))) n--;
			out += n ? ` ${run.slice(at, at + n)} ` : run[at];
			at += n || 1;
		}
		return out;
	});
