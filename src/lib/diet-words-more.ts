/**
 * The rest of diet-words.ts: Polish, Czech, Hungarian, Swedish, Danish, Norwegian, Ukrainian, Japanese and Chinese.
 * Written as they're spelled and folded when read. Polish, Czech and Ukrainian need the forms a recipe uses ("200 g
 * mąki"), so a food is there in several. The same rule goes as there: leave out what depends on the brand or the recipe
 * (kasza, bouillon, curry roux), and what means something else in another language: a word that isn't here only keeps a
 * recipe out of the filters, a wrong one lets it in.
 */
import type { Allergen, Diet } from './diet';

export const MORE_FOREIGN: [string, Allergen[], Diet][] = [
	// gluten
	[`mąka mąki mąkę pszenica pszenicy pszenna pszennej pszenny pszennego pszenne żyto żyta żytnia żytniej żytni żytniego jęczmień jęczmienia jęczmienna jęczmiennej orkisz orkiszu orkiszowa orkiszowej owies owsa owsiane owsianych chleb chleba bułka bułki bułek bułkę makaron makaronu makarony kluski klusek spaghetti kuskus kuskusu bulgur bulguru semolina semoliny manna manny piwo piwa herbatniki herbatników ciasto ciasta
	mouka mouky mouku pšenice pšeničná pšeničné pšeničný žito žita žitná žitné ječmen ječmene ječná ječné špalda špaldy špaldová špaldové oves ovsa ovesné ovesných ovesná chléb chleba strouhanka strouhanky strouhanku houska housky rohlík rohlíky rohlíků těstoviny těstovin nudle nudlí špagety špaget krupice krupici krupička krupičky kuskusu sušenky sušenek těsto těsta
	liszt lisztet finomliszt búzaliszt rétesliszt rozsliszt tönkölyliszt búza rozs zab zabpehely zabtej árpa árpagyöngy kenyér zsemle zsemlemorzsa kifli tészta spagetti cérnametélt búzadara gríz kuszkusz sör keksz  
	vete vetemjöl rågmjöl råg dinkelmjöl fullkornsmjöl korn kornmjöl havre havregryn havremjölk havredryck havregrädde bröd ströbröd knäckebröd pasta nudlar makaroner mannagryn kex smördeg filodeg folköl veteöl korngryn
	mel hvedemel hvede rugmel rug speltmel fuldkornsmel byg bygmel byggryn havremel havremælk havredrik brød rugbrød rasp nudler makaroni spaghettier semulje øl kiks butterdej filodej boller couscous
	hvetemel hvete speltmjøl sammalt bygg byggmel havremelk havredrikk griljermel makaroni semulegryn kjeks butterdeig filodeig lompe lomper lefse lefser
	борошно борошна пшениця пшениці пшеничне пшеничного житнє житнього ячмінь ячменю ячна перлова перлової овес вівса вівсяні вівсяних вівсяне хліб хліба хлібні сухарі сухарів булка булки булочка булочки макарони макаронів локшина локшини спагеті кускус кускусу булгур булгуру манка манки манна манної пиво пива печиво печива тісто тіста батон батона лаваш лавашу
	小麦粉 薄力粉 強力粉 中力粉 全粒粉 小麦 大麦 押し麦 もち麦 麦 ライ麦 オートミール オーツ麦 オーツミルク パン 食パン パン粉 フランスパン バゲット うどん そうめん 素麺 そば 蕎麦 中華麺 中華めん ラーメン 麺 パスタ スパゲッティ スパゲティ スパゲッティー マカロニ ペンネ クスクス 麩 お麩 ビール 餃子の皮 ギョウザの皮 ぎょうざの皮 春巻きの皮 春巻の皮 ワンタンの皮 シュウマイの皮 天ぷら粉 お好み焼き粉 セモリナ粉 パイシート パイ生地 ビスケット クラッカー ちくわぶ
	小麥 小麥粉 小麦面粉 大麥 燕麦 燕麥 燕麦片 燕麥片 麦片 麥片 燕麦奶 燕麥奶 黑麦 黑麥 面粉 麵粉 高筋面粉 高筋麵粉 中筋面粉 中筋麵粉 低筋面粉 低筋麵粉 高筋粉 中筋粉 低筋粉 全麦粉 全麥粉 全麦 全麥 面包 麵包 面包糠 麵包糠 麵包粉 面条 麵條 麵 挂面 掛麵 拉面 拉麵 烏龍麵 乌冬面 意大利面 意大利麵 義大利麵 通心粉 饺子皮 餃子皮 馄饨皮 餛飩皮 春卷皮 春捲皮 面筋 麵筋 烤麸 馒头 饅頭 油条 油條 啤酒 白酒 黄酒 黃酒 料酒 绍兴酒 紹興酒 花雕酒 陈醋 陳醋 香醋 黑醋 饼干 餅乾`, ['gluten'], 'vegan'],
	// eggs
	[`jajko jajka jajek jajkiem jaja żółtko żółtka żółtek białko białka białek majonez majonezu
	vejce vajec vejci vajíčko vajíčka vajíček žloutek žloutku žloutky žloutků bílek bílku bílky bílků majonéza majonézy
	tojás tojások tojást tojássárgája tojássárga tojásfehérje majonéz
	ägg äggula äggulor äggvita äggvitor majonnäs
	æg æggeblomme æggeblommer æggehvide æggehvider mayonnaise 
	egg eggeplomme eggeplommer eggehvite eggehviter majones
	яйце яйця яєць яйцями жовток жовтка жовтки жовтків білок білка білки білків майонез майонезу
	卵 玉子 たまご タマゴ 卵黄 卵白 全卵 溶き卵 溶きたまご とき卵 卵液 ゆで卵 うずらの卵 マヨネーズ 蛋 鸡蛋 雞蛋 鷄蛋 蛋黄 蛋黃 蛋清 蛋白 蛋液 全蛋 鸭蛋 鴨蛋 咸蛋 鹹蛋 皮蛋 鹌鹑蛋 鵪鶉蛋 蛋黄酱 蛋黃醬 美乃滋 沙拉酱 沙拉醬`, ['eggs'], 'vegetarian'],
	['鸡蛋面 雞蛋麵 蛋面 蛋麵 たまご麺', ['gluten', 'eggs'], 'vegetarian'],
	// milk
	[`mleko mleka mlekiem masło masła masłem śmietana śmietany śmietanę śmietanka śmietanki śmietankę ser sera sery serów serek serka twaróg twarogu jogurt jogurtu kefir kefiru maślanka maślanki parmezan parmezanu mozzarelli mascarpone feta fety ricotty mleczny mleczna mleczne
	mléko mléka mlékem máslo másla máslem smetana smetany smetanu sýr sýra sýry sýrů tvaroh tvarohu jogurtem podmáslí šlehačka šlehačky šlehačku eidam eidamu niva nivy hermelín hermelínu parmazán parmazánu parmezán mozzarella mozzarelly žervé lučina syrovátka
	tej tejet vaj vajat tejföl tejszín tejszínhab habtejszín főzőtejszín sajt sajtot trappista túró tehéntúró natúrjoghurt joghurt parmezán mozzarella író
	mjölk mellanmjölk lättmjölk standardmjölk smör grädde vispgrädde matlagningsgrädde gräddfil crème ost västerbottensost hushållsost färskost parmesanost fetaost getost ädelost mjukost filmjölk kvarg keso kesella mesost
	mælk letmælk sødmælk minimælk skummetmælk kærnemælk smør fløde piskefløde madlavningsfløde skyr cremefraiche parmesanost flødeost friskost gedeost blåskimmelost cheddarost hytteost tykmælk
	melk helmelk lettmelk skummetmelk kulturmelk kjernemelk fløte kremfløte matfløte rømme lettrømme seterrømme brunost hvitost kremost geitost kesam yoghurt meierismør norvegia jarlsberg
	молоко молока масло масла вершкове вершкового вершки вершків сметана сметани сметану сир сиру сири кисломолочний кисломолочного йогурт йогурту кефір кефіру маслянка маслянки ряжанка ряжанки пармезан пармезану моцарела моцарели бринза бринзи маскарпоне фета фети рікота рікоти
	牛乳 ミルク バター 無塩バター 有塩バター 生クリーム クリーム チーズ 粉チーズ ピザ用チーズ とろけるチーズ クリームチーズ パルメザンチーズ パルメザン モッツァレラ モッツァレラチーズ カッテージチーズ ヨーグルト プレーンヨーグルト 練乳 コンデンスミルク スキムミルク サワークリーム 脱脂粉乳 バターミルク ホイップクリーム
	牛奶 鲜奶 鮮奶 奶 奶粉 黄油 黃油 奶油 鲜奶油 鮮奶油 淡奶油 奶酪 乳酪 芝士 起司 起士 奶油奶酪 奶油乳酪 马苏里拉 馬蘇里拉 酸奶 酸奶油 优格 優格 优酪乳 優酪乳 炼乳 煉乳 炼奶 煉奶 淡奶`, ['milk'], 'vegetarian'],
	['牛油', ['milk'], 'meat'],
	// peanuts
	[`fistaszki fistaszków arašídy arašídů arašídové arašídový földimogyoró földimogyoróvaj amerikaimogyoró mogyoróvaj jordnöt jordnötter jordnötssmör jordnød jordnødder jordnøddesmør peanut peanøtt peanøtter peanøttsmør арахіс арахісу арахісова арахісової арахісове арахісове
	ピーナッツ ピーナツ ピーナッツバター ピーナツバター 落花生 花生 花生米 花生酱 花生醬 花生油 花生碎`, ['peanuts'], 'vegan'],
	// Hungarian "mogyoró" is a hazelnut, and a peanut in short.
	['mogyoró mogyorót', ['peanuts', 'nuts'], 'vegan'],
	// tree nuts
	[`orzech orzechy orzechów orzechowe orzechowy orzeszki orzeszków migdał migdały migdałów migdałowa migdałowej migdałowe pistacje pistacji nerkowce nerkowców kasztany kasztanów marcepan marcepanu
	ořech ořechy ořechů ořechové oříšky oříšků mandle mandlí mandlová mandlové kešu pistácie pistácií kaštany kaštanů
	dió diót diók mandula mandulát mandulaliszt mandulatej kesudió pisztácia fenyőmag pekándió törökmogyoró gesztenye gesztenyemassza marcipán
	nötter mandlar mandelmjöl mandelmjölk hasselnöt hasselnötter valnöt valnötter cashewnötter pistagenöt pistagenötter pistascher pekannötter paranötter pinjenötter mandelmassa kastanjer sötmandel
	nød nødder mandler mandelmælk hasselnød hasselnødder valnød valnødder cashewnødder pistacienødder pistacier pekannødder paranødder pinjekerner
	nøtt nøtter mandelmelk hasselnøtt hasselnøtter valnøtt valnøtter cashewnøtter pistasjnøtter pistasjenøtter pekannøtter pinjekjerner
	горіх горіхи горіхів фундук фундуку мигдаль мигдалю мигдалеве мигдалевого мигдальне кеш'ю кешю фісташки фісташок каштани каштанів марципан марципану
	くるみ クルミ 胡桃 アーモンド アーモンドプードル アーモンドパウダー アーモンドミルク スライスアーモンド カシューナッツ ピスタチオ ヘーゼルナッツ マカダミアナッツ ピーカンナッツ ペカンナッツ ミックスナッツ ナッツ 松の実 栗 甘栗
	核桃 核桃仁 杏仁 杏仁粉 杏仁奶 腰果 开心果 開心果 榛子 榛果 松子 松仁 坚果 堅果 夏威夷果 夏威夷豆 碧根果 板栗 栗子`, ['nuts'], 'vegan'],
	// soy
	[`soi sojowy sojowe sojowego sojowej sója sóji sójové sójový szója szójabab szójatej szójaszelet sojamjölk sojadryck sojabönor sojamælk sojadrik sojabønner soya soyamelk soyabønner соя сої соєве соєвого соєвий тофу
	豆腐 木綿豆腐 絹ごし豆腐 絹豆腐 高野豆腐 焼き豆腐 厚揚げ 油揚げ 油あげ おから きな粉 きなこ 大豆 枝豆 納豆 豆乳 無調整豆乳 湯葉 ゆば 味噌 みそ 白味噌 白みそ 赤味噌 赤みそ 合わせ味噌 合わせみそ
	嫩豆腐 老豆腐 北豆腐 南豆腐 冻豆腐 凍豆腐 油豆腐 豆腐皮 豆皮 腐竹 腐皮 豆干 豆腐干 香干 素鸡 素雞 豆浆 豆漿 豆奶 黄豆 黃豆 毛豆 黒豆 黑豆 青豆 大豆油 豆豉 腐乳`, ['soy'], 'vegan'],
	[`szójaszósz sojasås sojasovs sojasauce soyasaus soyasaks 醤油 しょうゆ しょう油 薄口しょうゆ 薄口醤油 濃口しょうゆ 濃口醤油 うすくちしょうゆ 酱油 醬油 生抽 老抽 豆瓣酱 豆瓣醬 郫县豆瓣酱 豆板醤 甜面酱 甜麵醬 甜麺醤 コチュジャン 照り焼きのたれ`, ['gluten', 'soy'], 'vegan'],
	// sesame, mustard, celery, lupin
	[`sezam sezamu sezamowy sezamowego sezamowe sezamowa sezamová sezamové sezamový szezám szezámmag szezámolaj sesamfrö sesamfrön sesamolja sesamfrø sesamolie sesamolje кунжут кунжуту кунжутна кунжутної кунжутне тахіні tahina
	ごま ゴマ 胡麻 白ごま 白ゴマ 黒ごま 黒ゴマ いりごま 炒りごま 白いりごま すりごま 白すりごま 練りごま ねりごま ごま油 ゴマ油 胡麻油 芝麻 白芝麻 黑芝麻 熟芝麻 芝麻油 芝麻酱 芝麻醬 香油 麻油 麻酱 麻醬`, ['sesame'], 'vegan'],
	[`musztarda musztardy musztardę gorczyca gorczycy hořčice hořčici hořčičné mustár mustármag mustárt senap dijonsenap sennep dijonsennep гірчиця гірчиці гірчицю マスタード 粒マスタード からし 練りがらし 和がらし 芥末 黄芥末 黃芥末 芥末酱`, ['mustard'], 'vegan'],
	[`seler selera selery selerów selerem celer celeru celerem zeller zellergumó zellerszár selleri rotselleri blekselleri stjälkselleri knoldselleri bladselleri stangselleri sellerirot селера селери селеру セロリ セロリー 芹菜 西芹 旱芹`, ['celery'], 'vegan'],
	['łubin łubinu lupina lupinfrø lupinmjöl люпин люпину', ['lupin'], 'vegan'],
	// sulphites
	[`wino wina winem víno vína vínem bor vörösbor fehérbor borecet vittvin rödvin rödvinsvinäger vitvinsvinäger hvidvin rødvin hvidvinseddike rødvinseddike hvitvin hvitvinseddik rødvinseddik вино вина вином
	ワイン 赤ワイン 白ワイン シャンパン スパークリングワイン バルサミコ酢 みりん 本みりん 味醂 ワインビネガー 白ワインビネガー 赤ワインビネガー 葡萄酒 红酒 紅酒 红葡萄酒 紅葡萄酒 白葡萄酒 干白 干红`, ['sulphites'], 'vegan'],
	// fish
	[`ryba ryby ryb rybę rybny łosoś łososia tuńczyk tuńczyka dorsz dorsza śledź śledzie śledzi makrela makreli pstrąg pstrąga karp karpia sardynki sardynek mintaj mintaja anchovies
	rybí losos lososa tuňák tuňáka treska tresky tresku kapr kapra pstruh pstruha sleď sardinky sardinek ančovičky ančoviček makrely
	hal halfilé halat lazac lazacfilé tonhal ponty hering tőkehal harcsa pisztráng szardínia szardella makréla
	fisk lax laxfilé torsk torskfilé tonfisk sill strömming makrill sardiner sardeller ansjovis kolja sej rödspätta gös abborre röding löjrom fisksås
	laks laksefilet torskefilet tun tunfisk makrel sild ansjoser ansjos rødspætte ørred kuller fiskesauce
	laksefilet røkelaks røykelaks makrell ørret kveite hyse steinbit fiskesaus fiskekaker
	риба риби рибу рибне лосось лосося сьомга сьомги тунець тунця тріска тріски хек хека оселедець оселедця скумбрія скумбрії короп коропа сардини сардин анчоуси анчоусів форель форелі
	魚 鮭 生鮭 塩鮭 サーモン スモークサーモン ツナ ツナ缶 まぐろ マグロ さば サバ 鯖 サバ缶 いわし イワシ さんま サンマ 秋刀魚 ぶり ブリ 鰤 たら タラ 鱈 鯛 アジ 鯵 かつお カツオ 鰹 かつお節 カツオ節 鰹節 かつおぶし 削り節 だし だし汁 出汁 出し汁 だしの素 和風だし 顆粒だし 和風だしの素 ほんだし しらす じゃこ ちりめんじゃこ 煮干し アンチョビ ナンプラー ニョクマム いくら イクラ たらこ 明太子 辛子明太子 うなぎ ウナギ さつま揚げ
	鱼 三文鱼 三文魚 鲑鱼 鮭魚 金枪鱼 鮪魚 吞拿鱼 吞拿魚 鳕鱼 鱈魚 鲈鱼 鱸魚 鲫鱼 鯽魚 草鱼 草魚 带鱼 帶魚 沙丁鱼 沙丁魚 鳗鱼 鰻魚 龙利鱼 龍利魚 鲷鱼 鯛魚 鱼露 魚露 鱼片 魚片 鱼丸 魚丸 柴鱼 柴魚 柴魚片 鱼豆腐`, ['fish'], 'pescatarian'],
	['ちくわ 竹輪 かまぼこ 蒲鉾 カニカマ かに風味かまぼこ はんぺん', ['fish', 'eggs', 'gluten'], 'pescatarian'],
	['めんつゆ 麺つゆ 麺汁 白だし ポン酢 ぽん酢 ポン酢しょうゆ', ['gluten', 'soy', 'fish'], 'pescatarian'],
	// crustaceans, molluscs
	[`krewetki krewetek krewetka krab kraba kraby homar homara raki raków krevety krevet kreveta krabí humr humra raky raků rák garnéla garnélarák homár languszta räka räkor krabba krabbor kräfta kräftor kräftstjärtar hummer havskräfta havskräftor
	rejer reje krabbe krabbekød krebs krebsehaler jomfruhummer reker reke krabber kreps krepsehaler sjøkreps креветки креветок краб краба краби крабові раки раків омар
	えび エビ 海老 むきえび むきエビ むき海老 桜えび 桜エビ 干しえび 干しエビ ブラックタイガー かに カニ 蟹 カニ缶 ロブスター 虾 蝦 虾仁 蝦仁 鲜虾仁 鮮蝦仁 虾皮 蝦皮 虾米 蝦米 鲜虾 鮮蝦 大虾 大蝦 明虾 明蝦 基围虾 海米 龙虾 龍蝦 小龙虾 小龍蝦 螃蟹 大闸蟹 蟹肉`, ['crustaceans'], 'pescatarian'],
	[`małże małży kalmary kalmarów ośmiornica ośmiornicy ostrygi ostryg slávky slávek mušle mušlí chobotnice olihně olihní ústřice hřebenatky kalamáry kagyló feketekagyló tintahal polip osztriga
	musslor blåmusslor pilgrimsmusslor bläckfisk ostron muslinger blåmuslinger kammuslinger blæksprutte blæksprutter østers skjell blåskjell kamskjell blekksprut мідії мідій кальмар кальмари кальмарів восьминіг восьминога устриці устриць гребінці
	いか イカ たこ タコ あさり アサリ しじみ シジミ はまぐり ハマグリ ほたて ホタテ 帆立 帆立貝 貝柱 かき カキ 牡蠣 ムール貝 オイスターソース オイスター 蛤蜊 花蛤 蛤 蛏子 蟶子 扇贝 扇貝 干贝 干貝 鲍鱼 鮑魚 鱿鱼 魷魚 墨鱼 墨魚 章鱼 章魚 八爪鱼 青口 淡菜 生蚝 生蠔 牡蛎 牡蠣 蚝 蠔 贝 貝`, ['molluscs'], 'pescatarian'],
	['蚝油 蠔油', ['molluscs', 'gluten', 'soy'], 'pescatarian'],
	// meat
	[`mięso mięsa mięsem mięsny mielonego wołowina wołowiny wołowe wołowego wołowy wołowa wieprzowina wieprzowiny wieprzowe wieprzowego wieprzowy wieprzowa cielęcina cielęciny jagnięcina jagnięciny baranina baraniny kurczak kurczaka kurczakiem kurczęcy kura drobiowy drobiowe indyk indyka kaczka kaczki gęś gęsi królik królika boczek boczku boczkiem szynka szynki szynkę kiełbasa kiełbasy kiełbasę kiełbas parówki parówek smalec smalcu słonina słoniny wątróbka wątróbki żelatyna żelatyny karkówka karkówki schab schabu rosół rosołu kabanosy
	maso hovězí hovězího vepřové vepřového vepřová telecí telecího jehněčí jehněčího kuře kuřete kuřecí kuřecího krůta krůty krůtí krůtího kachna kachny kachní husa husy husí králík králíka králičí slanina slaniny slaninu šunka šunky šunku klobása klobásy klobásu klobás párek párky párků salám salámu salámy sádlo sádla játra jater želatina želatiny špek špeku bůček bůčku krkovice krkovici panenka
	hús húst marhahús marha marhalábszár sertéshús sertés sertéscomb sertéskaraj csirke csirkemell csirkemellfilé csirkecomb csirkehús csirkeszárny csirkemáj pulyka pulykamell pulykahús kacsa kacsamell kacsacomb liba libacomb bárány bárányhús borjú borjúhús nyúl nyúlhús szalonna sonka kolbász virsli zsír sertészsír disznózsír libazsír máj zselatin tarja tepertő darálthús
	kött köttfärs nötkött nötfärs fläsk fläskkött fläskfilé fläskfärs sidfläsk högrev kalvkött kalvfärs lammkött lammfärs lammfilé lamm kyckling kycklingfilé kycklingfiléer kycklingbröst kycklingfärs kycklinglår kycklinglårfilé kycklingbuljong köttbuljong kalkon kalkonfilé anka gås bacon skinka korv falukorv prinskorv salsiccia leverpastej ister gelatin gelatinblad köttbullar renskav älgkött älgfärs viltkött
	kød oksekød hakkekød svinekød kalvekød lammekød svinefars kylling kyllingebryst kyllingebrystfilet kyllingefilet kyllingelår kyllingekød kalkun kalkunbryst andebryst andelår andesteg gås skinke pølse pølser medister lever leverpostej flæsk flæskesteg svinemørbrad oksebouillon hønsebouillon kyllingebouillon husblas gelatine kødboller fedt svinefedt andefedt oksefilet høns
	kjøtt kjøttdeig storfekjøtt oksekjøtt svinekjøtt svinefilet lammekjøtt fårekjøtt kalvekjøtt karbonadedeig kyllingfilet kyllingbryst kyllinglår kyllingkjøtt kyllingbuljong kjøttbuljong kalkunfilet spekeskinke smult ribbe pinnekjøtt elgkjøtt reinsdyrkjøtt viltkjøtt kjøttboller
	м'ясо м'яса м'ясний фарш фаршу яловичина яловичини яловичий свинина свинини свинячий свиняча телятина телятини баранина баранини курка курки курку куряче курячого куряча курячої курячі курятина курятини індичка індички індиче качка качки гуска гуски кролик кролика бекон бекону сало сала шинка шинки шинку ковбаса ковбаси ковбасу сосиски сосисок смалець смальцю печінка печінки желатин желатину ребра ребер
	肉 牛 牛肉 牛すじ 牛すじ肉 豚 豚肉 豚バラ 豚バラ肉 豚こま 豚こま切れ肉 鶏 鶏肉 とり肉 鳥肉 鶏ガラ 鶏がら 鶏ガラスープの素 鶏がらスープの素 ひき肉 挽き肉 挽肉 合いびき肉 合い挽き肉 合挽き肉 ミンチ ビーフ ポーク チキン ラム ラム肉 マトン 鴨 鴨肉 ささみ ササミ 手羽元 手羽先 手羽中 レバー ハム 生ハム ベーコン ソーセージ パンチェッタ プロシュート 生ソーセージ ウインナー ウィンナー サラミ チャーシュー 焼き豚 コンビーフ ラード 牛脂 ゼラチン 粉ゼラチン 板ゼラチン
	牛腩 牛腱 牛排 牛筋 牛骨 猪 豬 猪肉 豬肉 猪油 豬油 猪蹄 豬蹄 猪肝 豬肝 猪骨 豬骨 五花肉 五花 里脊 里脊肉 里肌肉 排骨 肋排 肉末 肉馅 肉餡 肉片 肉丝 肉絲 绞肉 絞肉 瘦肉 羊 羊肉 羊排 鸡 雞 鷄 鸡肉 雞肉 鸡胸肉 雞胸肉 鸡腿 雞腿 鸡腿肉 雞腿肉 鸡翅 雞翅 鸡精 雞精 鸡粉 雞粉 鸡汤 雞湯 鸡高汤 雞高湯 鸭 鴨 鸭肉 鹅 鵝 火腿 腊肉 臘肉 腊肠 臘腸 香肠 香腸 培根 午餐肉 叉烧 叉燒 肉松 肉鬆 吉利丁 吉利丁片 明胶 明膠 鱼胶粉`, [], 'meat'],
	// honey
	[`miód miodu miodem med medu medem méz mézet honung akaciehonung honning flydende мед меду はちみつ ハチミツ 蜂蜜 蜜蜂蜜`, [], 'vegetarian']
];

/** Several words that are one thing, between word ends in any script. */
export const MORE_PHRASES: [string, string][] = [
	// Nuts and milks that aren't, and plants in their milks and butters.
	['gałk[aięą] muszkatołow[aeją]+|musk[aá]tov(?:ý|ého) oř[ií]š(?:ek|ku)|muškátov(?:ý|ého) oříš(?:ek|ku)|мускатн(?:ий|ого) горіх[ау]?', 'nutmeg'],
	['(?:mlek[oa]|mleczk[oa]) kokosowe(?:go)?|kokosov(?:é|ého) mlék[oa]|кокосов(?:е|ого) молок[оа]|кокосов(?:і|их) верш(?:ки|ків)', 'coconut'],
	['mlek[oa] migdałowe(?:go)?|mandlov(?:é|ého) mlék[oa]|мигдалев(?:е|ого) молок[оа]|мигдальн(?:е|ого) молок[оа]', 'almond'],
	['mlek[oa] sojowe(?:go)?|sójov(?:é|ého) mlék[oa]|соєв(?:е|ого) молок[оа]', 'soy'],
	['mlek[oa] owsiane(?:go)?|ovesn(?:é|ého) mlék[oa]|вівсян(?:е|ого) молок[оа]', 'hafer'],
	['mlek[oa] ryżowe(?:go)?|rýžov(?:é|ého) mlék[oa]|рисов(?:е|ого) молок[оа]', 'rice'],
	['orzech(?:y|ów)? ziemn(?:e|y|ych)|orzeszk(?:i|ów) ziemn(?:e|ych)|masł[oa] orzechowe(?:go)?|bursk(?:é|ých) oříš(?:ky|ků)|(?:arašídov|ořechov)(?:é|ého) másl[oa]|арахісов(?:е|ого) масл[оа]|арахісов(?:а|ої) паст[аи]', 'peanut'],
	['olej(?:u)? sojow(?:y|ego)', 'soy'],
	// "Масло" is butter; with a plant before it, its oil.
	['(?:оливков|соняшников|кокосов|рослинн)(?:е|ого) масл[оа]', 'oil'],
	['sosu? sojow(?:y|ego)|sójov(?:á|é|ou) omáčk(?:a|y|u)|соєв(?:ий|ого) соусу?', 'sojasauce'],
	['томатн(?:а|ої|у) паст(?:а|и|у)', 'tomato'],
	// Peel, not the Polish hen.
	['(?:citronov|pomerančov|limetkov)\\p{L}* kůr[ayu]', 'peel'],
	// Flours without gluten.
	['mąk[aięą] (?:ziemniaczan|kukurydzian|ryżow|gryczan|jaglan)[aeją]+|(?:kukuřičn|rýžov|pohankov|bramborov)(?:á|é|ou) mouk[ayu]|(?:кукурудзян|рисов|гречан)(?:е|ого) борошн[оа]', 'starch'],
	['bez glutenu|glutenfri(?:tt|a|e)?|gluténmentes|безглютенов(?:е|ий|а|ого|ої)', 'substitute'],
	['bulion(?:u)? warzywn(?:y|ego)|zeleninov(?:ý|ého) vývaru?|овочев(?:ий|ого) бульйону?', 'vegetable'],
	// "Mielone" is minced meat, "mielony pieprz" ground pepper.
	['mielone(?=\\s*$)', 'mielonego'],
	['kasz[aęy] (?:gryczan|jaglan|kukurydzian)[aeją]+', 'buckwheat'],
	['kasz[aęy] (?:mann|jęczmienn|pęczak)[aeją]*', 'manna'],
	// "Med" is honey in Czech and "with" in Danish, Norwegian and Swedish, where words stand on both sides of it.
	['(?<=\\p{L} )med(?= \\p{L})', ' '],
	// On its own, "and" is a duck in Danish and Norwegian; so is a whole one.
	['(?<=^[\\s\\p{N}.,/]*(?:(?:hel|stk|kg|g) )?)and(?=\\s*$)', 'ente']
];

/** Plants, minerals, and how things are measured, cut or kept, as in SAFE_WORDS. */
export const MORE_SAFE =`
	cebula háztartási leveles pasteuriserede røget cebuli cebulę cebule czosnek czosnku ząbek ząbki ząbków por pora marchew marchewka marchewki marchewek marchwi ziemniak ziemniaki ziemniaków pomidor pomidory pomidorów pomidora pomidorki pomidorków pomidorowy koncentrat koncentratu przecier przecieru ogórek ogórka ogórki ogórków papryka papryki paprykę kapusta kapusty kalafior kalafiora brokuł brokuły brokułów szpinak szpinaku sałata sałaty rukola rukoli cukinia cukinii bakłażan bakłażana dynia dyni burak buraki buraków rzodkiewka rzodkiewki groszek groszku groch grochu fasola fasoli fasolka fasolki soczewica soczewicy ciecierzyca ciecierzycy kukurydza kukurydzy pieczarki pieczarek grzyby grzybów szparagi szparagów oliwki oliwek kapary kaparów awokado szczypiorek szczypiorku pietruszka pietruszki koperek koperku koper kopru bazylia bazylii oregano tymianek tymianku rozmaryn rozmarynu majeranek majeranku mięta mięty kolendra kolendry szałwia szałwii liść liście liści laurowy laurowe laurowych ziele angielskie angielskiego
	jabłko jabłka jabłek gruszka gruszki banan banany bananów cytryna cytryny cytryn limonka limonki pomarańcza pomarańczy truskawki truskawek maliny malin borówki borówek jagody jagód wiśnie wiśni śliwki śliwek rodzynki rodzynek żurawina żurawiny daktyle daktyli sok soku skórka skórki
	ryż ryżu ryżowy ryżowa cukier cukru puder pudru trzcinowy wanilia wanilii wanilinowy wanilinowego waniliowy waniliowego sól soli pieprz pieprzu woda wody olej oleju oliwa oliwy rzepakowy rzepakowego słonecznikowy słonecznikowego kokosowy kokosowego kokosowe wiórki wiórków ocet octu drożdże drożdży proszek proszku pieczenia soda sody oczyszczona oczyszczonej skrobia skrobi ziemniaczana ziemniaczanej kakao cynamon cynamonu imbir imbiru kurkuma kurkumy kmin kminu kminek kminku goździki goździków kardamon kardamonu chili ostra słodka słodkiej słodki wędzona wędzonej gryczana mak maku
	świeży świeża świeżo włoskie włoskich laskowe laskowych nerkowca świeże świeżego świeżej świeżych suszony suszona suszone suszonego suszonej suszonych mrożony mrożone mrożonych mielony mielona mielonej starty starta startego posiekany posiekana posiekane posiekanej posiekanego pokrojony pokrojona pokrojone czerwony czerwona czerwonej czerwone zielony zielona zielonej zielone żółty żółta żółtej biały biała białej białego białe czarny czarna czarnego czarnej mały mała małe duży duża duże dużych drobny drobnego średnia średnie gotowany gotowane gotowanego kwaśna kwaśnej tłusta tłuste tarta tartej typ typu extra klarowane klarowanego miękkie miękkiego zimne zimnego ciepłe ciepłego ciepłej zimnej gorącej szklanka szklanki szklanek łyżka łyżki łyżek łyżeczka łyżeczki łyżeczek szczypta szczypty puszka puszki pęczek pęczka opakowanie opakowania kostka kostki sztuka sztuki plaster plastry plastrów garść garści gałązka gałązki szt i z ze do na lub albo w smaku smażenia posypania dekoracji około oraz     

	cibule cibuli cibuľa česnek česneku stroužek stroužky stroužků pórek pórku mrkev mrkve brambory brambor brambora rajče rajčata rajčat rajčatový protlak protlaku okurka okurky okurek paprika papriky zelí květák květáku brokolice špenát špenátu salát salátu cuketa cukety lilek lilku dýně řepa řepy ředkvičky hrášek hrášku hrách hrachu fazole fazolí fazolky čočka čočky cizrna cizrny kukuřice žampiony žampionů houby hub chřest chřestu olivy oliv kapary kapar avokádo avokáda pažitka pažitky petržel petržele petrželka petrželky kopr bazalka bazalky tymián tymiánu rozmarýn rozmarýnu majoránka majoránky máta máty koriandr koriandru bobkový list listy nové koření
	jablko jablka jablek hruška hrušky banán banány banánů citron citronu citronová citronové šťáva šťávy limetka limetky pomeranč pomeranče jahody jahod maliny malin borůvky borůvek třešně třešní višně višní švestky švestek rozinky rozinek datle kokos kokosu
	rýže cukr cukru moučkový moučkového krystal krupicový vanilkový vanilkového sůl soli pepř pepře voda vody olej oleje olivový olivového řepkový řepkového slunečnicový slunečnicového kokosový ocet octa droždí prášek prášku pečiva jedlá jedlé sody škrob škrobu kukuřičný bramborový skořice zázvor zázvoru kurkuma kmín kmínu římský římského hřebíček hřebíčku kardamom muškát mák máku mletý mletá mleté mletého
	čerstvý čerstvá čerstvé čerstvého sušený sušená sušené sušeného mražený mražené mražená strouhaný strouhaná strouhané strouhaného nakrájený nakrájená nakrájené nasekaná nasekané červený červená červené zelený zelená zelené žlutá žluté bílý bílá bílé bílého černý černá černé malý malá malé velký velká velké střední hladká hladké hrubá hrubé polohrubá polohrubé sladká sladké uzená uzené tučná zakysaná zakysané kysaná měkký měkké studené teplé vlažné vlažného horké lžíce lžíci lžic lžička lžičky lžičku hrnek hrnku hrnky špetka špetku plechovka plechovky svazek kousek kousky plátky plátek balíček konzerva ks pl čl nebo podle chuti dle asi trochu trocha na v s se ve po plnotučné polotučné polotučného vlašské vlašských lískové lískových řapíkatý řapíkatého smažení

	hagyma vöröshagyma lilahagyma újhagyma póréhagyma fokhagyma gerezd krumpli burgonya répa sárgarépa fehérrépa petrezselyemgyökér paprika pirospaprika fűszerpaprika kaliforniai paradicsom paradicsompüré paradicsomkonzerv koktélparadicsom uborka káposzta savanyú karfiol brokkoli spenót saláta fejes rukkola cukkini padlizsán tök sütőtök cékla retek bab vörösbab zöldbab lencse csicseriborsó borsó zöldborsó kukorica gomba csiperkegomba csiperke spárga olívabogyó kapribogyó avokádó petrezselyem kapor bazsalikom kakukkfű rozmaring majoránna oregánó menta koriander babérlevél snidling metélőhagyma zsálya tárkony
	alma körte banán citrom citromlé citromhéj lime narancs narancslé eper málna áfonya cseresznye meggy szilva barack sárgabarack őszibarack szőlő mazsola datolya kókusz kókusztej kókuszreszelék kókuszolaj
	rizs rizsliszt rizstej kukoricaliszt kukoricakeményítő burgonyakeményítő étkezési keményítő cukor kristálycukor porcukor nádcukor barnacukor vaníliáscukor vanília vaníliás só bors fekete fehér víz olaj olívaolaj napraforgóolaj repceolaj étolaj ecet almaecet balzsamecet sütőpor szódabikarbóna élesztő szárított kakaópor kakaó fahéj gyömbér kurkuma kömény őrölt szerecsendió szegfűszeg kardamom chili csípős mák napraforgómag tökmag lenmag chiamag zöldségalaplé zöldség hajdina köles
	friss fagyasztott darált reszelt apróra vágott aprított szeletelt kockázott főtt füstölt sovány zsíros zsírszegény laktózmentes piros zöld sárga barna lila nagy kis közepes kicsi puha hideg meleg langyos forró evőkanál ek teáskanál tk kávéskanál bögre csésze csipet csipetnyi csomag cs doboz konzerv db fej szál csokor szelet dkg deka ízlés szerint és a az vagy kevés egy fél negyed sütéshez  

	lök gul gula gullök rödlök vitlök vitlöksklyfta vitlöksklyftor klyfta klyftor purjolök salladslök schalottenlök potatis potatisar potatismjöl morot morötter tomat tomater krossade körsbärstomater tomatpuré gurka paprika kål vitkål rödkål grönkål blomkål brysselkål broccoli spenat sallad ruccola rucola squash zucchini aubergine pumpa rödbeta rödbetor palsternacka kålrot rädisor ärtor ärter bönor haricots kikärtor kikärter linser majs svamp champinjoner kantareller karljohansvamp sparris oliver kapris avokado gräslök persilja dill basilika timjan rosmarin mynta koriander oregano dragon salvia lagerblad
	äpple äpplen päron banan bananer citron citroner citronsaft citronjuice lime limejuice apelsin apelsiner jordgubbar hallon blåbär lingon körsbär plommon russin dadlar kokos kokosmjölk kokosflingor rabarber
	ris rismjölk rismjöl risnudlar jasminris basmatiris socker strösocker florsocker råsocker farinsocker pärlsocker vaniljsocker vanilj vaniljstång salt flingsalt havssalt peppar svartpeppar vitpeppar kryddpeppar vatten olja olivolja rapsolja solrosolja kokosolja matolja äppelcidervinäger ättika ättiksprit jäst torrjäst bakpulver bikarbonat majsstärkelse maizena kakao kakaopulver kanel ingefära gurkmeja kummin spiskummin kardemumma muskot muskotnöt nejlika nejlikor saffran chilipulver chiliflakes paprikapulver sirap solroskärnor pumpakärnor linfrön chiafrön vallmofrön grönsaker grönsaksbuljong bovete hirs
	färsk färska färskt torkad torkade torkat fryst frysta hackad hackade hackat finhackad finhackade riven rivet rivna strimlad skivad skivade tärnad malen malda mald kokt kokta rökt röd röda rött grön gröna grönt gult vit vita vitt svart svarta liten litet stor stora stort små smält rumsvarmt kallt kall varmt ljummet mjukt msk tsk krm nypa näve kruka knippe burk burkar förp paket st bit bitar skiva skivor kvist kvistar och eller utan i på till efter smak ca cirka ev valfri stekning garnering   

	løg rødløg hvidløg fed forårsløg skalotteløg porre porrer kartoffel kartofler kartoffelmel gulerod gulerødder tomat tomater flåede hakkede cherrytomater tomatpuré agurk peberfrugt peberfrugter kål hvidkål rødkål grønkål spidskål blomkål rosenkål salat icebergsalat aubergine rødbede rødbeder pastinak knold græskar hokkaido radiser ærter bønner kidneybønner kikærter majs svampe champignoner kantareller asparges oliven kapers purløg persille basilikum timian rosmarin mynte laurbærblad laurbærblade salvie karse
	æble æbler pære pærer banan bananer citroner citronsaft limesaft appelsin appelsiner jordbær hindbær blåbær tranebær kirsebær blommer rosiner dadler kokosmælk kokosmel
	grødris risnudler rismel rismælk sukker rørsukker flormelis vaniljesukker vaniljestang vanilje groft peber hvid sort vand olie olivenolie rapsolie solsikkeolie eddike æbleeddike lagereddike gær tørgær bagepulver natron maizena majsstivelse majsmel kanel ingefær gurkemeje spidskommen kommen kardemomme muskatnød nelliker nellike safran chilipulver sirup solsikkekerner græskarkerner hørfrø chiafrø birkes grøntsager grøntsagsbouillon boghvede hirse
	friskhakket friskkværnet frisk friske tørret tørrede frossen frosne frosset hakket hakkede finthakket revet revne skiveskåret malet stødt kogt kogte rød røde rødt grøn grønne grønt hvide hvidt sorte lille store stor små smeltet blødt koldt varmt lunkent spsk knivspids nip håndfuld bundt dåse dåser pakke pk stk skive skiver kvist kviste eller uden til efter ca lidt evt stegning pynt 

	løk rødløk hvitløk hvitløksfedd hvitløksbåt båt båter vårløk sjalottløk purre purreløk potet poteter potetmel gulrot gulrøtter hermetiske tomatpure paprika kålrot hodekål rosenkål sellerikål brokkoli spinat ruccola gresskar rødbete rødbeter pastinakk reddik erter bønner kikerter mais maismel maisenna sopp sjampinjong kantarell aspargesbønner oliven gressløk bladpersille timian mynte laurbærblad estragon
	eple epler sitron sitroner sitronsaft limesaft appelsiner jordbær bringebær tyttebær plommer rosiner dadler kokosmelk kokosmasse
	ris risnudler rismel rismelk melis vaniljesukker havsalt pepper vann olje olivenolje rapsolje solsikkeolje eddik epleeddik gjær tørrgjær bakepulver natron maisstivelse kanel ingefær gurkemeie spisskummen karve kardemomme muskatnøtt nellik safran solsikkekjerner gresskarkjerner linfrø chiafrø valmuefrø grønnsaker grønnsaksbuljong bokhvete
	fersk ferske tørket tørkede fryste hakket finhakket revet malt kvernet nykvernet kokte rød hvit hvite svart store liten smeltet mykt kaldt varm kald ss ts klype neve bunt boks bokser pakke stk skiver kvister og etter smak litt steking pynt

	цибуля цибулі цибулю цибулина цибулини часник часнику зубчик зубчики зубчиків порей картопля картоплі картоплини морква моркви моркву морквина помідор помідори помідорів томат томати томатів томатна томатної огірок огірка огірки огірків перець перцю болгарський болгарського капуста капусти броколі шпинат шпинату салат салату рукола руколи кабачок кабачка кабачки баклажан баклажана баклажани гарбуз гарбуза буряк буряка буряки редис горох гороху горошок горошку квасоля квасолі сочевиця сочевиці нут нуту кукурудза кукурудзи кукурудзяний гриби грибів печериці печериць шампіньйони шампіньйонів спаржа спаржі оливки оливок маслини маслин каперси каперсів авокадо петрушка петрушки кріп кропу базилік базиліку чебрець чебрецю розмарин розмарину м'ята м'яти кінза кінзи коріандр коріандру орегано лавровий лаврового лист листя зелень зелені
	яблуко яблука яблук груша груші банан банани бананів лимон лимона лимонний лимонного лайм лайма апельсин апельсина полуниця полуниці малина малини чорниця чорниці вишня вишні слива сливи родзинки родзинок фініки фініків кокос кокосова кокосової стружка стружки сік соку цедра цедри
	рис рису цукор цукру цукрова пудра пудри ванільний ванільного ваніль ванілі сіль солі вода води олія олії оливкова оливкової соняшникова соняшникової рослинна рослинної оцет оцту дріжджі дріжджів сухі сухих розпушувач розпушувача сода соди крохмаль крохмалю кукурудзяного картопляний картопляного какао кориця кориці імбир імбиру куркума куркуми кмин кмину кардамон кардамону гвоздика гвоздики мускатний мак маку паприка паприки гречка гречки пшоно пшона насіння соняшнику льону чіа овочі овочів
	свіжий свіжа волоські волоських волоський грецькі грецьких лісові лісових свіже свіжого свіжої свіжих сушений сушена сушене сушеного сушеної заморожені заморожених заморожена мелений мелена мелене меленого меленої тертий терте тертого подрібнений подрібнена нарізаний нарізана червоний червона червоної червоне зелений зелена зеленої жовтий жовта білий біла білого білої чорний чорна чорного чорної малий велика великий велике великі середня середній м'яке холодна холодної тепла теплої гаряча гарячої варене варені солодка солодкий гострий кисла морська морської склянка склянки склянок столова столові столових чайна чайні чайних ложка ложки ложок щіпка щіпки банка банки пучок пучка штука штуки шт гілочка гілочки головка скибка скибки пачка пачки кг г мл л ст ч за смаком смаку або та і й з зі до для на по трохи жирність жирності      

	玉ねぎ 玉葱 そら豆 空豆 グラム キログラム ミリリットル リットル タラゴン パンプキン バターナッツ バターナッツかぼちゃ フライパン タピオカ タピオカ粉 たまねぎ タマネギ 新玉ねぎ 紫玉ねぎ 赤玉ねぎ 長ねぎ 長ネギ 長葱 青ねぎ 青ネギ 万能ねぎ 小ねぎ 細ねぎ 白ねぎ ねぎ ネギ 葱 にんにく ニンニク 大蒜 しょうが ショウガ 生姜 生しょうが おろししょうが おろしにんにく にんじん ニンジン 人参 じゃがいも ジャガイモ じゃが芋 さつまいも サツマイモ さつま芋 里芋 長芋 山芋 こんにゃく しらたき 糸こんにゃく トマト ミニトマト プチトマト トマト缶 カットトマト ホールトマト トマトピューレ トマトペースト きゅうり キュウリ 胡瓜 ピーマン パプリカ 赤パプリカ 黄パプリカ キャベツ 白菜 レタス サニーレタス ほうれん草 ほうれんそう 小松菜 水菜 春菊 チンゲン菜 青梗菜 ニラ にら ブロッコリー カリフラワー なす ナス 茄子 ズッキーニ かぼちゃ カボチャ 南瓜 大根 だいこん 大根おろし かぶ カブ れんこん レンコン 蓮根 ごぼう ゴボウ 牛蒡 たけのこ タケノコ 筍 アスパラガス アスパラ オクラ もやし 豆苗 とうもろこし トウモロコシ コーン コーン缶 スイートコーン グリーンピース 絹さや いんげん さやいんげん 豆 小豆 あずき ひよこ豆 レンズ豆 しいたけ シイタケ 椎茸 干ししいたけ 干し椎茸 しめじ シメジ ぶなしめじ えのき えのきだけ エノキ まいたけ 舞茸 エリンギ マッシュルーム きくらげ きのこ キノコ アボカド オリーブ 大葉 青じそ しそ シソ みょうが ミョウガ 三つ葉 パセリ バジル ローリエ ローズマリー タイム オレガノ ミント パクチー セージ ディル 梅干し 梅 わかめ ワカメ 昆布 こんぶ 昆布だし 海苔 のり 焼き海苔 刻み海苔 青のり 青海苔 ひじき 寒天
	りんご リンゴ 林檎 バナナ レモン レモン汁 レモン果汁 ライム ゆず 柚子 オレンジ みかん いちご イチゴ 苺 ブルーベリー ラズベリー 桃 ぶどう レーズン 柿 すいか スイカ メロン パイナップル キウイ マンゴー ココナッツミルク ココナツミルク ココナッツオイル ココナッツ
	米 白米 玄米 ご飯 ごはん 温かいご飯 もち米 餅 切り餅 米粉 白玉粉 上新粉 ビーフン 春雨 はるさめ 片栗粉 かたくり粉 コーンスターチ 水溶き片栗粉 砂糖 上白糖 グラニュー糖 きび砂糖 三温糖 黒糖 粉砂糖 てんさい糖 メープルシロップ 塩 塩こしょう 塩コショウ 塩胡椒 岩塩 粗塩 こしょう コショウ 胡椒 黒こしょう 黒胡椒 ブラックペッパー 白こしょう 粗びき黒こしょう 粗挽き黒胡椒 粗びき 粗挽き 酒 日本酒 料理酒 ラム酒 酢 米酢 穀物酢 りんご酢 水 お湯 湯 熱湯 ぬるま湯 冷水 氷 油 サラダ油 植物油 揚げ油 米油 菜種油 なたね油 オリーブオイル オリーブ油 エキストラバージンオリーブオイル ベーキングパウダー ベーキングソーダ 重曹 イースト ドライイースト ココア ココアパウダー 純ココア バニラエッセンス バニラオイル バニラビーンズ バニラ シナモン シナモンパウダー ナツメグ クミン クミンシード ターメリック コリアンダー カルダモン クローブ 山椒 粉山椒 花椒 八角 唐辛子 赤唐辛子 鷹の爪 輪切り唐辛子 一味唐辛子 七味唐辛子 チリパウダー わさび ワサビ チアシード 緑茶 抹茶 コーヒー 野菜
	大さじ 小さじ カップ 適量 適宜 少々 少量 お好みで お好み 個 本 枚 片 かけ 束 袋 缶 丁 株 玉 房 つまみ ひとつまみ パック 大 中 小 新鮮 冷凍 乾燥 生 おろし すりおろし みじん切り 千切り 薄切り 輪切り 角切り 刻み 刻んだ ゆで 茹で 水煮 水煮缶 皮むき 皮なし 皮つき 皮 仕上げ用 トッピング用 炒め用 揚げ用 飾り用 仕上げ 用 絹 無塩 有塩 無糖 低脂肪 赤 白 黒 青 緑 黄 黄色 新 和 と の または もしくは や 約 分 厚切り 一口大 大きめ 小さめ 常温 溶かし 顆粒 粉末 

	洋葱 洋蔥 蚕豆 蠶豆 鸡腿菇 雞腿菇 牛肝菌 羊肚菌 鱼腥草 蟹味菇 奶油南瓜 牛角椒 羊角椒 红葱头 紅蔥頭 蔥 大葱 大蔥 小葱 小蔥 香葱 香蔥 青葱 青蔥 葱花 蔥花 葱段 蔥段 葱白 大蒜 蒜 蒜头 蒜頭 蒜末 蒜泥 蒜蓉 蒜瓣 蒜苗 姜 薑 生薑 姜片 薑片 姜末 薑末 姜丝 薑絲 老姜 老薑 胡萝卜 胡蘿蔔 红萝卜 紅蘿蔔 白萝卜 白蘿蔔 萝卜 蘿蔔 土豆 马铃薯 馬鈴薯 红薯 紅薯 地瓜 番薯 紫薯 山药 山藥 芋头 芋頭 番茄 西红柿 西紅柿 小番茄 圣女果 番茄酱 番茄醬 番茄膏 黄瓜 黃瓜 小黄瓜 小黃瓜 青椒 红椒 紅椒 黄椒 黃椒 彩椒 甜椒 辣椒 干辣椒 乾辣椒 红辣椒 紅辣椒 青辣椒 小米辣 小米椒 辣椒粉 辣椒面 卷心菜 高丽菜 高麗菜 包菜 圆白菜 大白菜 小白菜 娃娃菜 奶白菜 油菜 青菜 上海青 菠菜 生菜 空心菜 韭菜 韭黄 芥菜 芥蓝 芥藍 西兰花 西蘭花 绿花椰菜 綠花椰菜 花菜 花椰菜 菜花 白花菜 茄 西葫芦 櫛瓜 南瓜 冬瓜 丝瓜 絲瓜 苦瓜 莲藕 蓮藕 藕 竹笋 竹筍 冬笋 笋 芦笋 蘆筍 豆芽 绿豆芽 綠豆芽 玉米 玉米粒 甜玉米 玉米笋 豌豆 荷兰豆 荷蘭豆 四季豆 豇豆 豆角 红豆 紅豆 绿豆 綠豆 鹰嘴豆 鷹嘴豆 扁豆 蘑菇 香菇 干香菇 乾香菇 金针菇 金針菇 杏鲍菇 杏鮑菇 平菇 口蘑 木耳 黑木耳 银耳 銀耳 蘑菇片 牛油果 酪梨 橄榄 橄欖 香菜 芫荽 欧芹 罗勒 羅勒 九层塔 九層塔 薄荷 迷迭香 百里香 牛至 紫菜 海带 海帶 紫苏 紫蘇 蔬菜
	苹果 蘋果 梨 香蕉 柠檬 檸檬 柠檬汁 檸檬汁 青柠 青檸 橙子 橙 橙汁 橘子 草莓 蓝莓 藍莓 蔓越莓 樱桃 櫻桃 葡萄 葡萄干 葡萄乾 芒果 菠萝 鳳梨 木瓜 西瓜 红枣 紅棗 枸杞 桂圆 椰奶 椰浆 椰漿 椰子油 椰蓉 椰子
	大米 米饭 米飯 白飯 白饭 糯米 糯米粉 粘米粉 糙米 小米 藜麦 藜麥 荞麦 蕎麥 米粉 河粉 粉丝 粉絲 冬粉 粉条 年糕 淀粉 澱粉 玉米淀粉 玉米澱粉 土豆淀粉 生粉 太白粉 木薯粉 红薯淀粉 糖 白糖 白砂糖 细砂糖 細砂糖 冰糖 红糖 紅糖 黑糖 糖粉 枫糖浆 楓糖漿 鹽 盐 食盐 海盐 海鹽 味精 胡椒粉 白胡椒 白胡椒粉 黑胡椒 黑胡椒粉 清水 热水 熱水 温水 溫水 冷水 冰水 开水 開水 冰块 食用油 植物油 橄榄油 橄欖油 菜籽油 玉米油 葵花籽油 葵花油 色拉油 沙拉油 辣椒油 花椒油 醋 白醋 米醋 苹果醋 蘋果醋 米酒 清酒 朗姆酒 酵母 干酵母 酵母粉 泡打粉 小苏打 小蘇打 可可粉 香草精 香草 肉桂 肉桂粉 桂皮 八角 花椒 花椒粉 孜然 孜然粉 香叶 香葉 月桂叶 丁香 小茴香 茴香 姜黄 姜黃粉 姜黄粉 肉豆蔻 豆蔻 草果 陈皮 陳皮 绿茶 咖啡 琼脂 
	适量 適量 少许 少許 若干 大匙 小匙 汤匙 湯匙 茶匙 杯 克 公克 千克 公斤 斤 两 兩 毫升 升 勺 大勺 小勺 个 個 只 隻 根 颗 顆 粒 块 塊 条 條 朵 瓣 把 包 盒 罐 罐头 张 張 半 一 二 三 四 五 六 七 八 九 十 新鲜 新鮮 鲜 鮮 冷冻 冷凍 干 乾 熟 切碎 切片 切丝 切絲 切丁 切块 切塊 切段 剁碎 磨碎 去皮 去籽 红 紅 绿 綠 黃 紫 无盐 無鹽 低脂 全脂 脱脂 室温 室溫 融化 或 和 的 及 约 約 左右 装饰 裝飾 装饰用   
`;

/** Cuts, as in CUT_WORDS. */
export const MORE_CUTS =`
	pierś piersi filet udka uda łopatka łopatki żeberka prsa prso stehna stehno filé filézett bröst lår bryst філе стегна стегно крильця грудка грудки
	むね もも ばら バラ ロース ヒレ 肩 切り身 こま切れ 細切れ 切り落とし 胸 腿 去骨
`;
