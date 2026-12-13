// ============================================================
// commissions.js — ОСОБЛИВІ ДОРУЧЕННЯ NPC З КВЕСТОВИМИ ПРЕДМЕТАМИ (світи 1–9)
//
// Задум — H:\Game_NEW\Квестові предмети світів 1-9 (задум і промти).txt; зразок — доручення Скруджа (quests.js → SCROOGE).
// Кожне доручення дає NPC (розмова у вікні: репліка в його start-вузлі → вузол comm_<id>). Квестові предмети
// (data/items.js, type "quest") падають лише поки доручення взято і лише до потрібної кількості; не продаються,
// не викидаються, у скриню не кладуться; зникають після здачі чи провалу.
//
// Умови (поле в описі доручення):
//   timeMs  — строк від взяття (минув — провал)
//   ttlMs   — кожен предмет «тане» через стільки мс від того, як упав (доручення триває, предмети треба добрати)
//   night   — предмети падають лише 22:00–06:00 за годинником пристрою
//   solo    — предмети падають лише, коли в групі один герой
//   noDeath — хтось із групи поліг, поки доручення триває — провал
//   pairMs  — усе треба зібрати за стільки мс від першого предмета, інакше все розсипається (доручення триває)
//   choices — вибір нагороди при здачі
// Особливі предмети: Андваранаут (поки в торбі: золото з боїв +50%, після бою −5% здоров'я; хтось поліг — перстень зникає),
// Загорнутий молот (без доручення: падає раз із Трима; можна в скриню; поки в торбі — дорога вдвічі довша; здати на Кінці Біфросту).
//
// Торг за нагороду (етап 5, пункт 13; рішення користувача 2026-12-12): перед дорученням можна попросити +10 / +20 / +30%
//   (HAGGLE). Шанс згоди — 90 / 60 / 30%, мінус 20 п.п. за кожну поділку роздратування NPC, плюс 10 п.п. з рангом Торгової
//   гільдії Скруджа; числом не показується — лише шкала роздратування у вікні розмови. Відмова — поділка; третя — NPC до
//   опівночі (місцевий час) не дає доручень (взяті тривають), а з новою добою роздратування минає. Одна згода на доручення.
//   Надбавка йде на золото нагороди, а без золота — на досвід (варіанти вибору — кожен окремо); речі й перки не змінюються.
//   Провалене чи скасоване доручення — торг знову з нуля.
// Стан: save.story.comm = { q: { [id]: { st: "active"|"failed"|"done", at, until, first, got: {}, ttl: { item: [мітки] }, bonus } },
//   deal: { [id]: % } — погоджена, ще не взяте доручення; mood: { [npcId]: { day, ticks } } — роздратування за добу,
//   free: { forge, temper, train } — безплатні послуги, perk: { tavern, modgud, bifrost, roots, ravens, hel },
//   buff: { mead: until }, hammer: "got"|"done", notes: [{ title, lines }] }
//
// Підключається ПІСЛЯ quests.js і data/npcs.js (вплітає репліки в розмови NPC).
// ============================================================

(function (RPG) {
  const MIN = 60 * 1000, HOUR = 60 * MIN;
  const fmt = RPG.fmtNum;
  const locFoes = RPG.locFoes;   // quests.js: звичайні вороги локації (без босів)
  const BP = t => ["sword", "axe", "dagger", "bow", "staff", "shield", "knife", "quiver", "orb", "ring", "amulet", "earring"]
    .map(k => `blueprint_t${t}_${k}`).concat(["head", "chest", "legs", "hands", "feet"]
      .map(s => `blueprint_t${t}_${{ 4: "steel", 5: "dwarf", 6: "asgard", 7: "ygg" }[t]}_${s}`));

  // ---------- Доручення ----------
  // items: [{ id, need }]; drops: [{ item, ids | loc | prefix, chance = 1, qty = 1, cap, when }] — перше правило, що підійшло
  // reward: { expPct (частка кроку рівня level), gold, items, free, perk, special } або choices: [{ text, reward }]
  const COMMISSIONS = [
    { id: "scout", giver: "captain", world: 1, level: 12, name: "Зниклий дозор",
      items: [{ id: "scout_token", need: 5 }], noDeath: true,
      drops: [{ item: "scout_token", loc: "forest_path", chance: 0.2 }],
      reward: { expPct: 0.3, gold: 3000 },
      ask: "Кажуть, пропав ваш дозор?",
      offer: "Капітан Северин хмуриться. «П'ятеро моїх вартових пішли дозором на Лісову стежку — і як у воду. Там тепер самі вовки. " +
        "Принесіть їхні жетони, хай родини знають. Та бережіться: поляже хтось із вас — вовки розтягнуть жетони знову.»",
      done: "Капітан довго тримає мідні жетони в долоні. «Дякую. Тепер є що сказати їхнім матерям.»" },
    { id: "tax", giver: "steward", world: 1, level: 8, name: "Податки з Ферми",
      items: [{ id: "tax_purse", need: 10 }], ttlMs: 20 * MIN,
      drops: [{ item: "tax_purse", loc: "village_start", chance: 0.15 }],
      reward: { expPct: 0.3, gold: 2000 },
      ask: "Чим можу допомогти Мерії?",
      offer: "Захар Вергун зітхає над порожньою скринькою. «Щури на Фермі розтягали гаманці з податками, що везли до Мерії. " +
        "Поверніть десять — і десятина ваша. Тільки не баріться: гаманці прогризені, за двадцять хвилин дно прорветься й монети розсиплються.»",
      done: "Захар перелічує монети. «Усе до гроша. Десятина — ваша, як домовлялись.»" },
    { id: "nails", giver: "nun", world: 2, level: 10, name: "Срібні цвяхи",
      items: [{ id: "silver_coffin_nail", need: 13 }], night: true,
      drops: [{ item: "silver_coffin_nail", loc: "dk_grave", chance: 0.25 }],
      reward: { expPct: 0.3, items: [{ id: "potion_hp_large", qty: 3 }] },
      ask: "Сестро, кажуть, на Старому кладовищі неспокійно?",
      offer: "Ївга стишує голос. «Мерці на Старому кладовищі встають, бо хтось повисмикував срібні цвяхи з їхніх трун. " +
        "Принеси мені тринадцять — я освячу їх і поверну в землю. Та шукай уночі: вдень мерці сплять, а цвяхи — в землі.» (падають лише 22:00–06:00)",
      done: "Ївга загортає цвяхи в біле полотно. «Тепер вони спатимуть спокійно. Візьми — це тобі на дорогу.»" },
    { id: "stinger", giver: "kuzma", world: 2, level: 18, name: "Жало Королеви",
      items: [{ id: "spider_queen_stinger", need: 1 }], solo: true,
      drops: [{ item: "spider_queen_stinger", ids: ["spider_queen"] }],
      reward: { free: { forge: 1 } },
      ask: "Кузьмо, вам щось потрібно для кузні?",
      offer: "Кузьма витирає руки об фартух. «Діди гартували клинки в павучій отруті. Принеси мені жало Королеви павуків — " +
        "та тільки здобуте сам на сам, без побратимів. Тоді й отрута в ньому чесна.» (жало падає, лише якщо Королеву здолано соло)",
      done: "Кузьма обережно кладе жало в глиняний горщик. «Добре. Одне кування в кузні гільдії — за мій рахунок.»" },
    { id: "yarn", giver: "nun", world: 2, level: 19, name: "Відьмині клубки",
      items: [{ id: "witch_yarn", need: 3 }], ttlMs: 30 * MIN,
      drops: [{ item: "witch_yarn", loc: "dk_ruins", chance: 0.1 }],
      reward: { expPct: 0.3, special: "rune_magic" },
      ask: "Сестро, у вас тривожний вигляд.",
      offer: "«Відьма з вежі заплутала долі людей Застави в клубки, — шепоче Ївга. — Принеси мені три, і я спалю їх у Перуновому вогні. " +
        "Та поспішай: за пів години нитки затягнуться, і клубок розмотається сам.»",
      done: "Клубки спалахують у священному вогні, і на мить Храм наповнюється шепотом. «Дякую. Візьми цю руну — вона береже від чужих ниток.»" },
    { id: "pollen", giver: "nun", world: 3, level: 27, name: "Сяйний пилок",
      items: [{ id: "moth_pollen", need: 12 }], ttlMs: 15 * MIN,
      drops: [{ item: "moth_pollen", ids: ["alf_boss_moths"], qty: 3 }, { item: "moth_pollen", ids: ["alf_moth"], chance: 0.1 }],
      reward: { expPct: 0.2, special: "alchemy", items: [{ id: "potion_hp_t4", qty: 5 }] },
      ask: "Сестро, чим я можу допомогти Храму?",
      offer: "«Пилок мотилів з Альвгейму зцілює краще за будь-яку траву, — каже Ївга. — Та світиться він лише чверть години. " +
        "Принеси дванадцять щіпок, поки не згасли: з мотилів Сріблястого гаю, а найбільше — з самої Матері мотилів.»",
      done: "Ївга висипає пилок у казан станка, і Храм заливає срібне світло. «Подивись, як варю, — тобі знадобиться.»" },
    { id: "nokken", giver: "ostap", world: 3, level: 28, name: "Струни Неккена",
      items: [{ id: "nokken_harp_string", need: 3 }],
      drops: [{ item: "nokken_harp_string", ids: ["alf_boss_necken"] }],
      choices: [
        { text: "Віддати струни Остапу — для барда.", reward: { perk: "tavern" },
          done: "Бард натягує струни, і шинок замовкає. Остап витирає очі. «Тепер він лишиться в нас. А для тебе ціни в шинку — на п'яту частину нижчі, назавжди.»" },
        { text: "Віднести струни сестрі Ївзі — повернути озеру.", reward: { expPct: 0.5 },
          done: "Ївга відпускає струни в чашу з водою, і вода тихо співає. Група відчуває, як світ стає ясніший." }],
      ask: "Остапе, що це за бард у кутку?",
      offer: "Остап киває на барда зі зламаною арфою. «Співає — аж серце болить. Та арфа порвалась. Кажуть, лише струни Неккена з Альвгейму " +
        "грають так, що забуваєш утому. Принеси три — і він лишиться в нас. А ні — то хоч сестрі Ївзі віддай, вона знає, що з ними робити.»" },
    { id: "drowned", giver: "steward", world: 4, level: 31, name: "Імена утоплених",
      items: [{ id: "drowned_token", need: 20 }], timeMs: 2 * HOUR,
      drops: [{ item: "drowned_token", ids: ["van_draugr_sailor", "van_drowned_warrior"], chance: 0.15 }],
      reward: { expPct: 0.3, gold: 15000 },
      ask: "Захаре, ви щось шукаєте в книзі?",
      offer: "Захар гортає «Предків Минулих та Майбутніх часів». «Драугри Ноатуну — то моряки, чиї імена забуто. Принесіть двадцять їхніх жетонів " +
        "з Берега Ноатуну й Бухти Ран — я впишу імена в книгу, і вони спочинуть. Строк — дві години, поки море не забрало жетони назад.»",
      done: "Захар вписує ім'я за ім'ям. «Ті, кого повернуло море. Тепер їх пам'ятатимуть.»" },
    { id: "knots", giver: "nun", world: 4, level: 35, name: "Сіть Ран",
      items: [{ id: "ran_net_knot", need: 9 }], noDeath: true,
      drops: [{ item: "ran_net_knot", ids: ["van_boss_ran_mistress_of_the_drowned"], qty: 3 }],
      reward: { expPct: 0.3, special: "grace_hour" },
      ask: "Сестро, ви молитеся за утоплених?",
      offer: "«Ран ловить душі утоплених сіттю, — каже Ївга. — Кожен розв'язаний вузол — одна відпущена душа. Принеси дев'ять вузлів. " +
        "Та пам'ятай: поляже хтось із твоїх — вузли знову затягнуться.»",
      done: "Ївга розв'язує вузли один за одним, і з кожного вилітає ледь помітне світло. «Благодать з вами — на цілу годину.»" },
    { id: "mead", giver: "scrooge", world: 4, level: 33, name: "Мед поезії",
      items: [{ id: "kvasir_mead_drop", need: 1 }],
      drops: [{ item: "kvasir_mead_drop", ids: ["van_boss_fjalar_and_galar"] }],
      choices: [
        { text: "Продати краплину Скруджу.", reward: { gold: 25000 },
          done: "Скрудж розглядає флакон на світло й без слова відраховує золото." },
        { text: "Випити самому.", reward: { special: "mead" },
          done: "Мед обпікає горло, і в голові раптом ясно, як після грози. Скрудж кривиться: «Двадцять п'ять тисяч… у шлунок.»" }],
      ask: "Чи немає у вас особливих замовлень?",
      offer: "Скрудж стишує голос. «Фьялар і Галар зварили мед поезії з крові Квасіра. Одна краплина — найдорожчий товар дев'яти світів. " +
        "Принесіть — заплачу двадцять п'ять тисяч. Або… випийте самі, якщо не цінуєте грошей.»" },
    { id: "andvari", giver: "brokk", world: 5, level: 37, name: "Перстень Андварі",
      items: [{ id: "andvaranaut", need: 1 }], noDeath: true,
      drops: [{ item: "andvaranaut", ids: ["svart_boss_andvari"] }],
      reward: { expPct: 0.3, free: { temper: 1 } },
      ask: "Брокку, кажуть, ви шукаєте перстень Андварі?",
      offer: "Брокк стукає молотом по ковадлу. «Золото Андварі тримається на його персні, Андваранауті. Принеси його — я переплавлю, і прокляття зникне. " +
        "Та знай: поки перстень у тебе, золото саме липне до рук — у бою на половину більше, — а сили щобою тануть. " +
        "Поляже хтось — перстень утече до Андварі.»",
      done: "Перстень шипить у горні й тече золотою краплею. «Ось і все. Одне гартування в Горні Сварога — від мене, задарма.»" },
    { id: "shards", giver: "eitri", world: 5, level: 40, name: "Рунна скрижаль",
      items: [{ id: "rune_tablet_shard", need: 4 }], pairMs: HOUR,
      drops: [{ item: "rune_tablet_shard", ids: ["svart_boss_keeper_of_the_runes"], qty: 2, cap: 2 },
        { item: "rune_tablet_shard", ids: ["svart_boss_alvis_the_all_knowing"], qty: 2, cap: 2 }],
      choices: "bp5",
      ask: "Ейтрі, що це за уламок у вас на столі?",
      offer: "Ейтрі показує темний уламок. «Скрижаль із першими рунами двергів розбили на чотири частини. Дві скалки стереже Хранитель рун, " +
        "дві — Альвіс Всезнаючий. Скалки тягнуться одна до одної й кришаться, якщо довго лежать окремо: усі чотири — за годину від першої.»" },
    { id: "apples", giver: "brokk", world: 6, level: 42, name: "Яблука Ідунн",
      items: [{ id: "idunn_apple", need: 5 }], ttlMs: HOUR,
      drops: [{ item: "idunn_apple", ids: ["jot_boss_thjazi_in_eagle_form"] }],
      reward: { expPct: 0.3, free: { train: 1 } },
      ask: "Брокку, ви чули про яблука Ідунн?",
      offer: "Брокк сміється. «Мій старий друг з Гільдії авантюристів, Брут, мріє ще раз стати молодим. Тьяцці викрав яблука Ідунн — " +
        "кілька ще лежать у його гнізді. Принеси п'ять. Та яблуко в'яне за годину — встигни, поки перше ще свіже.»",
      done: "Брокк загортає яблука в листя. «Брут буде радий. Він казав — одне тренування для тебе задарма.»" },
    { id: "scale", giver: "eitri", world: 6, level: 45, name: "Луска Світового Змія",
      items: [{ id: "serpent_scale", need: 3 }], noDeath: true,
      drops: [{ item: "serpent_scale", ids: ["jot_boss_jormungandr"] }],
      choices: "armor5",
      ask: "Ейтрі, ви хотіли викувати щось особливе?",
      offer: "Очі Ейтрі горять. «Броню з луски Йормунганда! Таку ще не носив жоден смертний. Принеси три луски. " +
        "Але Змій не прощає помилок — поляже хтось із вас, і луска розсиплеться.»" },
    { id: "sinmara", giver: "scrooge", world: 7, level: 48, name: "Скринька Сінмари",
      items: [{ id: "obsidian_key", need: 9 }, { id: "sinmara_casket", need: 1 }], timeMs: 2 * HOUR,
      drops: [{ item: "obsidian_key", ids: ["musp_boss_fortress_commander"] }, { item: "obsidian_key", loc: "musp_fortress", chance: 0.1 },
        { item: "sinmara_casket", ids: ["musp_boss_sinmara"], when: save => RPG.countItem(save, "obsidian_key") >= 9 }],
      choices: "casket",
      ask: "Кажуть, ви шукаєте скриньку Сінмари?",
      offer: "Скрудж розгортає стару карту. «Сінмара ховає скриньку з дев'ятьма замками. Ключі — обсидіанові, у вартових Обсидіанової фортеці " +
        "й у Коменданта. Зберіть дев'ять — тоді скринька впаде з Сінмари. Дві години. Принесете нерозкритою — заплачу так, що не пошкодуєте.»" },
    { id: "ravens", giver: "steward", world: 8, level: 50, name: "Ворони Одіна",
      items: [{ id: "hugin_feather", need: 1 }, { id: "munin_feather", need: 1 }], pairMs: HOUR,
      drops: [{ item: "hugin_feather", ids: ["asg_boss_shadow_of_loki"] }, { item: "munin_feather", ids: ["asg_boss_utgarda_loki_hel_empowered_form"] }],
      reward: { expPct: 0.3, perk: "ravens" },
      ask: "Захаре, у книзі є щось про воронів Одіна?",
      offer: "Захар показує малюнок двох воронів. «Хугін — Думка, Мунін — Пам'ять. Хелла зачарувала їх, і пера тримають Тінь Локі в Гладсгеймі " +
        "та Утгарда-Локі на Головній площі Асгарду. Принесіть обидва пера разом — не пізніше ніж за годину після першого.»",
      done: "Пера здіймаються з долонь Захара й зникають за вікном. «Ворони вільні. Тепер вони вказуватимуть вам шлях в Асгарді й Ніфльгеймі.»" },
    { id: "bifrost", giver: "steward", world: 8, level: 50, name: "Уламки Біфросту",
      items: [{ id: "bifrost_fragment", need: 7 }], noDeath: true,
      drops: [{ item: "bifrost_fragment", prefix: "asg_", chance: 0.05 }],
      reward: { expPct: 0.3, perk: "bifrost" },
      ask: "Захаре, чи можна відновити Біфрест?",
      offer: "«Хелла розбила веселковий міст, — каже Захар. — Та з уламків його можна зібрати, як колись. Сім осколків — з будь-яких ворогів Асгарду. " +
        "Поляже хтось із вас — осколки втратять світло.»",
      done: "Осколки складаються в долонях Захара в маленьку веселку. «Біфрест знову з'єднає Кінець Біфросту з Дубовою Заставою — миттєво, в обидва боки.»" },
    { id: "gjallar", giver: "scrooge", world: 9, level: 50, name: "Черепиця Ґйаллабру",
      items: [{ id: "gjallarbru_shingle", need: 5 }],
      drops: [{ item: "gjallarbru_shingle", loc: "nifl_gjallarbru", chance: 0.2 }],
      choices: [
        { text: "Продати черепицю Скруджу.", reward: { gold: 60000 },
          done: "Скрудж зважує кожну пластину. «Золото з того світу. Мої клієнти таке цінують.»" },
        { text: "Передати черепицю Модгуд через гільдію.", reward: { perk: "modgud" },
          done: "Скрудж кривиться, але кличе прикажчика. «Гільдія має свої стежки й на той світ.» Модгуд прийняла плату: міст Ґйаллабру відкритий без бою з нею." }],
      ask: "Чи купуєте ви золото з того світу?",
      offer: "Скрудж мружиться. «Міст Ґйаллабру вкритий золотою черепицею. Принесіть п'ять пластин з ворогів на мосту — куплю. " +
        "Або… кажуть, Модгуд пропускає живих лише за плату. Вирішите самі.»" },
    { id: "roots", giver: "brokk", world: 9, level: 50, name: "Корені Іггдрасиля",
      items: [{ id: "gnawed_root", need: 3 }], ttlMs: 30 * MIN,
      drops: [{ item: "gnawed_root", ids: ["nifl_boss_goinn_and_moinn"], cap: 1 }, { item: "gnawed_root", ids: ["nifl_boss_nidhogg"], cap: 1 },
        { item: "gnawed_root", ids: ["nifl_boss_svafnir_and_ofnir"], cap: 1 }],
      reward: { expPct: 0.3, perk: "roots" },
      ask: "Брокку, ви з Ейтрі щось задумали?",
      offer: "Брокк і Ейтрі переглядаються. «Нідгьоґ і його змії гризуть корені Світового Дерева. Обгризений корінь ще живий, та сохне за пів години. " +
        "Принеси три — від Ґоїна й Моїна, від Нідгьоґа, від Свавніра й Офніра. Ми вилікуємо Дерево — і його коріння носитиме вас між світами.»",
      done: "Брати поливають корені живою водою, і ті пускають паростки. «Тепер з будь-якого Кореня чи брами світу ти дійдеш у будь-який відкритий світ.»" },
    { id: "naglfar", giver: "nun", world: 9, level: 50, name: "Нігті з Наґльфара",
      items: [{ id: "naglfar_nail", need: 30 }], timeMs: 2 * HOUR,
      drops: [{ item: "naglfar_nail", ids: ["nifl_boss_the_first_traitor"], qty: 5 }, { item: "naglfar_nail", loc: "nifl_nastrond", chance: 0.1 }],
      reward: { expPct: 0.3, perk: "hel" },
      ask: "Сестро, що таке Наґльфар?",
      offer: "Ївга блідне. «Корабель із нігтів мерців. Коли його добудують, мертві попливуть на живих. Кожен вирваний ніготь — затримка. " +
        "Принеси тридцять з Наструнду — від темних душ і від Першого Зрадника. Дві години, не більше.»",
      done: "Ївга кидає нігті у вогонь, і полум'я на мить стає зеленим. «Хелла відчула це. У бою з тобою їй забракне сил — на десяту частину.»" }
  ];
  const BY_ID = Object.fromEntries(COMMISSIONS.map(c => [c.id, c]));
  const HAMMER = { item: "wrapped_hammer", from: "jot_boss_thrym_king_of_the_thurses", at: "asg_gate" };
  const ANDVARI_RING = "andvaranaut";
  const PERKS = {
    tavern: "Бард у шинку: ціни Остапа на 20% нижчі",
    modgud: "Модгуд пропускає через міст Ґйаллабру без бою",
    bifrost: "Біфрест: Кінець Біфросту ↔ Дубова Застава миттєво",
    roots: "Коріння Іггдрасиля: з будь-якої брами світу — у будь-який відкритий світ",
    ravens: "Ворони Одіна: дорога в Асгарді й Ніфльгеймі вдвічі коротша",
    hel: "Нігті Наґльфара: у Хелли (фінальна форма) на 10% менше здоров'я"
  };
  const HEL_FINAL = "nifl_boss_hel_final_form";
  const MEAD = { ms: 30 * MIN, pct: 50 };

  // ---------- Стан ----------
  const root = save => (RPG.rootSave ? RPG.rootSave(save) : save);
  function cstate(save) {
    const r = root(save);
    r.story ??= {};
    const s = r.story.comm ??= {};
    s.q ??= {}; s.free ??= {}; s.perk ??= {}; s.buff ??= {}; s.notes ??= []; s.deal ??= {}; s.mood ??= {};
    return s;
  }
  const qOf = (save, id) => cstate(save).q[id] || null;
  const isActive = (save, id) => qOf(save, id)?.st === "active";
  const count = (save, id) => RPG.countItem(root(save), id);
  const partyOf = save => (RPG.partyMembers ? RPG.partyMembers(root(save)) : [root(save)]);
  const anyDead = save => partyOf(save).some(ms => ms.character.dead || ms.character.hp <= 0);
  const note = (save, title, lines) => cstate(save).notes.push({ title, lines });

  function clearItems(save, c) {
    const r = root(save);
    for (const it of c.items) { const n = count(r, it.id); if (n) RPG.removeItem(r, it.id, n); }
    const q = qOf(r, c.id);
    if (q) { q.ttl = {}; q.first = null; q.got = {}; }
  }
  function fail(save, c, why) {
    clearItems(save, c);
    Object.assign(qOf(save, c.id), { st: "failed", until: null });
    note(save, `Доручення «${c.name}» провалено`, [why, "Доручення можна взяти знову в того, хто його дав."]);
  }

  // Таймери «тане»: мітки збігаються з кількістю в торбі (нові — повний строк, зайві — найстаріші геть)
  function ttlClock(save, c, itemId) {
    const q = qOf(save, c.id), t = (q.ttl ??= {})[itemId] ??= [];
    const n = count(save, itemId);
    t.sort((a, b) => a - b);
    while (t.length > n) t.shift();
    while (t.length < n) t.push(Date.now() + c.ttlMs);
    return t;
  }

  // Перевірити строки, «тане», пари, смерті. Повертає, чи щось змінилось
  function commTick(save, now = Date.now()) {
    const r = root(save);
    if (!r?.inventory) return false;
    const s = cstate(r);
    let changed = false;
    for (const c of COMMISSIONS) {
      const q = s.q[c.id];
      if (q?.st !== "active") continue;
      // доручення іншої групи (groups.js) — перевіряється, коли та група знову активна: її предмети — в її торбі
      if (!ownGroup(r, q)) continue;
      if (c.timeMs && q.until && now >= q.until) { fail(r, c, `Строк минув: ${Math.round(c.timeMs / MIN)} хв.`); changed = true; continue; }
      if (c.noDeath && anyDead(r)) { fail(r, c, "Хтось із групи поліг."); changed = true; continue; }
      if (c.ttlMs) for (const it of c.items) {
        const t = ttlClock(r, c, it.id);
        let gone = 0;
        while (t.length && t[0] <= now) { t.shift(); gone++; }
        if (gone) {
          RPG.removeItem(r, it.id, gone);
          note(r, `«${c.name}»`, [`${RPG.ITEMS[it.id].name}: ${gone} шт. зникло — не встигли донести (${Math.round(c.ttlMs / MIN)} хв).`]);
          changed = true;
        }
      }
      if (c.pairMs && q.first && now >= q.first + c.pairMs && !complete(r, c)) {
        clearItems(r, c);
        note(r, `«${c.name}»`, ["Не встигли зібрати все разом — зібране розсипалось. Доручення триває: почніть збирати знову."]);
        changed = true;
      }
    }
    // Андваранаут: поляже хтось — перстень тікає до Андварі (доручення провалюється вище, через noDeath)
    if (!isActive(r, "andvari") && count(r, ANDVARI_RING)) { RPG.removeItem(r, ANDVARI_RING, count(r, ANDVARI_RING)); changed = true; }
    if (s.buff.mead && now >= s.buff.mead) { delete s.buff.mead; changed = true; }
    return changed;
  }

  const have = (save, c) => c.items.map(it => ({ ...it, have: Math.min(it.need, count(save, it.id)), name: RPG.ITEMS[it.id]?.name || it.id }));
  const complete = (save, c) => have(save, c).every(h => h.have >= h.need);

  // Дві групи (groups.js): доручення з позначкою grp — лише для своєї групи
  const ownGroup = (save, q) => !q?.grp || !RPG.hasSecondGroup?.(save) || q.grp === RPG.activeGroup(save);

  // ---------- Падіння ----------
  function ruleMatches(rule, enemyId) {
    if (rule.ids) return rule.ids.includes(enemyId);
    if (rule.loc) return locFoes(rule.loc).includes(enemyId);
    if (rule.prefix) return enemyId.startsWith(rule.prefix);
    return false;
  }
  const isNight = (d = new Date()) => d.getHours() >= 22 || d.getHours() < 6;
  // Після перемоги над ворогом (quests.js → questOnKill). Повертає рядки для повідомлення
  function commOnKill(save, enemyId, rng = Math.random, now = Date.now()) {
    const r = root(save);
    const lines = [];
    commTick(r, now);
    const s = cstate(r);
    // Загорнутий молот — один раз зі Скарбниці / Двору Трима
    if (enemyId === HAMMER.from && !s.hammer) {
      if (RPG.fitQty(r, HAMMER.item, 1) >= 1) {
        RPG.addItem(r, HAMMER.item, 1);
        s.hammer = "got";
        lines.push(`Серед скарбів Трима — ${RPG.ITEMS[HAMMER.item].name}! Його треба повернути власникові: в Асгард, на Кінець Біфросту.`);
      } else lines.push(`Серед скарбів Трима щось блиснуло, та торба повна — ${RPG.ITEMS[HAMMER.item].name} лишився там.`);
    }
    for (const c of COMMISSIONS) {
      const q = s.q[c.id];
      if (q?.st !== "active") continue;
      if (c.night && !isNight(new Date(now))) continue;
      if (c.solo && !(RPG.isSolo ? RPG.isSolo(r) : partyOf(r).length === 1)) continue;
      if (!ownGroup(r, q)) continue;                                            // доручення іншої групи
      const rule = c.drops.find(d => ruleMatches(d, enemyId));
      if (!rule) continue;
      if (rule.when && !rule.when(r)) continue;
      const it = c.items.find(x => x.id === rule.item);
      const k = c.drops.indexOf(rule);
      const room = it.need - count(r, it.id);
      const capLeft = rule.cap ? rule.cap - ((q.got ??= {})[k] || 0) : Infinity;
      if (room <= 0 || capLeft <= 0) continue;
      if ((rule.chance ?? 1) < 1 && rng() >= rule.chance) continue;
      const n = Math.min(rule.qty || 1, room, capLeft, RPG.fitQty(r, it.id, Math.min(rule.qty || 1, room, capLeft)));
      if (n <= 0) { lines.push(`«${c.name}»: ${RPG.ITEMS[it.id].name} пропав — інвентар повний`); continue; }
      if (c.ttlMs) ttlClock(r, c, it.id);
      RPG.addItem(r, it.id, n);
      if (c.ttlMs) ttlClock(r, c, it.id);
      if (rule.cap) q.got[k] = (q.got[k] || 0) + n;
      if (c.pairMs && !q.first) q.first = now;
      lines.push(`«${c.name}»: ${RPG.ITEMS[it.id].name} ${count(r, it.id)}/${it.need}`);
    }
    return lines;
  }

  // ---------- Взяти / відмовитись / здати ----------
  // ---------- Торг за нагороду (пункт 13) ----------
  const HAGGLE = { steps: [10, 20, 30], chance: [90, 60, 30], tick: 20, maxTicks: 3, rankBonus: 10 };
  const dayOf = now => Math.floor((now - new Date(now).getTimezoneOffset() * 60000) / (24 * HOUR));
  // Роздратування NPC за поточну добу: { ticks, offended }
  function commMood(save, npcId, now = Date.now()) {
    const m = cstate(save).mood[npcId];
    const ticks = m && m.day === dayOf(now) ? Math.min(HAGGLE.maxTicks, Math.max(0, m.ticks | 0)) : 0;
    return { ticks, max: HAGGLE.maxTicks, offended: ticks >= HAGGLE.maxTicks };
  }
  // На що піде надбавка: "gold" | "exp" | "mixed" (варіанти вибору — хто на золото, хто на досвід) | null — торгуватися нема за що
  function haggleKind(c) {
    const rws = c.choices ? choicesOf(c).map(ch => ch.reward) : [c.reward];
    const gold = rws.some(rw => rw.gold), exp = rws.some(rw => !rw.gold && rw.expPct);
    return gold && exp ? "mixed" : gold ? "gold" : exp ? "exp" : null;
  }
  const HAGGLE_WHAT = { gold: "золота", exp: "досвіду", mixed: "золота чи досвіду" };
  // Нагорода з надбавкою pct %: золото, а без нього — досвід
  function bonusReward(rw, pct) {
    if (!pct) return rw;
    if (rw.gold) return { ...rw, gold: Math.round(rw.gold * (1 + pct / 100)) };
    if (rw.expPct) return { ...rw, expPct: rw.expPct * (1 + pct / 100) };
    return rw;
  }
  const hasTradeRank = save => RPG.scroogeSellRate?.(root(save)) != null;
  function haggleChance(save, c, step, now = Date.now()) {
    const m = commMood(save, c.giver, now);
    return Math.max(0, Math.min(100, HAGGLE.chance[step] - m.ticks * HAGGLE.tick + (hasTradeRank(save) ? HAGGLE.rankBonus : 0)));
  }
  // Попросити надбавку: step — 0…2 (HAGGLE.steps). → { ok, agreed, pct, ticks, offended } або { ok: false, reason }
  function commHaggle(save, id, step, rng = Math.random, now = Date.now()) {
    const c = BY_ID[id], r = root(save), s = cstate(r);
    if (!c) return { ok: false, reason: "Такого доручення немає." };
    const st = qOf(r, id)?.st;
    if (st === "active") return { ok: false, reason: "Доручення вже взято — торгуватися пізно." };
    if (st === "done") return { ok: false, reason: "Доручення вже виконано." };
    if ((r.character.level || 1) < c.level) return { ok: false, reason: `Доручення — з ${c.level} рівня.` };
    if (!haggleKind(c)) return { ok: false, reason: "У цій нагороді немає ні золота, ні досвіду — торгуватися нема за що." };
    if (s.deal[id]) return { ok: false, reason: `Ви вже домовились: +${s.deal[id]}%.` };
    const pct = HAGGLE.steps[step];
    if (pct == null) return { ok: false, reason: "Такої надбавки немає." };
    if (commMood(r, c.giver, now).offended) return { ok: false, reason: "Сьогодні про доручення з вами не говоритимуть — приходьте завтра." };
    if (rng() * 100 < haggleChance(r, c, step, now)) { s.deal[id] = pct; return { ok: true, agreed: true, pct }; }
    const ticks = commMood(r, c.giver, now).ticks + 1;
    s.mood[c.giver] = { day: dayOf(now), ticks };
    return { ok: true, agreed: false, pct, ticks, offended: ticks >= HAGGLE.maxTicks };
  }
  function canSee(save, c) {
    const q = qOf(save, c.id);
    return q?.st !== "done" && (root(save).character.level || 1) >= c.level;
  }
  function commAccept(save, id, now = Date.now()) {
    const c = BY_ID[id], r = root(save);
    if (!c) return { ok: false, reason: "Такого доручення немає." };
    if (isActive(r, id)) return { ok: false, reason: "Доручення вже взято." };
    if (qOf(r, id)?.st === "done") return { ok: false, reason: "Доручення вже виконано." };
    if ((r.character.level || 1) < c.level) return { ok: false, reason: `Доручення — з ${c.level} рівня.` };
    if (c.noDeath && anyDead(r)) return { ok: false, reason: "Спершу відродіть полеглих у Храмі." };
    if (commMood(r, c.giver, now).offended) return { ok: false, reason: "Сьогодні про доручення з вами не говоритимуть — приходьте завтра." };
    clearItems(r, c);
    const s = cstate(r), bonus = s.deal[id] || 0;
    delete s.deal[id];
    s.q[id] = { st: "active", at: now, until: c.timeMs ? now + c.timeMs : null, first: null, got: {}, ttl: {}, ...(bonus ? { bonus } : {}),
      ...(RPG.hasSecondGroup?.(r) ? { grp: RPG.activeGroup(r) } : {}) };   // дві групи (groups.js): зараховується лише групі, що взяла
    return { ok: true, bonus };
  }
  function commAbandon(save, id) {
    const c = BY_ID[id], r = root(save);
    if (!isActive(r, id)) return { ok: false, reason: "Доручення не взято." };
    clearItems(r, c);
    cstate(r).q[id].st = "failed";
    return { ok: true };
  }
  function stepExp(level) {
    const a = RPG.expForLevel("standard", level), b = RPG.expForLevel("standard", level + 1);
    return Number.isFinite(b) ? b - a : a * 0.1;
  }
  // Застосувати нагороду. Повертає рядки опису
  function applyReward(save, c, rw) {
    const r = root(save), s = cstate(r), out = [];
    if (rw.gold) { r.character.gold += rw.gold; out.push(`+${fmt(rw.gold)} золота`); }
    for (const it of rw.items || []) { RPG.addItem(r, it.id, it.qty); out.push(`${RPG.ITEMS[it.id].name} ×${it.qty}`); }
    for (const ref of rw.refs || []) { r.inventory.push(ref); out.push(RPG.itemFullName(ref)); }
    for (const [k, n] of Object.entries(rw.free || {})) {
      s.free[k] = (s.free[k] || 0) + n;
      out.push({ forge: "одне кування в кузні гільдії без плати", temper: "одне гартування в Горні Сварога без золота й іскор",
        train: "одне тренування в Брута без плати" }[k]);
    }
    if (rw.perk) { s.perk[rw.perk] = Date.now(); out.push(PERKS[rw.perk]); }
    if (rw.perk === "modgud") (r.bossKills ??= {})["nifl_boss_modgud"] ??= Date.now();
    if (rw.special === "rune_magic") {
      const pool = Object.keys(RPG.ITEMS).filter(id => RPG.ITEMS[id].type === "rune" && RPG.ITEMS[id].grade === "magic");
      const id = pool[Math.floor(Math.random() * pool.length)];
      if (id) { RPG.addItem(r, id, 1); out.push(RPG.ITEMS[id].name); }
    }
    if (rw.special === "alchemy" && RPG.addAlchExp) { RPG.addAlchExp(r, 1500); out.push("+1 500 досвіду Алхімії"); }
    if (rw.special === "grace_hour") {
      const now = Date.now();
      for (const ms of partyOf(r)) ms.character.grace = { until: now + HOUR, hpAt: now, mpAt: now };
      out.push("Молитва благодаті на годину для всієї групи");
    }
    if (rw.special === "mead") { s.buff.mead = Date.now() + MEAD.ms; out.push(`+${MEAD.pct}% досвіду всій групі на ${MEAD.ms / MIN} хв`); }
    if (rw.expPct && RPG.grantPartyExp) {
      const g = RPG.grantPartyExp(r, Math.round(rw.expPct * stepExp(c.level)));
      out.push(g.expText || g.text);
    }
    return out.filter(Boolean);
  }
  // Скільки місць треба в торбі під нагороду
  function rewardFits(save, rw) {
    const r = root(save);
    for (const it of rw.items || []) if (RPG.fitQty(r, it.id, it.qty) < it.qty) return false;
    if ((rw.refs?.length || rw.special === "rune_magic") && !RPG.invFree(r)) return false;
    return true;
  }
  // Варіанти вибору нагороди (масив або назва набору)
  function choicesOf(c) {
    if (Array.isArray(c.choices)) return c.choices;
    const bpChoice = t => BP(t).filter(id => RPG.ITEMS[id]).map(id => ({ text: RPG.ITEMS[id].name, reward: { expPct: 0.3, items: [{ id, qty: 1 }] } }));
    if (c.choices === "bp5") return bpChoice(5).map(ch => ({ ...ch, done: "Ейтрі складає скалки, і руни на них спалахують. «Тримай креслення — заслужив.»" }));
    if (c.choices === "armor5") return ["head", "chest", "legs", "hands", "feet"].map(sl => `dwarf_${sl}`).filter(id => RPG.ITEMS[id])
      .map(id => ({ text: RPG.ITEMS[id].name, reward: { expPct: 0.3, refs: [RPG.makeItem(id, "epic")] },
        done: "Ейтрі кує всю ніч. Луска лягає на метал, як вода. «Носи — і нехай Змій заздрить.»" }));
    if (c.choices === "casket") return [
      { text: "Віддати скриньку Скруджу нерозкритою.", reward: { gold: 150000 },
        done: "Скрудж бере скриньку обома руками, ніби дитину. «Сто п'ятдесят тисяч. І ні слова нікому.»" },
      ...bpChoice(6).map(ch => ({ ...ch, text: `Відкрити самому: ${ch.text}`,
        done: "Дев'ять ключів обертаються разом, і з полум'я скриньки ви дістаєте креслення. Скрудж відвертається, ніби не бачив." }))];
    return [];
  }
  function commTurnIn(save, id, choice = null) {
    const c = BY_ID[id], r = root(save);
    commTick(r);
    if (!isActive(r, id)) return { ok: false, reason: qOf(r, id)?.st === "failed" ? "Доручення провалено." : "Доручення не взято." };
    if (!ownGroup(r, qOf(r, id))) return { ok: false, reason: `Це доручення взяла група ${qOf(r, id).grp} — здати його може лише вона.` };
    if (!complete(r, c)) return { ok: false, reason: "Ще не все зібрано: " + have(r, c).map(h => `${h.name} ${h.have}/${h.need}`).join(", ") + "." };
    const chs = c.choices ? choicesOf(c) : null;
    const ch = chs ? chs[choice] : null;
    if (chs && !ch) return { ok: false, reason: "Оберіть нагороду." };
    const rw = bonusReward(ch ? ch.reward : c.reward, qOf(r, id).bonus || 0);   // торг (пункт 13): надбавка до золота чи досвіду
    if (!rewardFits(r, rw)) return { ok: false, reason: "Звільніть місце в інвентарі для нагороди." };
    clearItems(r, c);
    cstate(r).q[id].st = "done";
    const lines = applyReward(r, c, rw);
    return { ok: true, text: ((ch?.done || c.done) ? (ch?.done || c.done) + " " : "") + "Нагорода: " + lines.join("; ") + "." };
  }

  // ---------- Загорнутий молот (Кінець Біфросту) ----------
  const hammerHere = save => count(save, HAMMER.item) > 0 && root(save).location?.map === HAMMER.at;
  function hammerReturn(save, kind) {
    const r = root(save);
    if (!hammerHere(r)) return { ok: false, reason: "Молот треба принести на Кінець Біфросту (в інвентарі, не в скрині)." };
    if (!RPG.invFree(r) && kind !== "bp") return { ok: false, reason: "Звільніть місце в інвентарі." };
    let ref = null, id = null;
    if (kind === "bp") {
      const pool = BP(7).filter(b => RPG.ITEMS[b]);
      id = pool[Math.floor(Math.random() * pool.length)];
      if (!id || RPG.fitQty(r, id, 1) < 1) return { ok: false, reason: "Звільніть місце в інвентарі." };
    } else {
      const pool = Object.keys(RPG.ITEMS).filter(x => RPG.ITEMS[x].tier === 7 && ["weapon", "armor", "offhand"].includes(RPG.ITEMS[x].type) && /^(ygg_|[a-z]+_t7$)/.test(x));
      ref = RPG.makeItem(pool[Math.floor(Math.random() * pool.length)], "legendary");
    }
    RPG.removeItem(r, HAMMER.item, 1);
    cstate(r).hammer = "done";
    const nm = ref ? RPG.itemFullName(ref) : RPG.ITEMS[id].name;
    if (ref) r.inventory.push(ref); else RPG.addItem(r, id, 1);
    if (RPG.grantPartyExp) RPG.grantPartyExp(r, Math.round(0.3 * stepExp(50)));
    return { ok: true, text: "Полотно спадає, і молот сам злітає в небо — над Асгардом гримить грім. На мосту лишається дарунок: " + nm + "." };
  }

  // ---------- Наслідки поза розмовами ----------
  const perk = (save, k) => !!cstate(save).perk[k];
  // Золото з боїв: Андваранаут у торбі — +50%
  const commGoldMult = save => (count(save, ANDVARI_RING) ? 1.5 : 1);
  // Досвід з боїв: Квасірів мед
  const meadLeft = (save, now = Date.now()) => Math.max(0, (cstate(save).buff.mead || 0) - now);
  const commExpMult = save => (meadLeft(save) ? 1 + MEAD.pct / 100 : 1);
  // Після бою (будь-якого): перстень Андварі тягне сили — −5% максимуму здоров'я кожному живому
  function commAfterBattle(save, team) {
    if (!count(save, ANDVARI_RING)) return null;
    for (const ms of team || partyOf(save)) {
      const ch = ms.character;
      if (ch.dead || ch.hp <= 0) continue;
      const max = RPG.calcStats ? RPG.calcStats(ms).hp : ch.hp;
      ch.hp = Math.max(1, Math.round(ch.hp - max * 0.05));
    }
    return "Андваранаут тягне сили: кожен у групі втрачає 5% здоров'я.";
  }
  // Дорога: молот у торбі — удвічі довше; ворони — в Асгарді й Ніфльгеймі удвічі коротше
  function commTravelMult(save, region) {
    if (!save) return 1;
    let k = count(save, HAMMER.item) ? 2 : 1;
    if (perk(save, "ravens") && (region === "asg" || region === "nifl")) k *= 0.5;
    return k;
  }
  // Вороги лабіринту: Хелла (фінальна форма) слабша, якщо здано нігті Наґльфара
  function commFoeMods(specs, members) {
    const r = members?.[0] && root(members[0]);
    if (!r || !perk(r, "hel")) return;
    for (const sp of specs) if (sp.id === HEL_FINAL) sp.hpMult = 0.9;
  }
  // Ціни шинку: бард зі струнами Неккена
  const commPriceMult = save => (save && perk(save, "tavern") && root(save).location?.map === "tavern" ? 0.8 : 1);
  // Безплатні послуги: скільки лишилось / використати одну
  const freeLeft = (save, k) => cstate(save).free[k] || 0;
  function useFree(save, k) {
    const s = cstate(save);
    if (!s.free[k]) return false;
    s.free[k]--;
    return true;
  }
  // Миттєві переходи (Біфрест, коріння): [{ to, district?, title }]
  function commJumps(save, locId) {
    const out = [];
    const r = root(save);
    if (perk(r, "bifrost") && locId === "asg_gate") out.push({ to: "city", district: "south", title: "Біфрестом — у Дубову Заставу" });
    if (perk(r, "bifrost") && locId === "south_gate") out.push({ to: "asg_gate", title: "Біфрестом — на Кінець Біфросту (Асгард)" });
    if (perk(r, "roots") && RPG.LOCATIONS?.[locId]?.type === "portal") {
      for (const [id, l] of Object.entries(RPG.LOCATIONS)) {
        if (l.type !== "portal" || id === locId) continue;
        if (!RPG.canEnterLocation(id, r.character.level, r).ok) continue;
        out.push({ to: id, title: `Корінням — ${l.name} (${RPG.MAP_REGIONS?.[l.region]?.name || l.region})` });
      }
    }
    return out;
  }

  // ---------- Для екранів ----------
  function timeText(ms) {
    const m = Math.floor(ms / MIN), sec = Math.floor((ms % MIN) / 1000);
    return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
  }
  // Короткий стан доручення: «3/5 · 12:31»
  function commProgress(save, id, now = Date.now()) {
    const c = BY_ID[id], q = qOf(save, id);
    if (q?.st !== "active") return "";
    const parts = [have(save, c).map(h => `${h.have}/${h.need}`).join(" + ")];
    if (c.timeMs && q.until) parts.push(timeText(Math.max(0, q.until - now)));
    if (c.ttlMs) {
      const soon = c.items.map(it => ttlClock(save, c, it.id)[0]).filter(Boolean).sort((a, b) => a - b)[0];
      if (soon) parts.push("тане " + timeText(Math.max(0, soon - now)));
    }
    if (c.pairMs && q.first) parts.push(timeText(Math.max(0, q.first + c.pairMs - now)));
    return parts.join(" · ");
  }
  const giverOf = npcId => COMMISSIONS.filter(c => c.giver === npcId);
  function commCounter(save, npcId) {
    return giverOf(npcId).map(c => commProgress(save, c.id)).filter(Boolean).join(" | ");
  }
  // Лише час доручень NPC (строк, «тане…») — ліворуч від імені поруч зі знаком; кількість — у підказці до знака
  function commTimer(save, npcId) {
    return giverOf(npcId).map(c => commProgress(save, c.id).split(" · ").slice(1).join(" · ")).filter(Boolean).join(" | ");
  }
  // Чи падає щось для доручення з ворогів цієї локації (трекер «місцевих» завдань)
  function commLocal(c) {
    return loc => {
      const foes = locFoes(loc);
      return (c.drops || []).some(d => d.loc === loc || (d.ids || []).some(id => foes.includes(id)) || (!!d.prefix && foes.some(id => id.startsWith(d.prefix))));
    };
  }
  // Знаки «!» / «?» доручень (quests.js → QUEST_MARK_SOURCES): взяте — «?», доступне — «!», за 1–3 рівні — сріблястий «!»
  RPG.QUEST_MARK_SOURCES?.push(save => {
    const r = root(save), lvl = r.character.level || 1, out = [];
    commTick(r);
    for (const c of COMMISSIONS) {
      if (qOf(r, c.id)?.st === "done") continue;
      const title = `«${c.name}»`;
      if (isActive(r, c.id)) out.push({ npc: c.giver, kind: complete(r, c) ? "ready" : "taken", title });
      else if (lvl >= c.level) { if (!commMood(r, c.giver).offended) out.push({ npc: c.giver, kind: "new", title }); }
      else if (c.level - lvl <= (RPG.QUEST_MARK?.soonLevels ?? 3)) out.push({ npc: c.giver, kind: "soon", title: `${title} — з ${c.level} рівня` });
    }
    return out;
  });
  function condText(c) {
    const out = [];
    if (c.timeMs) out.push(`строк — ${c.timeMs >= HOUR ? c.timeMs / HOUR + " год" : c.timeMs / MIN + " хв"} від взяття`);
    if (c.ttlMs) out.push(`кожен предмет зникає через ${c.ttlMs >= HOUR ? c.ttlMs / HOUR + " год" : c.ttlMs / MIN + " хв"} після того, як упав`);
    if (c.night) out.push("падає лише вночі (22:00–06:00)");
    if (c.solo) out.push("падає лише, якщо бос здоланий соло");
    if (c.noDeath) out.push("ніхто з групи не має полягти");
    if (c.pairMs) out.push(`усе — за ${c.pairMs / MIN} хв від першого предмета`);
    return out;
  }
  function rewardText(c) {
    if (c.choices) return "на вибір при здачі";
    const rw = c.reward, out = [];
    if (rw.expPct) out.push("досвід");
    if (rw.gold) out.push(`${fmt(rw.gold)} золота`);
    for (const it of rw.items || []) out.push(`${RPG.ITEMS[it.id]?.name || it.id} ×${it.qty}`);
    if (rw.free?.forge) out.push("кування без плати");
    if (rw.free?.temper) out.push("гартування без плати");
    if (rw.free?.train) out.push("тренування без плати");
    if (rw.perk) out.push(PERKS[rw.perk]);
    if (rw.special === "rune_magic") out.push("магічна руна");
    if (rw.special === "alchemy") out.push("досвід Алхімії");
    if (rw.special === "grace_hour") out.push("Молитва благодаті на годину");
    return out.join(", ");
  }
  const npcPlace = { captain: "Капітан Северин — Дубова Застава, Північний район", steward: "Захар Вергун — Дубова Застава, Мерія",
    nun: "Сестра Ївга — Храм", kuzma: "Коваль Кузьма — Дубова Застава, Гільдія ремісників", ostap: "Шинкар Остап — Шинок біля млина",
    scrooge: "Скрудж — Дубова Застава, Торгова гільдія", brokk: "Брокк — Свартгард, кузня Брокка й Ейтрі", eitri: "Ейтрі — Свартгард, кузня Брокка й Ейтрі" };
  // ---------- Де шукати предмет (кнопка «i» в журналі квестів) ----------
  const regionName = loc => RPG.MAP_REGIONS?.[RPG.LOCATIONS?.[loc]?.region]?.name || "";
  const locName = loc => { const l = RPG.LOCATIONS?.[loc]; if (!l) return loc; const r = regionName(loc); return r ? `${l.name} (${r})` : l.name; };
  const enemyName = id => RPG.ENEMIES?.[id]?.name || id;
  const uniq = a => [...new Set(a)];
  // Де трапляється ворог: локації (поле) і данжі (бос або вороги данжу; данж — за ключем)
  function enemyWhere(id) {
    const locs = Object.entries(RPG.LOCATIONS || {}).filter(([, l]) => (l.enemies || []).includes(id)).map(([k]) => locName(k));
    const duns = Object.values(RPG.DUNGEONS || {}).filter(d => d.boss === id || (d.pool || []).includes(id)).map(d => `данж «${d.name}»`);
    return uniq([...locs, ...duns]).join(", ") || "—";
  }
  const pct = ch => `${Math.round((ch ?? 1) * 100)}%`;
  // Рядки підказки для одного предмета доручення: [рядок, …]
  function dropHelp(c, itemId) {
    const out = [];
    for (const d of c.drops.filter(x => x.item === itemId)) {
      const per = (d.qty || 1) > 1 ? `по ${d.qty} шт. за перемогу` : (d.chance ?? 1) < 1 ? `шанс ${pct(d.chance)}` : "100% за перемогу";
      const cap = d.cap ? `, не більше ${d.cap}` : "";
      if (d.loc) out.push(`${locName(d.loc)}: вороги ${uniq(locFoes(d.loc).map(enemyName)).join(", ")} — ${per}${cap}.`);
      else if (d.prefix) {
        const reg = Object.values(RPG.LOCATIONS || {}).find(l => (l.enemies || []).some(e => e.startsWith(d.prefix)));
        out.push(`Будь-які вороги світу ${RPG.MAP_REGIONS?.[reg?.region]?.name || d.prefix} — ${per}${cap}.`);
      } else for (const id of d.ids || []) out.push(`${enemyName(id)} — ${enemyWhere(id)}: ${per}${cap}.`);
      if (d.when && itemId === "sinmara_casket") out.push("Падає, лише коли в торбі всі 9 обсидіанових ключиків.");
    }
    if (c.night) out.push("Падає лише вночі: 22:00–06:00 за годинником пристрою.");
    if (c.solo) out.push("Падає, лише якщо в групі один герой (бій соло). Напарників можна лишити в гостьовій кімнаті власного дому.");
    if (c.ttlMs) out.push(`Кожен предмет зникає через ${Math.round(c.ttlMs / MIN)} хв після того, як упав — несіть одразу.`);
    if (c.pairMs) out.push(`Усе треба зібрати за ${Math.round(c.pairMs / MIN)} хв від першого предмета, інакше розсиплеться.`);
    if (c.noDeath) out.push("Ніхто з групи не повинен полягти, поки доручення триває.");
    return out;
  }
  // Для журналу: «i» біля рядка предмета — { text, tip: { title, lines } }
  const itemLine = (save, c, h) => ({ text: `${h.name}: ${h.have}/${h.need}`, tip: { title: `${h.name} — де шукати`, lines: dropHelp(c, h.id) } });

  // Записи для журналу квестів (quests.js → questLog)
  function commQuestLog(save) {
    commTick(save);
    const out = [];
    for (const c of COMMISSIONS) {
      if (!isActive(save, c.id)) continue;
      const own = ownGroup(save, qOf(save, c.id));
      out.push({ key: "comm:" + c.id, local: commLocal(c), title: `«${c.name}»`, special: true, solo: !!c.solo, grp: qOf(save, c.id)?.grp || 0,
        where: npcPlace[c.giver] || c.giver, ready: own && complete(save, c),
        lines: [...have(save, c).map(h => itemLine(save, c, h)), ...condText(c), commProgress(save, c.id) && `Стан: ${commProgress(save, c.id)}`,
          `Нагорода: ${rewardText(c)}`].filter(Boolean) });
    }
    if (count(save, HAMMER.item) || cstate(save).hammer === "got") out.push({ key: "comm:hammer", title: "«Загорнутий молот»", special: true, where: "Асгард — Кінець Біфросту", ready: hammerHere(save),
      lines: ["Повернути молот власникові: принести на Кінець Біфросту в інвентарі (можна тримати в скрині).", "Поки молот у торбі, дорога вдвічі довша."] });
    return out;
  }
  // Повідомлення гравцеві (провали, «розтанули» предмети) — одним вікном
  function commPopNotes(save) {
    const s = cstate(save);
    const n = s.notes.splice(0);
    return n;
  }

  // ---------- Розмови: вплести доручення в NPC ----------
  function weave() {
    const N = RPG.NPCS || {};
    for (const c of COMMISSIONS) {
      const npc = N[c.giver];
      if (!npc) continue;
      const start = npc.nodes.start;
      const byeIdx = start.replies.findIndex(r => r.to === "bye");
      const reply = { text: c.ask, to: `comm_${c.id}`, show: save => canSee(save, c) };
      start.replies.splice(byeIdx < 0 ? start.replies.length : byeIdx, 0, reply);
      const node = {
        text: save => {
          const q = qOf(save, c.id);
          if (q?.st !== "active" && commMood(save, c.giver).offended) return "«Досить з мене торгу! Приходьте завтра — тоді й поговоримо про доручення.»";
          const deal = cstate(save).deal[c.id];
          if (q?.st !== "active") return c.offer + (q?.st === "failed" ? " Спробуєте ще раз?" : "") +
            ` (Умови: ${[...have(save, c).map(h => `${h.name} ×${h.need}`), ...condText(c)].join("; ")}. Нагорода: ${rewardText(c)}` +
            (deal ? `; за торгом — ще +${deal}% ${HAGGLE_WHAT[haggleKind(c)]}` : "") + ".)";
          const p = have(save, c).map(h => `${h.name}: ${h.have}/${h.need}`).join(", ");
          const st = commProgress(save, c.id).split(" · ").slice(1).join(" · ");
          return complete(save, c) ? `«Ну, показуйте.» Зібрано все: ${p}.${st ? " (" + st + ")" : ""}`
            : `«Як справи з дорученням?» Поки що: ${p}.${st ? " Час: " + st + "." : ""} Умови: ${condText(c).join("; ") || "без строку"}.`;
        },
        mood: save => (!isActive(save, c.id) && haggleKind(c) ? commMood(save, c.giver) : null),   // шкала роздратування (торг)
        replies: [
          { text: "Торгуватися.", to: `comm_${c.id}_haggle`,
            show: save => !isActive(save, c.id) && !!haggleKind(c) && !cstate(save).deal[c.id] && !commMood(save, c.giver).offended },
          { text: "Беруся.", show: save => !isActive(save, c.id) && !commMood(save, c.giver).offended, action: save => {
            const r = commAccept(save, c.id);
            return r.ok ? { text: `Доручення «${c.name}» взято. Прогрес — ліворуч від імені й у журналі квестів («Персонаж»).`, to: `comm_${c.id}` }
              : { text: r.reason, error: true, to: `comm_${c.id}` };
          } },
          ...(c.choices ? [] : [{ text: "Ось усе, що ви просили.", show: save => isActive(save, c.id) && complete(save, c), action: save => {
            const r = commTurnIn(save, c.id);
            return r.ok ? { text: r.text, to: "start" } : { text: r.reason, error: true, to: `comm_${c.id}` };
          } }]),
          { text: "Ось усе, що ви просили. (обрати нагороду)", to: `comm_${c.id}_pick`, show: save => !!c.choices && isActive(save, c.id) && complete(save, c) },
          { text: "Відмовитися від доручення.", show: save => isActive(save, c.id), action: save => {
            commAbandon(save, c.id);
            return { text: "Доручення скасовано, зібране віддано назад.", to: "start" };
          } },
          { text: "Іншим разом.", to: "start" }
        ]
      };
      npc.nodes[`comm_${c.id}`] = node;
      // Торг: три кроки надбавки; шанс не показується — лише шкала роздратування
      npc.nodes[`comm_${c.id}_haggle`] = {
        text: () => `«І скільки ж ви хочете?» Надбавка піде на ${{ gold: "золото", exp: "досвід", mixed: "золото, а де його немає — на досвід" }[haggleKind(c)] || "нагороду"} цього доручення. ` +
          "Що більше просите, то менше шансів на згоду, а кожна відмова дратує.",
        mood: save => commMood(save, c.giver),
        replies: [
          ...HAGGLE.steps.map((pct, step) => ({ text: `Попросити +${pct}% ${HAGGLE_WHAT[haggleKind(c)] || ""}`.trim(),
            show: save => !cstate(save).deal[c.id] && !commMood(save, c.giver).offended,
            action: save => {
              const r = commHaggle(save, c.id, step);
              if (!r.ok) return { text: r.reason, error: true, to: `comm_${c.id}` };
              if (r.agreed) return { text: `«Гаразд, +${r.pct}% — по руках.» Надбавку додано до нагороди цього доручення.`, to: `comm_${c.id}` };
              return r.offended
                ? { text: "«Досить! Сьогодні я з вами справ не маю.» Роздратування дійшло краю — доручень від нього до завтра не буде.", error: true, to: "start" }
                : { text: `«Ні, це забагато.» Роздратування: ${r.ticks} з ${HAGGLE.maxTicks}.`, error: true, to: `comm_${c.id}_haggle` };
            } })),
          { text: "Передумати.", to: `comm_${c.id}` }
        ]
      };
      if (c.choices) {
        npc.nodes[`comm_${c.id}_pick`] = {
          text: "Що берете?",
          get replies() {
            return [...choicesOf(c).map((ch, i) => ({ text: ch.text, action: save => {
              const r = commTurnIn(save, c.id, i);
              return r.ok ? { text: r.text, to: "start" } : { text: r.reason, error: true, to: `comm_${c.id}` };
            } })), { text: "Ще подумаю.", to: `comm_${c.id}` }];
          }
        };
      }
      if (!npc.commCounter) {                        // лічильник ліворуч від імені — один на NPC (усі його доручення)
        const old = npc.counter;
        npc.commCounter = true;
        const oldProgress = npc.progress;
        npc.counter = save => [old?.(save), commTimer(save, c.giver)].filter(Boolean).join(" · ");                 // поруч зі знаком — лише час
        npc.progress = save => [oldProgress?.(save), commCounter(save, c.giver)].filter(Boolean).join(" · ");     // у підказці знака — «3/10 · 42:10»
      }
    }
  }
  weave();

  // Досвід завдань теж росте від меду (quests.js → expBonusParts)
  RPG.EXP_BONUS_EXTRA?.push(save => (meadLeft(save) ? [{ label: "Квасірів мед", pct: MEAD.pct }] : []));

  Object.assign(RPG, {
    COMMISSIONS, COMM_PERKS: PERKS, HAMMER, HAGGLE, commMood, commHaggle, commHaggleKind: haggleKind, commHaggleChance: haggleChance, commBonusReward: bonusReward, commState: cstate, commTick, commOnKill, commAccept, commAbandon, commTurnIn, commChoices: choicesOf,
    commProgress, commCounter, commTimer, commQuestLog, commPopNotes, commGoldMult, commExpMult, commAfterBattle, commTravelMult, commFoeMods,
    commPriceMult, commFreeLeft: freeLeft, commDropHelp: dropHelp, commEnemyWhere: enemyWhere, commUseFree: useFree, commJumps, hammerHere, hammerReturn, commMeadLeft: meadLeft
  });
})(window.RPG);
