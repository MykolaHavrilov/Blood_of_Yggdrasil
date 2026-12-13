// ============================================================
// ДОВІДНИК ПРЕДМЕТІВ
// Тут лише опис речей. У сейві зберігається тільки ID (ключ).
// ID (ключ об'єкта) НІКОЛИ не перейменовуй — інакше старі сейви
// не знайдуть предмет. Назву, картинку, характеристики міняй вільно.
//
// stats   — бонуси, коли річ вдягнена. Можна вказувати і бойові
//           характеристики (attack, defense...), і атрибути (str, agi...).
// price   — базова вартість. Торговець продає за 150%, купує за 50%.
// noShop  — торговець цю річ НЕ продає (лише здобич з ворогів).
// rarity  — "rare" підсвічується в інвентарі.
// maxStack — скільки штук в одній клітинці: ресурси (матеріали) — MATERIAL_STACK = 10 000, зілля — POTION_STACK = 5 000.
//           Ті самі ліміти і в інвентарі, і в усіх скринях (character.js → CHEST_DEFAULTS, CRAFT_CHESTS).
// tier    — вид/клас речі: 1 — дерев'яна/лляна/мідна (з 1 рівня, біжутерія з 2),
//           2 — кам'яна/шкіряна/срібна (з 10 рівня), 3 — залізна/золота (з 20 рівня),
//           4 — сталева/платинова (з 30), 5 — двергська/самоцвітна (з 40), 6 — асгардська/сонячна (з 50),
//           7 — Іггдрасилева/зоряна (з 60).
// weaponType — тип основної зброї: sword, dagger, axe, bow, staff (див. data/skills.js).
//           Зброя 2 виду потребує володіння 10, 3–7 виду — володіння 20 (максимум).
// offType — річ для лівої руки: shield, quiver, orb, knife.
//           Що з чим можна тримати — див. OFFHAND_RULES нижче.
// icon    — іконка зі спрайт-листа: ["назва листа", номер клітинки].
//           Номер рахується зліва направо, згори вниз, починаючи з 0.
//           Немає icon — показується заглушка з назвою та кольором рідкості.
//           Рідкість (зламана…легендарна) малюється рамкою/світінням у CSS,
//           окремих картинок для рідкості не потрібно.
// effect  — для зілля: healHp / healMp (одиниці),
//           healHpPct / healMpPct (частка від максимуму: 0.5 = 50%).
// ============================================================

(function (RPG) {
const MATERIAL_STACK = 10000;   // ресурсів в одній клітинці (інвентар і скрині)
const POTION_STACK = 5000;     // зілля в одній клітинці (інвентар і скрині)
// Папка зі спрайт-листами предметів (шлях рахує core.js від кореня гри)
const IMG_BASE = RPG.asset("assets/img/items/");

// ---------- СПРАЙТ-ЛИСТИ ПРЕДМЕТІВ ----------
// Кожна клітинка 128×128 px, між клітинками 2 px. cols/rows — сітка листа.
// Новий предмет: домалюй іконку в потрібний лист і вкажи її номер у полі icon.
const ICON_SIZE = 128;
const ICON_GAP = 2;
const ICON_EXT = ".webp";
const ICON_SHEETS = {
  weapon_mainHand: { cols: 6, rows: 3 },   // мечі, кинджали / сокири, луки / посохи
  weapon_offHand:  { cols: 4, rows: 3 },   // щити, колчани, сфери, малі кинджали
  armor:           { cols: 5, rows: 3 },   // рядки: льон, шкіра, залізо; стовпці: голова…взуття
  accessory:       { cols: 3, rows: 4 },   // рядки: кільця, амулети, сережки, комплект слизу; стовпці: мідь, срібло, золото
  material:        { cols: 3, rows: 2 },
  consumable:      { cols: 4, rows: 2 }
};

// CSS для показу однієї клітинки спрайт-листа в КВАДРАТНОМУ елементі будь-якого розміру
// (відсотки, тож працює і в слоті інвентаря, і в маленькій іконці).
function spriteStyle(url, cols, rows, size, gap, index) {
  const col = index % cols;
  const row = Math.floor(index / cols);
  const w = cols * size + (cols - 1) * gap;
  const h = rows * size + (rows - 1) * gap;
  const px = w > size ? (col * (size + gap)) / (w - size) * 100 : 0;
  const py = h > size ? (row * (size + gap)) / (h - size) * 100 : 0;
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: `${(w / size) * 100}% ${(h / size) * 100}%`,
    backgroundPosition: `${px}% ${py}%`,
    backgroundRepeat: "no-repeat"
  };
}

// Слоти екіпірування
// Слоти екіпірування (12) — у такому порядку показуються в грі
const SLOTS = {
  mainHand: "Права рука (зброя)",
  offHand: "Ліва рука",
  head: "Голова",
  chest: "Тіло",
  legs: "Штани",
  hands: "Наручі",
  feet: "Взуття",
  earring1: "Сережка 1",
  ring1: "Кільце 1",
  amulet: "Амулет",
  ring2: "Кільце 2",
  earring2: "Сережка 2",
  // Артефакти (data/artifacts.js) — лише в героїв з професією
  artifact1: "Артефакт 1",
  artifact2: "Артефакт 2",
  artifact3: "Артефакт 3",
  artifact4: "Артефакт 4"
};
// Кільця й сережки можна носити по дві: slot предмета → слоти персонажа
const SLOT_GROUPS = {
  ring: ["ring1", "ring2"],
  earring: ["earring1", "earring2"],
  artifact: ["artifact1", "artifact2", "artifact3", "artifact4"]
};
function slotsFor(itemSlot) {
  return SLOT_GROUPS[itemSlot] || (itemSlot ? [itemSlot] : []);
}

// Назви характеристик для відображення в інтерфейсі
const STAT_NAMES = {
  hp: "Здоров'я",
  mp: "Мана",
  attack: "Атака",
  magic: "Сила магії",
  defense: "Захист",
  magicDefense: "Магічний захист",
  speed: "Швидкість",
  crit: "Шанс криту, %",
  critDmg: "Сила криту, %",
  attackPct: "Атака й сила магії, %",
  atkPct: "Атака, %",
  magicPct: "Сила магії, %",
  defensePct: "Захист, %",
  magicDefensePct: "Магічний захист, %",
  hpPct: "Здоров'я, %",
  hpRegenPct: "Відновлення HP, % за 1 с",
  mpRegenPct: "Відновлення MP, % за 1 с",
  blockPhys: "Блок фіз. шкоди, %",
  blockMag: "Блок маг. шкоди, %",
  attackSpeedPct: "Швидкість атаки (володіння), %",
  skillPct: "Сила навичок, %",
  dodge: "Ухилення, %",
  accuracy: "Точність",
  ccRes: "Стійкість до контролю, %",
  critRes: "Стійкість до криту, %",
  luck: "Удача",
  hpRegen: "Відновлення HP за 1 с",
  mpRegen: "Відновлення MP за 1 с",
  str: "Сила",
  agi: "Спритність",
  int: "Інтелект",
  vit: "Витривалість",
  spi: "Дух"
};

// ---------- ПРАВА + ЛІВА РУКА ----------
// Що можна тримати в лівій руці залежно від зброї в правій.
// Ключ — weaponType зброї в правій руці (none — права рука вільна).
// Ліва рука завжди може бути вільною.
const OFFHAND_RULES = {
  sword:  ["shield", "knife"],
  axe:    ["shield", "knife"],
  dagger: ["orb", "knife"],
  bow:    ["quiver"],
  staff:  ["orb", "knife"],
  none:   ["shield", "quiver", "orb", "knife"]
};
const OFF_TYPE_NAMES = { shield: "щит", quiver: "колчан", orb: "сферу", knife: "малий кинджал", axe: "другу сокиру" };
const MAIN_WITH_NAMES = {
  sword: "З мечем", axe: "Із сокирою", dagger: "З кинджалом",
  bow: "З луком", staff: "З посохом", none: "З вільною правою рукою"
};

// Чи можна тримати річ типу offType у лівій руці, коли в правій mainType
function offHandAllowed(mainType, offType) {
  const allowed = OFFHAND_RULES[mainType || "none"];
  return !allowed || allowed.includes(offType);   // невідомий тип зброї — без обмежень
}

// Пояснення для гравця, напр. "З луком у лівій руці можна тримати лише колчан."
function offHandRuleText(mainType) {
  const key = mainType || "none";
  const names = (OFFHAND_RULES[key] || []).map(t => OFF_TYPE_NAMES[t] || t);
  const list = names.length > 1 ? names.slice(0, -1).join(", ") + " або " + names[names.length - 1] : names[0];
  return `${MAIN_WITH_NAMES[key] || "З цією зброєю"} у лівій руці можна тримати лише ${list}.`;
}

// Необов'язкове поле classes: ["knight"] — предмет лише для цих професій.
// Без нього предмет підходить усім.

const ITEMS = {
  // ---------- ОСНОВНА ЗБРОЯ (права рука) ----------
  sword_t1: {
    name: "Дерев'яний меч", icon: ["weapon_mainHand", 0],
    type: "weapon", slot: "mainHand", tier: 1, levelReq: 1, price: 12, weaponType: "sword",
    stats: { attack: 5, crit: 1 },
    description: "Тренувальний меч зі звичайного дерева."
  },
  sword_t2: {
    name: "Кам'яний меч", icon: ["weapon_mainHand", 1],
    type: "weapon", slot: "mainHand", tier: 2, levelReq: 10, price: 180, weaponType: "sword",
    stats: { attack: 20, crit: 2 },
    description: "Важкий меч із тесаного каменю."
  },
  sword_t3: {
    name: "Залізний меч", icon: ["weapon_mainHand", 2],
    type: "weapon", slot: "mainHand", tier: 3, levelReq: 20, price: 900, weaponType: "sword", noShop: true,
    stats: { attack: 40, crit: 3 },
    description: "Надійний залізний клинок."
  },
  dagger_t1: {
    name: "Дерев'яний кинджал", icon: ["weapon_mainHand", 3],
    type: "weapon", slot: "mainHand", tier: 1, levelReq: 1, price: 12, weaponType: "dagger",
    stats: { attack: 4, crit: 3, speed: 1 },
    description: "Легкий дерев'яний кинджал."
  },
  dagger_t2: {
    name: "Кам'яний кинджал", icon: ["weapon_mainHand", 4],
    type: "weapon", slot: "mainHand", tier: 2, levelReq: 10, price: 170, weaponType: "dagger",
    stats: { attack: 15, crit: 5, speed: 2 },
    description: "Гострий кремінний кинджал."
  },
  dagger_t3: {
    name: "Залізний кинджал", icon: ["weapon_mainHand", 5],
    type: "weapon", slot: "mainHand", tier: 3, levelReq: 20, price: 850, weaponType: "dagger", noShop: true,
    stats: { attack: 30, crit: 8, speed: 3 },
    description: "Залізний кинджал — швидкий і підступний."
  },
  axe_t1: {
    name: "Дерев'яна сокира", icon: ["weapon_mainHand", 6],
    type: "weapon", slot: "mainHand", tier: 1, levelReq: 1, price: 14, weaponType: "axe",
    stats: { attack: 7, str: 1, speed: -1 },
    description: "Груба дерев'яна сокира — б'є сильно, але повільно."
  },
  axe_t2: {
    name: "Кам'яна сокира", icon: ["weapon_mainHand", 7],
    type: "weapon", slot: "mainHand", tier: 2, levelReq: 10, price: 190, weaponType: "axe",
    stats: { attack: 26, str: 2, speed: -1 },
    description: "Кам'яна сокира з важким обухом."
  },
  axe_t3: {
    name: "Залізна сокира", icon: ["weapon_mainHand", 8],
    type: "weapon", slot: "mainHand", tier: 3, levelReq: 20, price: 950, weaponType: "axe", noShop: true,
    stats: { attack: 50, str: 3, speed: -2 },
    description: "Залізна сокира лісоруба-воїна."
  },
  bow_t1: {
    name: "Дерев'яний лук", icon: ["weapon_mainHand", 9],
    type: "weapon", slot: "mainHand", tier: 1, levelReq: 1, price: 14, weaponType: "bow",
    stats: { attack: 5, crit: 2, speed: 1 },
    description: "Простий дерев'яний лук."
  },
  bow_t2: {
    name: "Кам'яний лук", icon: ["weapon_mainHand", 10],
    type: "weapon", slot: "mainHand", tier: 2, levelReq: 10, price: 190, weaponType: "bow",
    stats: { attack: 19, crit: 3, speed: 2 },
    description: "Лук із кам'яними вістрями стріл."
  },
  bow_t3: {
    name: "Залізний лук", icon: ["weapon_mainHand", 11],
    type: "weapon", slot: "mainHand", tier: 3, levelReq: 20, price: 950, weaponType: "bow", noShop: true,
    stats: { attack: 38, crit: 4, speed: 3 },
    description: "Лук, окутий залізом."
  },
  staff_t1: {
    name: "Дерев'яний посох", icon: ["weapon_mainHand", 12],
    type: "weapon", slot: "mainHand", tier: 1, levelReq: 1, price: 14, weaponType: "staff",
    stats: { attack: 1, magic: 6, mp: 10, int: 1 },
    description: "Дерев'яний посох учня. Чари — лише ті, що стоять у черзі дій; інакше б'є як палиця."
  },
  staff_t2: {
    name: "Кам'яний посох", icon: ["weapon_mainHand", 13],
    type: "weapon", slot: "mainHand", tier: 2, levelReq: 10, price: 190, weaponType: "staff",
    stats: { attack: 3, magic: 22, mp: 30, int: 2 },
    description: "Кам'яний посох з рунами."
  },
  staff_t3: {
    name: "Залізний посох", icon: ["weapon_mainHand", 14],
    type: "weapon", slot: "mainHand", tier: 3, levelReq: 20, price: 950, weaponType: "staff", noShop: true,
    stats: { attack: 6, magic: 44, mp: 60, int: 3 },
    description: "Залізний посох бойового мага."
  },

  // ---------- ДРУГА РУКА ----------
  shield_t1: {
    name: "Дерев'яний щит", icon: ["weapon_offHand", 0],
    type: "shield", slot: "offHand", tier: 1, levelReq: 1, price: 12, offType: "shield",
    stats: { defense: 3, blockPhys: 8 },
    description: "Легкий щит із дощок."
  },
  shield_t2: {
    name: "Шкіряний щит", icon: ["weapon_offHand", 1],
    type: "shield", slot: "offHand", tier: 2, levelReq: 10, price: 160, offType: "shield",
    stats: { defense: 12, blockPhys: 12 },
    description: "Щит, обтягнутий товстою шкірою."
  },
  shield_t3: {
    name: "Залізний щит", icon: ["weapon_offHand", 2],
    type: "shield", slot: "offHand", tier: 3, levelReq: 20, price: 800, offType: "shield", noShop: true,
    stats: { defense: 24, blockPhys: 16 },
    description: "Важкий залізний щит."
  },
  quiver_t1: {
    name: "Полотняний колчан", icon: ["weapon_offHand", 3],
    type: "offhand", slot: "offHand", tier: 1, levelReq: 1, price: 10, offType: "quiver",
    stats: { attack: 2, speed: 1 },
    description: "Колчан для стріл. Тримають з луком або з вільною правою рукою."
  },
  quiver_t2: {
    name: "Шкіряний колчан", icon: ["weapon_offHand", 4],
    type: "offhand", slot: "offHand", tier: 2, levelReq: 10, price: 150, offType: "quiver",
    stats: { attack: 7, speed: 2 },
    description: "Шкіряний колчан — стріли під рукою. З луком або з вільною правою рукою."
  },
  quiver_t3: {
    name: "Окутий колчан", icon: ["weapon_offHand", 5],
    type: "offhand", slot: "offHand", tier: 3, levelReq: 20, price: 750, offType: "quiver", noShop: true,
    stats: { attack: 14, speed: 3 },
    description: "Окутий колчан для бойових стріл. З луком або з вільною правою рукою."
  },
  orb_t1: {
    name: "Скляна сфера", icon: ["weapon_offHand", 6],
    type: "offhand", slot: "offHand", tier: 1, levelReq: 1, price: 12, offType: "orb",
    stats: { magic: 3, mp: 10, mpRegen: 0.5 },
    description: "Скляна куля, що тихо світиться."
  },
  orb_t2: {
    name: "Лазурна сфера", icon: ["weapon_offHand", 7],
    type: "offhand", slot: "offHand", tier: 2, levelReq: 10, price: 160, offType: "orb",
    stats: { magic: 11, mp: 30, mpRegen: 1 },
    description: "Лазурна сфера з магічними рунами."
  },
  orb_t3: {
    name: "Оніксова сфера", icon: ["weapon_offHand", 8],
    type: "offhand", slot: "offHand", tier: 3, levelReq: 20, price: 800, offType: "orb", noShop: true,
    stats: { magic: 22, mp: 60, mpRegen: 2 },
    description: "Оніксова сфера в залізній оправі."
  },
  knife_t1: {
    name: "Дерев'яний малий кинджал", icon: ["weapon_offHand", 9],
    type: "offhand", slot: "offHand", tier: 1, levelReq: 1, price: 10, offType: "knife",
    stats: { attack: 2, crit: 2 },
    description: "Короткий клинок для лівої руки."
  },
  knife_t2: {
    name: "Кам'яний малий кинджал", icon: ["weapon_offHand", 10],
    type: "offhand", slot: "offHand", tier: 2, levelReq: 10, price: 150, offType: "knife",
    stats: { attack: 8, crit: 3 },
    description: "Кремінний ніж для лівої руки."
  },
  knife_t3: {
    name: "Залізний малий кинджал", icon: ["weapon_offHand", 11],
    type: "offhand", slot: "offHand", tier: 3, levelReq: 20, price: 750, offType: "knife", noShop: true,
    stats: { attack: 16, crit: 5 },
    description: "Залізний малий кинджал для лівої руки."
  },

  // ---------- БРОНЯ ----------
  linen_head: {
    name: "Лляна шапка", icon: ["armor", 0],
    type: "armor", slot: "head", tier: 1, levelReq: 1, price: 6, set: "linen",
    stats: { defense: 1, hp: 5 },
    description: "Частина лляного комплекту."
  },
  linen_chest: {
    name: "Лляна сорочка", icon: ["armor", 1],
    type: "armor", slot: "chest", tier: 1, levelReq: 1, price: 10, set: "linen",
    stats: { defense: 2, hp: 10 },
    description: "Частина лляного комплекту."
  },
  linen_legs: {
    name: "Лляні штани", icon: ["armor", 2],
    type: "armor", slot: "legs", tier: 1, levelReq: 1, price: 8, set: "linen",
    stats: { defense: 1, hp: 5 },
    description: "Частина лляного комплекту."
  },
  linen_hands: {
    name: "Лляні наручі", icon: ["armor", 3],
    type: "armor", slot: "hands", tier: 1, levelReq: 1, price: 6, set: "linen",
    stats: { defense: 1, attack: 1 },
    description: "Частина лляного комплекту."
  },
  linen_feet: {
    name: "Лляні черевики", icon: ["armor", 4],
    type: "armor", slot: "feet", tier: 1, levelReq: 1, price: 8, set: "linen",
    stats: { defense: 1, speed: 1 },
    description: "Частина лляного комплекту."
  },
  leather_head: {
    name: "Шкіряна шапка", icon: ["armor", 5],
    type: "armor", slot: "head", tier: 2, levelReq: 10, price: 90, set: "leather",
    stats: { defense: 5, hp: 20 },
    description: "Частина шкіряного комплекту."
  },
  leather_chest: {
    name: "Шкіряна куртка", icon: ["armor", 6],
    type: "armor", slot: "chest", tier: 2, levelReq: 10, price: 150, set: "leather",
    stats: { defense: 9, hp: 35 },
    description: "Частина шкіряного комплекту."
  },
  leather_legs: {
    name: "Шкіряні штани", icon: ["armor", 7],
    type: "armor", slot: "legs", tier: 2, levelReq: 10, price: 110, set: "leather",
    stats: { defense: 6, hp: 25 },
    description: "Частина шкіряного комплекту."
  },
  leather_hands: {
    name: "Шкіряні наручі", icon: ["armor", 8],
    type: "armor", slot: "hands", tier: 2, levelReq: 10, price: 90, set: "leather",
    stats: { defense: 4, attack: 3 },
    description: "Частина шкіряного комплекту."
  },
  leather_feet: {
    name: "Шкіряні чоботи", icon: ["armor", 9],
    type: "armor", slot: "feet", tier: 2, levelReq: 10, price: 100, set: "leather",
    stats: { defense: 4, speed: 2 },
    description: "Частина шкіряного комплекту."
  },
  iron_head: {
    name: "Залізний шолом", icon: ["armor", 10],
    type: "armor", slot: "head", tier: 3, levelReq: 20, price: 450, set: "iron", noShop: true,
    stats: { defense: 10, hp: 40 },
    description: "Частина залізного комплекту."
  },
  iron_chest: {
    name: "Залізна кіраса", icon: ["armor", 11],
    type: "armor", slot: "chest", tier: 3, levelReq: 20, price: 750, set: "iron", noShop: true,
    stats: { defense: 18, hp: 70 },
    description: "Частина залізного комплекту."
  },
  iron_legs: {
    name: "Залізні поножі", icon: ["armor", 12],
    type: "armor", slot: "legs", tier: 3, levelReq: 20, price: 550, set: "iron", noShop: true,
    stats: { defense: 12, hp: 50 },
    description: "Частина залізного комплекту."
  },
  iron_hands: {
    name: "Залізні наручі", icon: ["armor", 13],
    type: "armor", slot: "hands", tier: 3, levelReq: 20, price: 450, set: "iron", noShop: true,
    stats: { defense: 8, attack: 6 },
    description: "Частина залізного комплекту."
  },
  iron_feet: {
    name: "Залізні чоботи", icon: ["armor", 14],
    type: "armor", slot: "feet", tier: 3, levelReq: 20, price: 500, set: "iron", noShop: true,
    stats: { defense: 8, speed: 3 },
    description: "Частина залізного комплекту."
  },

  // ---------- БІЖУТЕРІЯ ----------
  ring_t1: {
    name: "Мідне кільце", icon: ["accessory", 0],
    type: "accessory", slot: "ring", tier: 1, levelReq: 2, price: 30, noShop: true,
    stats: { crit: 2 },
    description: "Кільце з невеликим бонусом. Можна носити два кільця."
  },
  ring_t2: {
    name: "Срібне кільце", icon: ["accessory", 1],
    type: "accessory", slot: "ring", tier: 2, levelReq: 10, price: 250, noShop: true,
    stats: { crit: 3, str: 2 },
    description: "Кільце з невеликим бонусом. Можна носити два кільця."
  },
  ring_t3: {
    name: "Золоте кільце", icon: ["accessory", 2],
    type: "accessory", slot: "ring", tier: 3, levelReq: 20, price: 1200, noShop: true,
    stats: { crit: 5, str: 4 },
    description: "Кільце з невеликим бонусом. Можна носити два кільця."
  },
  amulet_t1: {
    name: "Мідний амулет", icon: ["accessory", 3],
    type: "accessory", slot: "amulet", tier: 1, levelReq: 2, price: 30, noShop: true,
    stats: { hp: 15, spi: 1 },
    description: "Амулет на шиї."
  },
  amulet_t2: {
    name: "Срібний амулет", icon: ["accessory", 4],
    type: "accessory", slot: "amulet", tier: 2, levelReq: 10, price: 250, noShop: true,
    stats: { hp: 50, spi: 3 },
    description: "Амулет на шиї."
  },
  amulet_t3: {
    name: "Золотий амулет", icon: ["accessory", 5],
    type: "accessory", slot: "amulet", tier: 3, levelReq: 20, price: 1200, noShop: true,
    stats: { hp: 100, spi: 5 },
    description: "Амулет на шиї."
  },
  earring_t1: {
    name: "Мідна сережка", icon: ["accessory", 6],
    type: "accessory", slot: "earring", tier: 1, levelReq: 2, price: 30, noShop: true,
    stats: { mp: 10, dodge: 1 },
    description: "Сережка з невеликим бонусом. Можна носити дві сережки."
  },
  earring_t2: {
    name: "Срібна сережка", icon: ["accessory", 7],
    type: "accessory", slot: "earring", tier: 2, levelReq: 10, price: 250, noShop: true,
    stats: { mp: 30, dodge: 2 },
    description: "Сережка з невеликим бонусом. Можна носити дві сережки."
  },
  earring_t3: {
    name: "Золота сережка", icon: ["accessory", 8],
    type: "accessory", slot: "earring", tier: 3, levelReq: 20, price: 1200, noShop: true,
    stats: { mp: 60, dodge: 4 },
    description: "Сережка з невеликим бонусом. Можна носити дві сережки."
  },

  // ---------- РЕЧІ 4–7 ВИДУ (30 / 40 / 50 / 60 рівень) ----------
  // 4 — сталь ванів (Ванагейм), 5 — двергська сталь (Свартальвгейм), 6 — небесний метал Асгарду,
  // 7 — серцевина Іггдрасиля. Основні характеристики — від 3 виду ×1,6 / ×2,3 / ×3,1 / ×4;
  // крит, швидкість, ухилення, реген мани, інтелект — +1 за кожен вид понад 3 (крит кинджала +2, блок щита +2).
  // Лише здобич (4 вид — вороги й боси 29–30 рівня Альвгейму; 5–7 — вороги майбутніх світів).
  // Іконки — assets/images/items/icon_<id>.webp (ICON_FILES нижче); промти — H:\Game_NEW\Предмети t4-t7 - *.txt.
  // --- 4 вид: Сталь ванів (30 рівень) ---
  sword_t4: {
    name: "Сталевий меч",
    type: "weapon", slot: "mainHand", tier: 4, levelReq: 30, price: 2700, weaponType: "sword", noShop: true,
    stats: { attack: 64, crit: 4 },
    description: "Клинок ванських ковалів, загартований у морській воді Ноатуну. По лезу біжать хвилясті візерунки, мов брижі на воді."
  },
  axe_t4: {
    name: "Сталева сокира",
    type: "weapon", slot: "mainHand", tier: 4, levelReq: 30, price: 2850, weaponType: "axe", noShop: true,
    stats: { attack: 80, str: 5, speed: -2 },
    description: "Бородата сокира ванів: нею рубали дуби на кораблі Ньорда. Лезо прикрашене колоссям Фрейра."
  },
  dagger_t4: {
    name: "Сталевий кинджал",
    type: "weapon", slot: "mainHand", tier: 4, levelReq: 30, price: 2550, weaponType: "dagger", noShop: true,
    stats: { attack: 48, crit: 10, speed: 4 },
    description: "Вузький клинок-листок мисливців Ванагейму — тонкий, як очеретина з Туманних мочарів."
  },
  bow_t4: {
    name: "Сталевий лук",
    type: "weapon", slot: "mainHand", tier: 4, levelReq: 30, price: 2850, weaponType: "bow", noShop: true,
    stats: { attack: 61, crit: 5, speed: 4 },
    description: "Тисовий лук зі сталевими накладками. Ванські ловчі б'ють із нього крізь морський туман."
  },
  staff_t4: {
    name: "Сталевий посох",
    type: "weapon", slot: "mainHand", tier: 4, levelReq: 30, price: 2850, weaponType: "staff", noShop: true,
    stats: { attack: 10, magic: 70, mp: 96, int: 4 },
    description: "Посох ванських вельв із плавника, окутий сталевими кільцями. У навершя — пагін, що не в'яне."
  },
  shield_t4: {
    name: "Сталевий щит",
    type: "shield", slot: "offHand", tier: 4, levelReq: 30, price: 2400, offType: "shield", noShop: true,
    stats: { defense: 38, blockPhys: 18 },
    description: "Круглий щит з умбоном, кований на березі Ноатуну. Його сталевий край витримує удар хвилі."
  },
  knife_t4: {
    name: "Сталевий малий кинджал",
    type: "offhand", slot: "offHand", tier: 4, levelReq: 30, price: 2250, offType: "knife", noShop: true,
    stats: { attack: 26, crit: 6 },
    description: "Короткий сакс для лівої руки: ваніри беруть його і на полювання, і на жнива."
  },
  quiver_t4: {
    name: "Сталевий колчан",
    type: "offhand", slot: "offHand", tier: 4, levelReq: 30, price: 2250, offType: "quiver", noShop: true,
    stats: { attack: 22, speed: 4 },
    description: "Колчан, окутий сталевими смугами. Стріли в ньому оперені пір'ям чайок із Бухти Ран."
  },
  orb_t4: {
    name: "Бурштинова сфера",
    type: "offhand", slot: "offHand", tier: 4, levelReq: 30, price: 2400, offType: "orb", noShop: true,
    stats: { magic: 35, mp: 96, mpRegen: 3 },
    description: "Сфера з бурштину — застиглих сліз Фрейї, що шукала свого чоловіка. Усередині мерехтить тепле світло."
  },
  steel_head: {
    name: "Сталевий шолом",
    type: "armor", slot: "head", tier: 4, levelReq: 30, price: 1350, set: "steel", noShop: true,
    stats: { defense: 16, hp: 64 },
    description: "Шолом із наносником, як у вартових Бухти Ран. Частина сталевого комплекту ванів."
  },
  steel_chest: {
    name: "Сталева кольчуга",
    type: "armor", slot: "chest", tier: 4, levelReq: 30, price: 2250, set: "steel", noShop: true,
    stats: { defense: 29, hp: 112 },
    description: "Дрібне сталеве плетиво під накидкою кольору морської хвилі — легша за залізну кірасу, а тримає краще. Частина сталевого комплекту ванів."
  },
  steel_legs: {
    name: "Сталеві поножі",
    type: "armor", slot: "legs", tier: 4, levelReq: 30, price: 1650, set: "steel", noShop: true,
    stats: { defense: 19, hp: 80 },
    description: "Кольчужні поножі з наколінниками-мушлями. Частина сталевого комплекту ванів."
  },
  steel_hands: {
    name: "Сталеві наручі",
    type: "armor", slot: "hands", tier: 4, levelReq: 30, price: 1350, set: "steel", noShop: true,
    stats: { defense: 13, attack: 10 },
    description: "Сталеві наручі з хвилястим карбуванням. Частина сталевого комплекту ванів."
  },
  steel_feet: {
    name: "Сталеві чоботи",
    type: "armor", slot: "feet", tier: 4, levelReq: 30, price: 1500, set: "steel", noShop: true,
    stats: { defense: 13, speed: 4 },
    description: "Чоботи зі сталевими пластинами, просочені смолою від морської води. Частина сталевого комплекту ванів."
  },
  ring_t4: {
    name: "Платинове кільце",
    type: "accessory", slot: "ring", tier: 4, levelReq: 30, price: 3600, noShop: true,
    stats: { crit: 6, str: 6 },
    description: "Кільце з білої платини, що її ваніри добувають на дні моря. Можна носити два кільця."
  },
  amulet_t4: {
    name: "Платиновий амулет",
    type: "accessory", slot: "amulet", tier: 4, levelReq: 30, price: 3600, noShop: true,
    stats: { hp: 160, spi: 8 },
    description: "Платиновий амулет із колоском і хвилею — знаками Фрейра й Ньорда."
  },
  earring_t4: {
    name: "Платинова сережка",
    type: "accessory", slot: "earring", tier: 4, levelReq: 30, price: 3600, noShop: true,
    stats: { mp: 96, dodge: 5 },
    description: "Платинова сережка з перлиною з Бухти Ран. Можна носити дві сережки."
  },
  // --- 5 вид: Двергська сталь (40 рівень) ---
  sword_t5: {
    name: "Двергський меч",
    type: "weapon", slot: "mainHand", tier: 5, levelReq: 40, price: 6750, weaponType: "sword", noShop: true,
    stats: { attack: 92, crit: 5 },
    description: "Чорна сталь із кузень Брокка й Ейтрі. Руни на лезі розжарюються, мов горно, коли меч рубає."
  },
  axe_t5: {
    name: "Двергська сокира",
    type: "weapon", slot: "mainHand", tier: 5, levelReq: 40, price: 7100, weaponType: "axe", noShop: true,
    stats: { attack: 115, str: 7, speed: -2 },
    description: "Важка двосічна сокира свартальвів. Кажуть, її гартували в тій самій печі, де народився Мйольнір."
  },
  dagger_t5: {
    name: "Двергський кинджал",
    type: "weapon", slot: "mainHand", tier: 5, levelReq: 40, price: 6400, weaponType: "dagger", noShop: true,
    stats: { attack: 69, crit: 12, speed: 5 },
    description: "Кинджал підземних майстрів, гострий настільки, що ріже камінь, як сир."
  },
  bow_t5: {
    name: "Двергський лук",
    type: "weapon", slot: "mainHand", tier: 5, levelReq: 40, price: 7100, weaponType: "bow", noShop: true,
    stats: { attack: 87, crit: 6, speed: 5 },
    description: "Короткий лук із рогу й чорної сталі: свартальви стріляють із нього в тісних штольнях."
  },
  staff_t5: {
    name: "Двергський посох",
    type: "weapon", slot: "mainHand", tier: 5, levelReq: 40, price: 7100, weaponType: "staff", noShop: true,
    stats: { attack: 14, magic: 101, mp: 138, int: 5 },
    description: "Посох рунних майстрів Нідавелліру. У кованій клітці навершя жевріє самоцвіт, у якому ще живе вогонь горна."
  },
  shield_t5: {
    name: "Двергський щит",
    type: "shield", slot: "offHand", tier: 5, levelReq: 40, price: 6000, offType: "shield", noShop: true,
    stats: { defense: 55, blockPhys: 20 },
    description: "Щит із чорної сталі в колі рун захисту, з молотом і ковадлом посередині. Важкий, як гірська брила, і такий самий надійний."
  },
  knife_t5: {
    name: "Двергський малий кинджал",
    type: "offhand", slot: "offHand", tier: 5, levelReq: 40, price: 5600, offType: "knife", noShop: true,
    stats: { attack: 37, crit: 7 },
    description: "Ніж-кайло гірника: ним свартальви виколупують самоцвіти з породи, а в бою — щілини в броні."
  },
  quiver_t5: {
    name: "Двергський колчан",
    type: "offhand", slot: "offHand", tier: 5, levelReq: 40, price: 5600, offType: "quiver", noShop: true,
    stats: { attack: 32, speed: 5 },
    description: "Колчан зі шкіри печерного ящура на мідних заклепках. Наконечники стріл покриті рунами."
  },
  orb_t5: {
    name: "Криштальна сфера",
    type: "offhand", slot: "offHand", tier: 5, levelReq: 40, price: 6000, offType: "orb", noShop: true,
    stats: { magic: 51, mp: 138, mpRegen: 4 },
    description: "Гірський кришталь із печер Андварі. У його гранях застиг холодний блиск підземних скарбів."
  },
  dwarf_head: {
    name: "Двергський шолом",
    type: "armor", slot: "head", tier: 5, levelReq: 40, price: 3400, set: "dwarf", noShop: true,
    stats: { defense: 23, hp: 92 },
    description: "Шолом із масивним наличником і рунною смугою над очима. Частина двергського комплекту."
  },
  dwarf_chest: {
    name: "Двергська кіраса",
    type: "armor", slot: "chest", tier: 5, levelReq: 40, price: 5600, set: "dwarf", noShop: true,
    stats: { defense: 41, hp: 161 },
    description: "Пластини чорної сталі на золотих заклепках. Свартальви кажуть: вона перекує удар на тиху луну. Частина двергського комплекту."
  },
  dwarf_legs: {
    name: "Двергські поножі",
    type: "armor", slot: "legs", tier: 5, levelReq: 40, price: 4100, set: "dwarf", noShop: true,
    stats: { defense: 28, hp: 115 },
    description: "Ковані поножі з вогнетривкої сталі. Частина двергського комплекту."
  },
  dwarf_hands: {
    name: "Двергські наручі",
    type: "armor", slot: "hands", tier: 5, levelReq: 40, price: 3400, set: "dwarf", noShop: true,
    stats: { defense: 18, attack: 14 },
    description: "Латні наручі коваля з мідними кісточками. Частина двергського комплекту."
  },
  dwarf_feet: {
    name: "Двергські чоботи",
    type: "armor", slot: "feet", tier: 5, levelReq: 40, price: 3750, set: "dwarf", noShop: true,
    stats: { defense: 18, speed: 5 },
    description: "Важкі чоботи з окутими носками, щоб не боятися ні каменю, ні лави. Частина двергського комплекту."
  },
  ring_t5: {
    name: "Самоцвітне кільце",
    type: "accessory", slot: "ring", tier: 5, levelReq: 40, price: 9000, noShop: true,
    stats: { crit: 7, str: 9 },
    description: "Перстень із червоним самоцвітом із глибин Нідавелліру. Можна носити два кільця."
  },
  amulet_t5: {
    name: "Самоцвітний амулет",
    type: "accessory", slot: "amulet", tier: 5, levelReq: 40, price: 9000, noShop: true,
    stats: { hp: 230, spi: 12 },
    description: "Самоцвіт у кованій золотій оправі зі знаком молота — оберіг двергів."
  },
  earring_t5: {
    name: "Самоцвітна сережка",
    type: "accessory", slot: "earring", tier: 5, levelReq: 40, price: 9000, noShop: true,
    stats: { mp: 138, dodge: 6 },
    description: "Сережка з крапелькою смарагду, добутого при світлі горна. Можна носити дві сережки."
  },
  // --- 4+ вид: Штормова сталь (45 рівень; рішення користувача 2026-11-21) ---
  // Сталь ванів, перекована в штормах Ньорда. Сила — посередині між 5 і 6 видом, носить будь-яка професія.
  // Лише кування за кресленням (data/profsets.js → STORM_BLUEPRINT; креслення — з босів світів 6–7).
  // Своїх іконок ще немає — iconFile бере іконку сталі ванів; промти — H:\Game_NEW\Предмети t4+ - Штормова сталь - *.txt.
  storm_sword: {
    name: "Штормовий меч", iconFile: "sword_t4",
    type: "weapon", slot: "mainHand", tier: 4, improved: true, levelReq: 45, price: 10800, weaponType: "sword", noShop: true,
    stats: { attack: 108, crit: 6 },
    description: "Сталь ванів, перекована на палубі під час шторму: Ньорд гасив розпечене лезо хвилею. По клинку біжать сині блискавки, мов гребені валів."
  },
  storm_axe: {
    name: "Штормова сокира", iconFile: "axe_t4",
    type: "weapon", slot: "mainHand", tier: 4, improved: true, levelReq: 45, price: 11400, weaponType: "axe", noShop: true,
    stats: { attack: 135, str: 8, speed: -2 },
    description: "Бородата сокира з обухом, окутим двергською сталлю. Кажуть, нею рубають щогли, коли буря тягне корабель на скелі."
  },
  storm_dagger: {
    name: "Штормовий кинджал", iconFile: "dagger_t4",
    type: "weapon", slot: "mainHand", tier: 4, improved: true, levelReq: 45, price: 10200, weaponType: "dagger", noShop: true,
    stats: { attack: 81, crit: 13, speed: 6 },
    description: "Тонкий клинок, вигнутий, як хвиля перед ударом об берег. Б'є швидко й без звуку — як блискавка вдалині."
  },
  storm_bow: {
    name: "Штормовий лук", iconFile: "bow_t4",
    type: "weapon", slot: "mainHand", tier: 4, improved: true, levelReq: 45, price: 11400, weaponType: "bow", noShop: true,
    stats: { attack: 103, crit: 7, speed: 6 },
    description: "Тис і залізне дерево, стягнуті штормовою сталлю. Тятива гуде на вітрі, а стріла летить крізь зливу, не збиваючись."
  },
  storm_staff: {
    name: "Штормовий посох", iconFile: "staff_t4",
    type: "weapon", slot: "mainHand", tier: 4, improved: true, levelReq: 45, price: 11400, weaponType: "staff", noShop: true,
    stats: { attack: 17, magic: 119, mp: 162, int: 6 },
    description: "Посох морських вельв: у навершя вкуто рунний самоцвіт, у якому, кажуть, замкнено одну блискавку Ньордової бурі."
  },
  storm_shield: {
    name: "Штормовий щит", iconFile: "shield_t4",
    type: "shield", slot: "offHand", tier: 4, improved: true, levelReq: 45, price: 9600, offType: "shield", noShop: true,
    stats: { defense: 65, blockPhys: 21 },
    description: "Круглий щит з умбоном із двергської сталі. Його край витримує не одну хвилю — цілий шторм."
  },
  storm_knife: {
    name: "Штормовий малий кинджал", iconFile: "knife_t4",
    type: "offhand", slot: "offHand", tier: 4, improved: true, levelReq: 45, price: 9000, offType: "knife", noShop: true,
    stats: { attack: 44, crit: 8 },
    description: "Короткий сакс для лівої руки з руків'ям у шкірі печерного ящура. Ним ріжуть снасті — і ворожі ремені."
  },
  storm_quiver: {
    name: "Штормовий колчан", iconFile: "quiver_t4",
    type: "offhand", slot: "offHand", tier: 4, improved: true, levelReq: 45, price: 9000, offType: "quiver", noShop: true,
    stats: { attack: 38, speed: 6 },
    description: "Колчан із тюленячої шкіри, окутий штормовою сталлю. Стріли в ньому сухі навіть після ночі під зливою."
  },
  storm_orb: {
    name: "Штормова сфера", iconFile: "orb_t4",
    type: "offhand", slot: "offHand", tier: 4, improved: true, levelReq: 45, price: 9600, offType: "orb", noShop: true,
    stats: { magic: 60, mp: 162, mpRegen: 5 },
    description: "Бурштин, оплавлений блискавкою, у кришталевій оправі. Усередині клубочаться крихітні грозові хмари."
  },
  storm_head: {
    name: "Штормовий шолом", iconFile: "steel_head",
    type: "armor", slot: "head", tier: 4, improved: true, levelReq: 45, price: 5400, noShop: true,
    stats: { defense: 27, hp: 108 },
    description: "Шолом із наносником, перекований з двергською сталлю. На гребені — карбована хвиля, що здіймається проти вітру."
  },
  storm_chest: {
    name: "Штормова кольчуга", iconFile: "steel_chest",
    type: "armor", slot: "chest", tier: 4, improved: true, levelReq: 45, price: 9000, noShop: true,
    stats: { defense: 49, hp: 189 },
    description: "Подвійне плетиво штормової сталі під накидкою кольору грозового моря. Тримає удар, як корабельний борт тримає вал."
  },
  storm_legs: {
    name: "Штормові поножі", iconFile: "steel_legs",
    type: "armor", slot: "legs", tier: 4, improved: true, levelReq: 45, price: 6600, noShop: true,
    stats: { defense: 33, hp: 135 },
    description: "Кольчужні поножі з наколінниками з чорної сталі. У них стоять на хиткій палубі, як на камені."
  },
  storm_hands: {
    name: "Штормові наручі", iconFile: "steel_hands",
    type: "armor", slot: "hands", tier: 4, improved: true, levelReq: 45, price: 5400, noShop: true,
    stats: { defense: 22, attack: 17 },
    description: "Наручі зі сталевими смугами, на яких карбовано блискавки. Не дають рукам ковзати по мокрому руків'ю."
  },
  storm_feet: {
    name: "Штормові чоботи", iconFile: "steel_feet",
    type: "armor", slot: "feet", tier: 4, improved: true, levelReq: 45, price: 6000, noShop: true,
    stats: { defense: 22, speed: 6 },
    description: "Чоботи з тюленячої шкіри на підошві з ящурової. Не промокають і не ковзають — ні на палубі, ні на кризі Йотунгейму."
  },
  storm_ring: {
    name: "Штормове кільце", iconFile: "ring_t4",
    type: "accessory", slot: "ring", tier: 4, improved: true, levelReq: 45, price: 14400, noShop: true,
    stats: { magicDefense: 25, crit: 8, str: 11 },
    description: "Платинове кільце з рунним самоцвітом, у якому спалахує блискавка, щойно власник стискає кулак. Можна носити два кільця."
  },
  storm_amulet: {
    name: "Штормовий амулет", iconFile: "amulet_t4",
    type: "accessory", slot: "amulet", tier: 4, improved: true, levelReq: 45, price: 14400, noShop: true,
    stats: { magicDefense: 25, hp: 270, spi: 14 },
    description: "Платиновий амулет-хвиля з кришталем у серцевині — оберіг моряків, що вертаються додому крізь бурю."
  },
  storm_earring: {
    name: "Штормова сережка", iconFile: "earring_t4",
    type: "accessory", slot: "earring", tier: 4, improved: true, levelReq: 45, price: 14400, noShop: true,
    stats: { magicDefense: 25, mp: 162, dodge: 7 },
    description: "Сережка з грозовою перлиною: у ній чути далекий грім. Можна носити дві сережки."
  },
  // --- 6 вид: Небесний метал Асгарду (50 рівень) ---
  sword_t6: {
    name: "Асгардський меч",
    type: "weapon", slot: "mainHand", tier: 6, levelReq: 50, price: 14850, weaponType: "sword", noShop: true,
    stats: { attack: 124, crit: 6 },
    description: "Клинок ейнгер'їв Валгалли, кований з небесного металу. Сяє, мов промінь над Біфростом."
  },
  axe_t6: {
    name: "Асгардська сокира",
    type: "weapon", slot: "mainHand", tier: 6, levelReq: 50, price: 15700, weaponType: "axe", noShop: true,
    stats: { attack: 155, str: 9, speed: -2 },
    description: "Сокира вартових Валгалли з вороном Одіна на лезі. Небесний метал ніколи не тупиться."
  },
  dagger_t6: {
    name: "Асгардський кинджал",
    type: "weapon", slot: "mainHand", tier: 6, levelReq: 50, price: 14000, weaponType: "dagger", noShop: true,
    stats: { attack: 93, crit: 14, speed: 6 },
    description: "Тонкий клинок із Фенсаліру, чертогу Фрігг. Кажуть, він завжди знаходить шлях до правди."
  },
  bow_t6: {
    name: "Асгардський лук",
    type: "weapon", slot: "mainHand", tier: 6, levelReq: 50, price: 15700, weaponType: "bow", noShop: true,
    stats: { attack: 118, crit: 7, speed: 6 },
    description: "Лук із білого ясена й небесного срібла. З такого Улль стріляє з самого неба."
  },
  staff_t6: {
    name: "Асгардський посох",
    type: "weapon", slot: "mainHand", tier: 6, levelReq: 50, price: 15700, weaponType: "staff", noShop: true,
    stats: { attack: 19, magic: 136, mp: 186, int: 6 },
    description: "Посох провидців Гладсгейму, увінчаний крилами ворона, що обіймають світлий кристал. Сповнений мудрості Одіна."
  },
  shield_t6: {
    name: "Асгардський щит",
    type: "shield", slot: "offHand", tier: 6, levelReq: 50, price: 13200, offType: "shield", noShop: true,
    stats: { defense: 74, blockPhys: 22 },
    description: "Щит воїнів Валгалли — з таких складено дах чертогу Одіна."
  },
  knife_t6: {
    name: "Асгардський малий кинджал",
    type: "offhand", slot: "offHand", tier: 6, levelReq: 50, price: 12400, offType: "knife", noShop: true,
    stats: { attack: 50, crit: 8 },
    description: "Короткий клинок валькірій, легкий, як перо з їхніх крил."
  },
  quiver_t6: {
    name: "Асгардський колчан",
    type: "offhand", slot: "offHand", tier: 6, levelReq: 50, price: 12400, offType: "quiver", noShop: true,
    stats: { attack: 43, speed: 6 },
    description: "Колчан із білої шкіри з золотим тисненням. Стріли оперені пір'ям орла з вершини Іггдрасиля."
  },
  orb_t6: {
    name: "Райдужна сфера",
    type: "offhand", slot: "offHand", tier: 6, levelReq: 50, price: 13200, offType: "orb", noShop: true,
    stats: { magic: 68, mp: 186, mpRegen: 5 },
    description: "Уламок Біфросту, райдужного мосту до Асгарду. У ньому переливаються всі барви неба."
  },
  asgard_head: {
    name: "Асгардський шолом",
    type: "armor", slot: "head", tier: 6, levelReq: 50, price: 7400, set: "asgard", noShop: true,
    stats: { defense: 31, hp: 124 },
    description: "Крилатий шолом із небесного металу. Частина асгардського комплекту."
  },
  asgard_chest: {
    name: "Асгардський нагрудник",
    type: "armor", slot: "chest", tier: 6, levelReq: 50, price: 12400, set: "asgard", noShop: true,
    stats: { defense: 56, hp: 217 },
    description: "Білі лати з золотим сонцем на грудях. Їх дають лише тим, кого обрали валькірії. Частина асгардського комплекту."
  },
  asgard_legs: {
    name: "Асгардські поножі",
    type: "armor", slot: "legs", tier: 6, levelReq: 50, price: 9100, set: "asgard", noShop: true,
    stats: { defense: 37, hp: 155 },
    description: "Поножі з білого металу з золотими крилами на наколінниках. Частина асгардського комплекту."
  },
  asgard_hands: {
    name: "Асгардські наручі",
    type: "armor", slot: "hands", tier: 6, levelReq: 50, price: 7400, set: "asgard", noShop: true,
    stats: { defense: 25, attack: 19 },
    description: "Наручі з крилами орла, що розгортаються при замаху. Частина асгардського комплекту."
  },
  asgard_feet: {
    name: "Асгардські чоботи",
    type: "armor", slot: "feet", tier: 6, levelReq: 50, price: 8250, set: "asgard", noShop: true,
    stats: { defense: 25, speed: 6 },
    description: "Чоботи, у яких не зісковзнеш навіть із Біфросту. Частина асгардського комплекту."
  },
  ring_t6: {
    name: "Сонячне кільце",
    type: "accessory", slot: "ring", tier: 6, levelReq: 50, price: 19800, noShop: true,
    stats: { crit: 8, str: 12 },
    description: "Кільце, у яке вплетено промінь Соль, що щодня веде колісницю сонця. Можна носити два кільця."
  },
  amulet_t6: {
    name: "Сонячний амулет",
    type: "accessory", slot: "amulet", tier: 6, levelReq: 50, price: 19800, noShop: true,
    stats: { hp: 310, spi: 16 },
    description: "Золотий сонячний диск-оберіг. Поки сонце не наздогнав вовк Сколль, він гріє і зцілює."
  },
  earring_t6: {
    name: "Сонячна сережка",
    type: "accessory", slot: "earring", tier: 6, levelReq: 50, price: 19800, noShop: true,
    stats: { mp: 186, dodge: 7 },
    description: "Сережка-промінчик із сонячного золота. Можна носити дві сережки."
  },
  // --- 7 вид: Серце Іггдрасиля (60 рівень) ---
  sword_t7: {
    name: "Іггдрасилів меч",
    type: "weapon", slot: "mainHand", tier: 7, levelReq: 60, price: 29700, weaponType: "sword", noShop: true,
    stats: { attack: 160, crit: 7 },
    description: "Клинок із серцевини Світового Дерева, твердішої за будь-яку сталь. У прожилках тече золотий сік — кров Іггдрасиля."
  },
  axe_t7: {
    name: "Іггдрасилева сокира",
    type: "weapon", slot: "mainHand", tier: 7, levelReq: 60, price: 31350, weaponType: "axe", noShop: true,
    stats: { attack: 200, str: 12, speed: -2 },
    description: "Гілка, що впала з Дерева, коли Нідгьоґ гриз його корінь, і сама стала сокирою. Вона пам'ятає, кому мститись."
  },
  dagger_t7: {
    name: "Іггдрасилів кинджал",
    type: "weapon", slot: "mainHand", tier: 7, levelReq: 60, price: 28050, weaponType: "dagger", noShop: true,
    stats: { attack: 120, crit: 16, speed: 7 },
    description: "Шип зі стовбура Світового Дерева, гострий, як жало. Рана від нього не гоїться, доки на неї не впаде роса з джерела Урд."
  },
  bow_t7: {
    name: "Іггдрасилів лук",
    type: "weapon", slot: "mainHand", tier: 7, levelReq: 60, price: 31350, weaponType: "bow", noShop: true,
    stats: { attack: 152, crit: 8, speed: 7 },
    description: "Лук, що виріс сам: жива гілка ясеня, на кінцях якої досі розпускається листя."
  },
  staff_t7: {
    name: "Іггдрасилів посох",
    type: "weapon", slot: "mainHand", tier: 7, levelReq: 60, price: 31350, weaponType: "staff", noShop: true,
    stats: { attack: 24, magic: 176, mp: 240, int: 7 },
    description: "Корінь Світового Дерева, що п'є з джерела Мімира. Хто тримає його — чує шепіт дев'яти світів."
  },
  shield_t7: {
    name: "Іггдрасилів щит",
    type: "shield", slot: "offHand", tier: 7, levelReq: 60, price: 26400, offType: "shield", noShop: true,
    stats: { defense: 96, blockPhys: 24 },
    description: "Щит із кори Світового Дерева. Його не прорубає навіть вогняний меч Сурта."
  },
  knife_t7: {
    name: "Іггдрасилів малий кинджал",
    type: "offhand", slot: "offHand", tier: 7, levelReq: 60, price: 24750, offType: "knife", noShop: true,
    stats: { attack: 64, crit: 9 },
    description: "Тонкий шип-гілочка: легкий, як листок, і гострий, як іній Ніфльгейму."
  },
  quiver_t7: {
    name: "Іггдрасилів колчан",
    type: "offhand", slot: "offHand", tier: 7, levelReq: 60, price: 24750, offType: "quiver", noShop: true,
    stats: { attack: 56, speed: 7 },
    description: "Колчан із дупла Світового Дерева. Стріли в ньому — прямі пагони, що ніколи не ламаються."
  },
  orb_t7: {
    name: "Мімирова сфера",
    type: "offhand", slot: "offHand", tier: 7, levelReq: 60, price: 26400, offType: "orb", noShop: true,
    stats: { magic: 88, mp: 240, mpRegen: 6 },
    description: "Крапля з джерела Мімира під коренем Іггдрасиля. За ковток із нього Одін віддав око."
  },
  ygg_head: {
    name: "Іггдрасилів шолом",
    type: "armor", slot: "head", tier: 7, levelReq: 60, price: 14850, set: "ygg", noShop: true,
    stats: { defense: 40, hp: 160 },
    description: "Шолом із кори й переплетеного коріння, увінчаний молодими пагонами. Частина комплекту Іггдрасиля."
  },
  ygg_chest: {
    name: "Іггдрасилів обладунок",
    type: "armor", slot: "chest", tier: 7, levelReq: 60, price: 24750, set: "ygg", noShop: true,
    stats: { defense: 72, hp: 280 },
    description: "Кора Світового Дерева, що сама наросла на тіло обраного. Золотий сік у її тріщинах загоює рани. Частина комплекту Іггдрасиля."
  },
  ygg_legs: {
    name: "Іггдрасилеві поножі",
    type: "armor", slot: "legs", tier: 7, levelReq: 60, price: 18150, set: "ygg", noShop: true,
    stats: { defense: 48, hp: 200 },
    description: "Поножі з коріння, що обвило ноги, мов живе. Частина комплекту Іггдрасиля."
  },
  ygg_hands: {
    name: "Іггдрасилеві наручі",
    type: "armor", slot: "hands", tier: 7, levelReq: 60, price: 14850, set: "ygg", noShop: true,
    stats: { defense: 32, attack: 24 },
    description: "Наручі з кори з золотими жилками соку. Частина комплекту Іггдрасиля."
  },
  ygg_feet: {
    name: "Іггдрасилеві чоботи",
    type: "armor", slot: "feet", tier: 7, levelReq: 60, price: 16500, set: "ygg", noShop: true,
    stats: { defense: 32, speed: 7 },
    description: "Чоботи з коріння: хто їх узув, стоїть твердо, як Дерево в бурю. Частина комплекту Іггдрасиля."
  },
  ring_t7: {
    name: "Зоряне кільце",
    type: "accessory", slot: "ring", tier: 7, levelReq: 60, price: 39600, noShop: true,
    stats: { crit: 9, str: 16 },
    description: "Кільце з іскри Муспельгейму, яку боги колись прибили до неба зорею. Можна носити два кільця."
  },
  amulet_t7: {
    name: "Зоряний амулет",
    type: "accessory", slot: "amulet", tier: 7, levelReq: 60, price: 39600, noShop: true,
    stats: { hp: 400, spi: 20 },
    description: "Уламок нічного неба: у ньому видно всі дев'ять світів на гілках Дерева."
  },
  earring_t7: {
    name: "Зоряна сережка",
    type: "accessory", slot: "earring", tier: 7, levelReq: 60, price: 39600, noShop: true,
    stats: { mp: 240, dodge: 8 },
    description: "Сережка-зірочка, що світить навіть у мороці Хельгейму. Можна носити дві сережки."
  },

  // ---------- КОМПЛЕКТ СЛИЗУ (здобич зі слаймів, див. ITEM_SETS) ----------
  slime_ring: {
    name: "Слизове кільце", icon: ["accessory", 9],
    type: "accessory", slot: "ring", tier: 1, levelReq: 6, price: 140, noShop: true, set: "slime",
    stats: { mp: 15, magic: 2, crit: 1 },
    description: "Холодне й трохи липке. Частина комплекту слизу."
  },
  slime_amulet: {
    name: "Слизовий амулет", icon: ["accessory", 10],
    type: "accessory", slot: "amulet", tier: 1, levelReq: 6, price: 160, noShop: true, set: "slime",
    stats: { hp: 25, mp: 25, spi: 2 },
    description: "Усередині повільно переливається желе. Частина комплекту слизу."
  },
  slime_earring: {
    name: "Слизова сережка", icon: ["accessory", 11],
    type: "accessory", slot: "earring", tier: 1, levelReq: 6, price: 140, noShop: true, set: "slime",
    stats: { mp: 20, magicDefense: 2, dodge: 1 },
    description: "Крапля застиглого слизу. Частина комплекту слизу."
  },

  // ---------- ЗІЛЛЯ ----------
  // Малі та середні продає шинкар; великі та чарівне — лише з ворогів.
  potion_hp_small: {
    name: "Мале зілля здоров'я", icon: ["consumable", 0],
    type: "consumable", price: 5, stackable: true, maxStack: POTION_STACK,
    effect: { healHp: 30 },
    description: "Відновлює 30 здоров'я."
  },
  potion_hp_medium: {
    name: "Середнє зілля здоров'я", icon: ["consumable", 1],
    type: "consumable", price: 15, stackable: true, maxStack: POTION_STACK,
    effect: { healHp: 80 },
    description: "Відновлює 80 здоров'я."
  },
  potion_hp_large: {
    name: "Велике зілля здоров'я", icon: ["consumable", 2],
    type: "consumable", price: 45, stackable: true, maxStack: POTION_STACK, noShop: true,
    effect: { healHp: 200 },
    description: "Відновлює 200 здоров'я. Торговці таким не торгують."
  },
  potion_mp_small: {
    name: "Мале зілля мани", icon: ["consumable", 3],
    type: "consumable", price: 6, stackable: true, maxStack: POTION_STACK,
    effect: { healMp: 20 },
    description: "Відновлює 20 мани."
  },
  potion_mp_medium: {
    name: "Середнє зілля мани", icon: ["consumable", 4],
    type: "consumable", price: 18, stackable: true, maxStack: POTION_STACK,
    effect: { healMp: 50 },
    description: "Відновлює 50 мани."
  },
  potion_mp_large: {
    name: "Велике зілля мани", icon: ["consumable", 5],
    type: "consumable", price: 50, stackable: true, maxStack: POTION_STACK, noShop: true,
    effect: { healMp: 120 },
    description: "Відновлює 120 мани. Торговці таким не торгують."
  },
  potion_magic: {
    name: "Чарівне зілля", icon: ["consumable", 6],
    type: "consumable", price: 150, stackable: true, maxStack: POTION_STACK, noShop: true, rarity: "rare",
    effect: { healHpPct: 0.5, healMpPct: 0.3 },
    description: "Дуже рідкісне. Відновлює 50% здоров'я та 30% мани."
  },

  // ---------- МАТЕРІАЛИ (здобич з ворогів) ----------
  rat_tail: {
    name: "Щурячий хвіст", icon: ["material", 0],
    type: "material", price: 2, stackable: true, maxStack: MATERIAL_STACK,
    description: "Трофей з льоху. Торговці купують за мідяк."
  },
  rat_skin: {
    name: "Щуряча шкурка", icon: ["material", 1],
    type: "material", price: 3, stackable: true, maxStack: MATERIAL_STACK,
    description: "Дрібна, але шкірник візьме."
  },
  wolf_pelt: {
    name: "Вовча шкура", icon: ["material", 2],
    type: "material", price: 6, stackable: true, maxStack: MATERIAL_STACK,
    description: "Можна продати торговцю."
  },
  wolf_fang: {
    name: "Вовче ікло", icon: ["material", 3],
    type: "material", price: 5, stackable: true, maxStack: MATERIAL_STACK,
    description: "Гостре. Згодиться на амулет."
  },
  white_pelt: {
    name: "Біла вовча шкура", icon: ["material", 4],
    type: "material", price: 12, stackable: true, maxStack: MATERIAL_STACK,
    description: "Рідкісне хутро, за нього добре платять."
  },
  slime_gel: {
    name: "Слиз", icon: ["material", 5],
    type: "material", price: 2, stackable: true, maxStack: MATERIAL_STACK,
    description: "Липкий і трохи світиться."
  },

  // ---------- Темний ліс — трофеї ворогів (по одному на локацію; data/enemies.js → DARK_LOC_MAT) ----------
  // Потрібні для доручень Відреченого (quests.js → SHAMAN), а так — на продаж. Іконки — icon_<id>.webp (ICON_FILES).
  shadow_fur: {
    name: "Тіньове хутро", g: "n", icon: ["material", 2],
    type: "material", price: 14, stackable: true, maxStack: MATERIAL_STACK,
    description: "Хутро звірів Похмурого узлісся — темніше за ніч, і тінь від нього не падає."
  },
  bog_moss: {
    name: "Болотяний мох", g: "m",
    type: "material", price: 14, stackable: true, maxStack: MATERIAL_STACK,
    description: "Сивий мох із Туманних боліт. Кажуть, він пам'ятає кожного утопленого."
  },
  grave_bone: {
    name: "Могильна кістка", g: "f", icon: ["material", 3],
    type: "material", price: 16, stackable: true, maxStack: MATERIAL_STACK,
    description: "Кістка зі Старого кладовища, холодна навіть у руці біля вогню."
  },
  spider_silk: {
    name: "Павутинна нитка", g: "f",
    type: "material", price: 18, stackable: true, maxStack: MATERIAL_STACK,
    description: "Нитка з Лісу павутини, міцніша за сухожилля. Ткачі й шамани дають за неї добру ціну."
  },
  werewolf_fang: {
    name: "Ікло вовкулаки", g: "n", icon: ["material", 3],
    type: "material", price: 20, stackable: true, maxStack: MATERIAL_STACK,
    description: "Ікло з Вовкулачого яру. У ньому досі живе лють звіра."
  },
  witch_ash: {
    name: "Відьмин попіл", g: "m",
    type: "material", price: 22, stackable: true, maxStack: MATERIAL_STACK,
    description: "Попіл з Руїн відьминої вежі — те, що лишається від чужих прокльонів."
  },
  black_bark: {
    name: "Чорна кора", g: "f",
    type: "material", price: 24, stackable: true, maxStack: MATERIAL_STACK,
    description: "Кора дерев Серця лісу, почорніла від подиху Хелли."
  },

  // ---------- Мішечки на пояс (група «мішечок на пояс», type: "pouch") ----------
  // Вішаються в слоти пояса (5 слотів, character.js → BELT_SLOTS) і додають комірки до інвентаря: bag — скільки.
  // Падають лише з босів (1%, окремо від звичайної здобичі — character.js → rollPouchDrop). Картинок поки немає.
  pouch_small: {
    name: "Малий мішечок на пояс", type: "pouch", bag: 5, price: 1500, noShop: true,
    description: "Шкіряний мішечок на ремінці. На поясі додає 5 комірок до інвентаря."
  },
  pouch_medium: {
    name: "Мішечок на пояс", type: "pouch", bag: 10, price: 4000, noShop: true,
    description: "Міцний мішечок з подвійним швом. На поясі додає 10 комірок до інвентаря."
  },
  pouch_large: {
    name: "Великий мішечок на пояс", type: "pouch", bag: 15, price: 10000, noShop: true,
    description: "Глибокий мішечок, окутий мідними кільцями. На поясі додає 15 комірок до інвентаря."
  },

  // ---------- Квестові предмети: ключі від данжів (data/enemies.js → DUNGEONS) ----------
  // quest: true — не продається торговцю. pocket: "keys" — лежить не в інвентарі,
  // а в окремій кишені для ключів (dungeon.js, до 1000 кожного виду). Картинки немає.
  key_cave_secret: {
    name: "Ключ «Таємниця печери»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Слизький кам'яний ключ. Відчиняє ворота данжу «Таємниці печери» (Печера в лісі). Одна спроба — один ключ."
  },
  key_web_nest: {
    name: "Ключ «Гніздо павуків»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ, обплетений павутинням. Відчиняє данж «Гніздо Королеви» (Ліс павутини). Одна спроба — один ключ."
  },
  // Квест «Долоні Велеса» (quests.js → VELES): незнайомець підкидає героєві на 12 рівні
  // Жарина Небесного горна (dungeon.js → DARK_SOUL, character.js → EMBER): лише з Темної душі — Зрадника.
  // В інвентарі — одна стопка; кожна жарина гасне за 7 днів (першою — найстарша), на вівтарі Храму Перуна не гасне. У скриню — ні.
  heavenly_ember: {
    name: "Жарина Небесного горна",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, stackable: true, maxStack: 99,
    description: "Шматочок вогню Небесної кузні, що тлів у зброї Темної душі — Зрадника. Без горна Сварога жарина гасне за 7 днів; " +
      "на вівтарі Храму Перуна — не гасне. У скриню її не покласти: її полум'я розплавить усе, крім інвентаря героя й вівтаря."
  },
  // Доручення Скруджа (quests.js → SCROOGE): падає з Короля слайм, лише поки доручення триває; зникає, коли його здано чи провалено.
  // noDrop — не викидається
  slime_king_crown: {
    name: "Корона короля слайма",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 10,
    description: "Липка золота корона, ще тепла від слизу. Скрудж чекає десять таких — і не довше години. " +
      "Не продається, не викидається й не кладеться в скриню; зникає, щойно доручення здано або час вийшов."
  },
  // Квестові предмети особливих доручень світів 1–9 (commissions.js); правила — як у корони
  scout_token: {
    name: "Жетон зниклого дозорця",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 5,
    description: "Мідний жетон варти Дубової Застави з вибитим дубовим листом. На звороті — ім'я вартового й сліди вовчих зубів. " +
      "Капітан Северин чекає п'ять таких. Поляже хтось із групи — жетони зникнуть. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  tax_purse: {
    name: "Прогризений податковий гаманець",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 10,
    description: "Шкіряний гаманець з печаткою Мерії, прогризений щурами. Монети ще дзенькають, та дно от-от не витримає. " +
      "Захар чекає десять. Кожен гаманець прорветься за 20 хвилин після того, як упав. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  silver_coffin_nail: {
    name: "Срібний цвях з домовини",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 13,
    description: "Довгий срібний цвях, почорнілий від могильної землі. Холодний — навіть у теплій долоні. " +
      "Сестра Ївга чекає тринадцять. Падають лише вночі (22:00–06:00). Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  spider_queen_stinger: {
    name: "Жало Королеви павуків",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 1,
    description: "Чорне жало завдовжки з кинджал. На вістрі ще блищить зелена крапля — краще її не торкатися. " +
      "Для коваля Кузьми. Падає, лише якщо Королеву здолано соло. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  // Квестові предмети доручень Відреченого («Шлях відреченого», quests.js → SHAMAN_RELIC); іконки — поки чужі (iconFile)
  renouncer_tablet: {
    name: "Стерта надгробна табличка", iconFile: "rune_tablet_shard",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 12,
    description: "Почорніла дубова табличка з могили. Літери стерті, та якщо провести по них пальцем — ледь чути чийсь шепіт. " +
      "Відречений чекає дванадцять. Падає з ворогів Старого кладовища. Падає, лише поки триває це доручення Відреченого. Не продається, не викидається й не кладеться в скриню; зникає після здачі."
  },
  renouncer_cocoon: {
    name: "Кокон із душею", iconFile: "spider_silk",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 10,
    description: "Тугий кокон з павутини, всередині якого жевріє бліде світло. Він теплий і ледь помітно тремтить. " +
      "Відречений чекає десять. Падає з павуків-мисливців і павуків-ткачів (Ліс павутини). Падає, лише поки триває це доручення Відреченого. Не продається, не викидається й не кладеться в скриню; зникає після здачі."
  },
  renouncer_shadow: {
    name: "Згусток тіні", iconFile: "shadow_fur",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 10,
    description: "Клапоть темряви, що не розсіюється навіть на сонці. Його доводиться тримати обома руками — він рветься назад, до звірів. " +
      "Відречений чекає десять. Падає з вовкулак, ватажків зграї й тіньових звірів (Вовкулачий яр). Падає, лише поки триває це доручення Відреченого. Не продається, не викидається й не кладеться в скриню; зникає після здачі."
  },
  renouncer_doll: {
    name: "Лялька з чорного воску", iconFile: "witch_yarn",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 8,
    description: "Грубо виліплена лялька з чорного воску, перев'язана червоною ниткою. Усередині щось стукає, мов маленьке серце. " +
      "Відречений чекає вісім. Падає з культистів і лісових відьом (Руїни відьминої вежі). Падає, лише поки триває це доручення Відреченого. Не продається, не викидається й не кладеться в скриню; зникає після здачі."
  },
  witch_yarn: {
    name: "Відьмин клубок",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 3,
    description: "Клубок сірих і червоних ниток. Нитки ворушаться самі, ніби шукають, кого обплутати. " +
      "Сестра Ївга чекає три. Кожен розмотується за 30 хвилин. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  moth_pollen: {
    name: "Сяйний пилок мотилів",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 12,
    description: "Щіпка срібного пилку в скляній ампулі. Світиться, як місяць крізь туман, — і з кожною хвилиною тьмяніє. " +
      "Сестра Ївга чекає дванадцять щіпок. Кожна гасне за 15 хвилин. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  nokken_harp_string: {
    name: "Струна арфи Неккена",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 3,
    description: "Тонка струна з озерної трави, мокра й дзвінка. Якщо торкнутися — у вухах тихо звучить вода. " +
      "Для барда в шинку Остапа (або для сестри Ївги). Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  drowned_token: {
    name: "Мокрий жетон утопленика",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 20,
    description: "Позеленілий мідний жетон моряка з дірочкою для шнурка. З нього досі капає солона вода. " +
      "Захар чекає двадцять — дві години від взяття доручення. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  ran_net_knot: {
    name: "Вузол сіті Ран",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 9,
    description: "Тугий вузол з морської сіті, обплутаний водоростями. Усередині ніби хтось тихо стукає. " +
      "Сестра Ївга чекає дев'ять. Поляже хтось із групи — вузли затягнуться знову. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  kvasir_mead_drop: {
    name: "Краплина Квасірового меду",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 1,
    description: "Густа золота краплина в крихітному роговому флаконі. Пахне медом, грозою й чимось дуже давнім. " +
      "Скрудж купить її — або випийте самі. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  andvaranaut: {
    name: "Андваранаут",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 1,
    description: "Важкий золотий перстень з різьбленою рибою. Тягне руку донизу — і шепоче про ще трохи золота. " +
      "Поки в торбі: золото з боїв +50%, після кожного бою −5% здоров'я. Поляже хтось — перстень утече. Для Брокка. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  rune_tablet_shard: {
    name: "Скалка рунної скрижалі",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 4,
    description: "Уламок темного каменю з половиною руни. Злегка тепліє, коли поруч інша скалка. " +
      "Ейтрі чекає чотири — за годину від першої, інакше розсиплються. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  idunn_apple: {
    name: "Яблуко Ідунн",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 5,
    description: "Золоте яблуко, тепле, як щойно з гілки. Від запаху сивина на скронях ніби світлішає. " +
      "Брокк чекає п'ять. Кожне в'яне за годину. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  serpent_scale: {
    name: "Луска Світового Змія",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 3,
    description: "Луска завбільшки з щит, зелена з синім відблиском. Пахне морем і отрутою. " +
      "Ейтрі чекає три. Поляже хтось із групи — луска розсиплеться. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  obsidian_key: {
    name: "Обсидіановий ключик",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 9,
    description: "Крихітний ключик з вулканічного скла. Гострий, як лезо, і гарячий, як вуглина. " +
      "Дев'ять ключів відкривають шлях до скриньки Сінмари (доручення Скруджа). Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  sinmara_casket: {
    name: "Скринька Сінмари",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 1,
    description: "Чорна скринька з дев'ятьма замками. Крізь щілини пробивається червоне світло, ніби всередині спить пожежа. " +
      "Віддати Скруджу нерозкритою — або відкрити самому. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  hugin_feather: {
    name: "Перо Хугіна",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 1,
    description: "Чорне воронове перо зі сріблясто-синім полиском. Якщо на нього дивитися довго, думки стають ясними. " +
      "Здати Захару разом із пером Муніна — за годину від першого. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  munin_feather: {
    name: "Перо Муніна",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 1,
    description: "Чорне воронове перо з тьмяним золотим полиском. Від нього пахне старими книгами й димом. " +
      "Здати Захару разом із пером Хугіна — за годину від першого. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  bifrost_fragment: {
    name: "Осколок Біфросту",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 7,
    description: "Осколок прозорого каменю, всередині якого переливаються всі кольори веселки. " +
      "Захар чекає сім. Поляже хтось із групи — осколки згаснуть. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  gjallarbru_shingle: {
    name: "Золота черепиця Ґйаллабру",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 5,
    description: "Тонка золота пластина, вигнута, як черепиця. Холодна, як лід, і дзвенить, як дзвін. " +
      "Скрудж купить — або передасть Модгуд. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  gnawed_root: {
    name: "Обгризений корінь Іггдрасиля",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 3,
    description: "Шматок кореня з корою, поритою зубами. З рани сочиться золотий сік — і з кожною хвилиною все повільніше. " +
      "Брокк і Ейтрі чекають три. Кожен сохне за 30 хвилин. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  naglfar_nail: {
    name: "Ніготь з Наґльфара",
    type: "quest", quest: true, price: 0, noShop: true, noChest: true, noDrop: true, stackable: true, maxStack: 30,
    description: "Жовтий кривий ніготь, твердий, як ріг. На ньому вирізано крихітну руну Хелли. " +
      "Сестра Ївга чекає тридцять — дві години від взяття доручення. Не продається, не викидається й не кладеться в скриню; зникає після здачі чи провалу."
  },
  // Загорнутий молот (commissions.js → HAMMER): без доручення, падає раз із Трима; ВИНЯТОК — можна в скриню, не зникає
  wrapped_hammer: {
    name: "Загорнутий молот",
    type: "quest", quest: true, price: 0, noShop: true, noDrop: true, stackable: true, maxStack: 1,
    description: "Щось коротке й неймовірно важке, загорнуте в просмолене полотно. Крізь полотно іноді проскакує іскра. " +
      "Поверніть власникові — в Асгард, на Кінець Біфросту. Поки молот у торбі, дорога вдвічі довша; у скрині він чекатиме скільки треба."
  },
  orb_veles: {
    name: "Дивна сфера",
    type: "quest", quest: true, price: 0, noShop: true,
    description: "Важка куля з темного каменю, тепла на дотик. На одному боці — глибоке заглиблення у формі ромба. " +
      "Її підкинув незнайомець у запиленому плащі й зник у натовпі."
  },
  key_dark_throne: {
    name: "Ключ «Трон Володаря»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ із темного кореня. Відчиняє данж «Трон Володаря» (Серце Темного лісу). Одна спроба — один ключ."
  },
  // Ключі данжів Альвгейму (світ 3) — іконки icon_key_alf_<локація>.webp
  key_alf_grove: {
    name: "Ключ «Гніздо мотилів»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Срібна гілочка з пилком на крилах-зубцях. Відчиняє данж «Гніздо мотилів» (Сріблястий гай). Одна спроба — один ключ."
  },
  key_alf_lake: {
    name: "Ключ «Глибини озера»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Холодний ключ із перламутру, завжди мокрий. Відчиняє данж «Глибини озера» (Дзеркальне озеро). Одна спроба — один ключ."
  },
  key_alf_gardens: {
    name: "Ключ «Тлінна оранжерея»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ, обвитий терном і зів'ялими пелюстками. Відчиняє данж «Тлінна оранжерея» (Сади вічної весни). Одна спроба — один ключ."
  },
  key_alf_towers: {
    name: "Ключ «Вершина світанку»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Білий ключ, що теплішає на сонці. Відчиняє данж «Вершина світанку» (Вежі світанку). Одна спроба — один ключ."
  },
  key_alf_freyr: {
    name: "Ключ «Трон Фрейра»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Важкий ключ із вирізьбленим вепром. Відчиняє данж «Трон Фрейра» (Чертог Фрейра). Одна спроба — один ключ."
  },
  key_alf_beli: {
    name: "Ключ «Курган Белі»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ з оленячого рогу, оповитий фіолетовим димом. Відчиняє данж «Курган Белі» (Поле Белі). Одна спроба — один ключ."
  },
  // Ключі данжів Ванагейму (світ 4)
  key_van_shore: {
    name: "Ключ «Корабель мерців»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Іржавий корабельний ключ, обліплений мушлями. Відчиняє данж «Корабель мерців» (Берег Ноатуну). Одна спроба — один ключ."
  },
  key_van_marsh: {
    name: "Ключ «Хатина на кістках»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ, вирізаний із китової кістки, з рунами вьольв. Відчиняє данж «Хатина на кістках» (Туманні мочари). Одна спроба — один ключ."
  },
  key_van_kvasir: {
    name: "Ключ «Медовий льох»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Липкий мідний ключ, що пахне медом і кров'ю. Відчиняє данж «Медовий льох» (Ліс Квасіра). Одна спроба — один ключ."
  },
  key_van_barrow: {
    name: "Ключ «Серце вогнища»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Золотий ключ, досі гарячий від попелу. Відчиняє данж «Серце вогнища» (Курган Гулльвейг). Одна спроба — один ключ."
  },
  key_van_temple: {
    name: "Ключ «Внутрішнє святилище»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Білий ключ, обвитий живою квіткою, що не в'яне. Відчиняє данж «Внутрішнє святилище» (Храм ванів). Одна спроба — один ключ."
  },
  key_van_ran: {
    name: "Ключ «Чертог Ран»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ із чорного корала, обплутаний уривком сіті. Відчиняє данж «Чертог Ран» (Бухта Ран). Одна спроба — один ключ."
  },
  // Ключі данжів Свартальвгейму (світ 5) — своїх іконок ще немає: у клітинці видно назву
  key_svart_mines: {
    name: "Ключ «Кокон Матки»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Сірий шахтарський ключ, обмотаний білою павутиною. Відчиняє данж «Кокон Матки» (Сутінкові копальні). Одна спроба — один ключ."
  },
  key_svart_falls: {
    name: "Ключ «Скарбниця Андварі»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Мокрий золотий ключ із перснем замість вушка. Відчиняє данж «Скарбниця Андварі» (Водоспад Андварі). Одна спроба — один ключ."
  },
  key_svart_quarters: {
    name: "Ключ «Обсидіановий шпиль»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Тонкий ключ із чорного обсидіану, вкритий інеєм. Відчиняє данж «Обсидіановий шпиль» (Чорні квартали). Одна спроба — один ключ."
  },
  key_svart_alvis: {
    name: "Ключ «Скам'яніла зала»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ, наполовину бронзовий, наполовину кам'яний. Відчиняє данж «Скам'яніла зала» (Чертог Альвіса). Одна спроба — один ключ."
  },
  key_svart_forges: {
    name: "Ключ «Запечатане горно»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Важкий кований ключ із розірваною ланкою ланцюга. Відчиняє данж «Запечатане горно» (Кузні Брокка й Ейтрі). Одна спроба — один ключ."
  },
  key_svart_runes: {
    name: "Ключ «Колодязь рун»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Кришталевий ключ, усередині якого світяться руни. Відчиняє данж «Колодязь рун» (Рунічні глибини). Одна спроба — один ключ."
  },
  key_svart_mokkur: {
    name: "Ключ «Глиняне серце»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Грубий ключ із випаленої глини з тріщиною, що світиться зсередини. Відчиняє данж «Глиняне серце» (Кузня Мьоккуркальві). Одна спроба — один ключ."
  },
  // Ключі данжів Йотунгейму (світ 6)
  key_jot_passes: {
    name: "Ключ «Троляча печера»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Грубий ключ, витесаний з цілого сірого каменю, з іклом троля замість вушка, обмотаним смугою хутра. Відчиняє данж «Троляча печера» (Крижані перевали). Одна спроба — один ключ."
  },
  key_jot_thrymheim: {
    name: "Ключ «Орлине гніздо»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Бронзовий ключ з розгорнутим орлиним крилом замість вушка й пазуром замість борідки. Відчиняє данж «Орлине гніздо» (Тримгейм). Одна спроба — один ключ."
  },
  key_jot_ironwood: {
    name: "Ключ «Лігво Ангрбоди»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Іржавий залізний ключ, схожий на скручену гілку, з вовчою головою, очі якої світяться бурштином. Відчиняє данж «Лігво Ангрбоди» (Залізний ліс). Одна спроба — один ключ."
  },
  key_jot_thrym: {
    name: "Ключ «Скарбниця Трима»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Масивний золотий ключ із маленькою короною та великим синім інеїстим самоцвітом — зроблений під руку велетня. Відчиняє данж «Скарбниця Трима» (Двір Трима). Одна спроба — один ключ."
  },
  key_jot_waste: {
    name: "Ключ «Кам'яне серце»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ із сірого кременю з трикутним кам'яним серцем замість вушка; з гострих країв сиплеться дрібний щебінь. Відчиняє данж «Кам'яне серце» (Кам'яна пустка). Одна спроба — один ключ."
  },
  key_jot_utgard: {
    name: "Ключ «Чертог ілюзій»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Срібний ключ, що двоїться в очах і наполовину тане в зеленому мареві; вушко — усміхнена маска. Відчиняє данж «Чертог ілюзій» (Утгард). Одна спроба — один ключ."
  },
  key_jot_hymir: {
    name: "Ключ «Казан Гюміра»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Важкий залізний ключ із круглим казанком на ланцюжку замість вушка й рибальським гачком замість борідки. Відчиняє данж «Казан Гюміра» (Чертог Гюміра). Одна спроба — один ключ."
  },
  key_jot_serpent: {
    name: "Ключ «Кільце Змія»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ у вигляді зелено-чорного морського змія, що кусає власний хвіст; на борідці — крапля отрути. Відчиняє данж «Кільце Змія» (Берег Світового Змія). Одна спроба — один ключ."
  },
  // Ключі данжів Муспельгейму (світ 7)
  key_musp_ash: {
    name: "Ключ «Лігво вогняних псів»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Почорнілий залізний ключ у сірому попелі; вушко — оскалена голова вогняного гончака з жаринами замість очей. Відчиняє данж «Лігво вогняних псів» (Попелясті рівнини). Одна спроба — один ключ."
  },
  key_musp_lava: {
    name: "Ключ «Гніздо Лавового змія»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ із застиглої чорної лави, крізь яку світяться помаранчеві тріщини; вушко — звитий лавовий змій. Відчиняє данж «Гніздо Лавового змія» (Лавові ріки). Одна спроба — один ключ."
  },
  key_musp_forges: {
    name: "Ключ «Горно синів Муспелля»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Розпечений кований ключ, ніби щойно з горна; вушко — маленьке ковадло в полум'ї, на стрижні — сліди молота. Відчиняє данж «Горно синів Муспелля» (Кузні синів Муспелля). Одна спроба — один ключ."
  },
  key_musp_fortress: {
    name: "Ключ «Підземелля цитаделі»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Гострий блискучий ключ з чорного обсидіану з гранями; вушко — вежа фортеці з червоним вікном, по краях біжить тонка смужка вогню. Відчиняє данж «Підземелля цитаделі» (Обсидіанова фортеця). Одна спроба — один ключ."
  },
  key_musp_sinmara: {
    name: "Ключ «Скарбниця Сінмари»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Вишуканий ключ з темної бронзи з візерунком-полум'ям; вушко — жіноча долоня, що тримає крихітний вогник, у долоні — рубін. Відчиняє данж «Скарбниця Сінмари» (Чертог Сінмари). Одна спроба — один ключ."
  },
  key_musp_ginnungagap: {
    name: "Ключ «Безодня Іміра»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ, розколотий навпіл: одна половина — білий іній, друга — помаранчеве полум'я, а у вушку їх з'єднує крихітний вир темного туману. Відчиняє данж «Безодня Іміра» (Межа Гіннунгагапу). Одна спроба — один ключ."
  },
  key_musp_surtr: {
    name: "Ключ «Серце вулкана»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Масивний ключ із темного заліза, стрижень якого — палаючий меч; вушко — рогата корона з вогню, ключ сяє біло-помаранчевим жаром. Відчиняє данж «Серце вулкана» (Трон Сурта). Одна спроба — один ключ."
  },
  // Ключі данжів Асгарду (світ 8)
  key_asg_himinbjorg: {
    name: "Ключ «Хімінбйорг»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ зі світлого срібла й золота; вушко — крилатий кінь із розгорнутими крилами. Груди коня обплела зелена гниль, і вона стікає краплями. Відчиняє данж «Хімінбйорг» (Хімінбйорг). Одна спроба — один ключ."
  },
  key_asg_fensalir: {
    name: "Ключ «Фенсалір»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Золотий ключ у формі рогу з карбованими візерунками; гострий кінець рогу позеленів від гнилі Хелли, і з нього капає. Відчиняє данж «Фенсалір» (Фенсалір). Одна спроба — один ключ."
  },
  key_asg_breidablik: {
    name: "Ключ «Брейдаблік»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Сяйливий золотий ключ, вушко якого — тризубець із вигнутими зубцями; між ними сидить блакитний самоцвіт, а з одного боку повзе зелена гниль. Відчиняє данж «Брейдаблік» (Брейдаблік). Одна спроба — один ключ."
  },
  key_asg_bilskirnir: {
    name: "Ключ «Бількірнір»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ зі срібним стрижнем; вушко — золоте деревце з листям. Половина крони вже зогнила й стікає зеленим. Відчиняє данж «Бількірнір» (Бількірнір). Одна спроба — один ключ."
  },
  key_asg_valhalla: {
    name: "Ключ «Валгалла»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Золотий ключ із крилатим шоломом ейнгерія на вушку. Під шолом затекла зелена гниль, і крила вже вкриваються її краплями. Відчиняє данж «Валгалла» (Валгалла). Одна спроба — один ключ."
  },
  key_asg_vingolf: {
    name: "Ключ «Вінґольв»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Золотий ключ, вушко якого — арфа зі срібними струнами й завитками. Одну дугу арфи обплела зелена гниль. Відчиняє данж «Вінґольв» (Вінґольв). Одна спроба — один ключ."
  },
  key_asg_gladsheim: {
    name: "Ключ «Гладсгейм»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Золотий ключ із сонцем на вушку: гострі промені навколо сяйливого бурштинового серця. З одного боку промені вкрилися зеленими паростками гнилі. Відчиняє данж «Гладсгейм» (Гладсгейм). Одна спроба — один ключ."
  },
  key_asg_square: {
    name: "Ключ «Головна площа Асгарду»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ із темного срібла з фіолетовим самоцвітом на борідці; вушко — голова ворона Одіна з червоним оком. Пір'я на шиї обросло зеленою гниллю. Відчиняє данж «Головна площа Асгарду» (Головна площа Асгарду). Одна спроба — один ключ."
  },
  key_asg_hlidskjalf: {
    name: "Ключ «Глідскьяльв»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Величний золотий ключ: вушко — золота арка з рунами, у ній райдужний Біфрест і білі вежі Асгарду, а над ними — кришталь. По арці стікає зелена гниль. Відчиняє данж «Глідскьяльв» (Глідскьяльв). Одна спроба — один ключ."
  },
  // Ключі данжів Ніфльгейму й Хельгейму (світ 9)
  key_nifl_border: {
    name: "Ключ «Туманна межа»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Срібний ключ, вушко якого — примара в каптурі з порожнім черепом замість обличчя; з-під каптура стікає зелена мряка. Відчиняє данж «Туманна межа» (Туманна межа). Одна спроба — один ключ."
  },
  key_nifl_elivagar: {
    name: "Ключ «Елівагар»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ із блакитного льоду, вушко — велика сніжинка з гострими променями. Лід не тане навіть у руці. Відчиняє данж «Елівагар» (Елівагар). Одна спроба — один ключ."
  },
  key_nifl_hvergelmir: {
    name: "Ключ «Ґвергельмір»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Срібний ключ із ліхтарем на вушку: у ліхтарі горить зелений вогонь, а ланцюжок над ним обріс інеєм. Відчиняє данж «Ґвергельмір» (Ґвергельмір). Одна спроба — один ключ."
  },
  key_nifl_roots: {
    name: "Ключ «Корені Дерева»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Срібний ключ із черепом оленя на вушку — одного з чотирьох оленів, що їдять листя Іггдрасиля. З очниць тече зелене світло. Відчиняє данж «Корені Дерева» (Корені Дерева). Одна спроба — один ключ."
  },
  key_nifl_nidafjoll: {
    name: "Ключ «Нідафйолл»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ, вушко якого — чорна троянда з фіолетовим полиском; стебло з шипами обвиває стрижень, а з пелюстки капає зелене. Відчиняє данж «Нідафйолл» (Нідафйолл). Одна спроба — один ключ."
  },
  key_nifl_nidhogg: {
    name: "Ключ «Гніздо Нідгьоґа»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Кістяний ключ: вушко — череп дракона з зеленим оком, а стрижень вигинається, як його хребет із шипами. Відчиняє данж «Гніздо Нідгьоґа» (Гніздо Нідгьоґа). Одна спроба — один ключ."
  },
  key_nifl_gjallarbru: {
    name: "Ключ «Міст Ґйаллабру»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Срібний ключ із пісковим годинником на вушку: зелений пісок сиплеться вниз, а рамка обросла інеєм. Час живих тут спливає. Відчиняє данж «Міст Ґйаллабру» (Міст Ґйаллабру). Одна спроба — один ключ."
  },
  key_nifl_gnipahellir: {
    name: "Ключ «Гніпахеллір»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Бронзовий ключ, вушко — грудна клітка з кісток, а всередині пульсує зелений самоцвіт, мов серце. По кістках в'ється гнилий пагін. Відчиняє данж «Гніпахеллір» (Гніпахеллір). Одна спроба — один ключ."
  },
  key_nifl_helgrind: {
    name: "Ключ «Хельгринд»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ, вушко якого — брама з черепами й шпилями, а за нею сяє зелений кристал. По стрижню повзе зелена гниль. Відчиняє данж «Хельгринд» (Хельгринд). Одна спроба — один ключ."
  },
  key_nifl_nastrond: {
    name: "Ключ «Наструнд»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Срібний ключ із двома обличчями на вушку, що дивляться в різні боки; з тріщини між ними стікає зелене. Як і зрадники — двоє в одному. Відчиняє данж «Наструнд» (Наструнд). Одна спроба — один ключ."
  },
  key_nifl_eljudnir: {
    name: "Ключ «Ельвюднір»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Ключ, вушко якого — фіолетова безодня, що крутиться, обплетена чорним терном; на борідці — фіолетовий кристал. Відчиняє данж «Ельвюднір» (Ельвюднір). Одна спроба — один ключ."
  },
  key_nifl_throne: {
    name: "Ключ «Трон Хелли»",
    type: "quest", quest: true, pocket: "keys", price: 0, noShop: true,
    description: "Срібний ключ із короною на вушку: гострі зубці, фіолетовий самоцвіт посередині, і з корони стікає фіолетове світло. Відчиняє данж «Трон Хелли» (Трон Хелли). Одна спроба — один ключ."
  },

  // ---------- Предмет адміністратора (для тестування прогресу) ----------
  // Діє на ВСЮ групу, поки лежить в інвентарі (character.js → godsOrb): +800% досвіду (бої й квести),
  // +600% досвіду володіння зброєю, вампіризм 55% (частка завданої шкоди лікує героя, battle.js),
  // переміщення між будь-якими локаціями за 3 с (travel.js → travelSeconds), +10% до шансу випадіння кожного предмета
  // з ворогів — додається до шансу: 20% → 30% (data/enemies.js → rollLoot); рідкість речі не змінюється.
  // locked: true — не продається, не викидається, не розбирається; покласти можна лише в спільну скриню «main»
  // (Домівка). Видається кодом god.mod у рядку «Код» на сторінці «Налаштування» (одна на збереження). Іконка — магічна сфера 3 виду.
  orb_gods: {
    name: "Сфера Богів",
    type: "admin", locked: true, price: 0, noShop: true,
    gods: { expPct: 800, masteryPct: 600, lifestealPct: 55, travelSec: 3, lootPct: 10 },
    description: "Сфера Богів - з'явилась для тестування прогресу гри, предмет адміністратора"
  },
  // Печатка Адміністратора: відкриває вікно адміністрування (page-inventory.js → showAdminPanel) — рівень будь-якого героя групи,
  // заміна вже обраної професії, миттєве переміщення в будь-яку локацію чи район Застави. Видається кодом open.admin
  // (рядок «Код» у «Налаштуваннях», одна на збереження; open.admin.off — прибрати).
  // locked — не продається, не викидається, не розбирається; noChest — не кладеться в жодну скриню (лише інвентар);
  // noExport — при експорті гри у файл .json печатка вилучається (save.js → exportSave), а зміни, зроблені нею, лишаються.
  admin_seal: {
    name: "Печатка Адміністратора", iconFile: "orb_t7",
    type: "admin", locked: true, noChest: true, noExport: true, adminPanel: true, price: 0, noShop: true,
    description: "Печатка Адміністратора — відкриває вікно адміністрування: рівень героїв групи, професія, миттєве переміщення. Лежить лише в інвентарі; у файл збереження не потрапляє."
  }
};

// ---------- МАТЕРІАЛИ РЕМЕСЛА (Книга «Небесна кузня») ----------
// Нові матеріали для крафту. Іконок поки немає — у клітинці показується назва.
// craftTier — тір речей, для яких матеріал потрібен; g — рід назви (m/f/n/pl) для «Магічний/-на/-не/-ні».
// Мідь, срібло, залізо й золото — це матеріали (руда → злиток у горні), а не гроші: золоті монети — окрема валюта.
const CRAFT_MATERIALS = {
  coal:        { name: "Вугілля",          g: "n",  craftTier: 3, price: 5,  description: "Тепло для горна й для зими. Мерія Дубової Застави завжди його потребує." },
  oak_wood:    { name: "Дубова деревина",  g: "f",  craftTier: 1, price: 2,  description: "Міцне дерево Перуна — на руків'я, щити й дерев'яну зброю." },
  ash_wood:    { name: "Ясенова деревина", g: "f",  craftTier: 1, price: 2,  description: "Гнучкий ясен — на луки й посохи." },
  flax:        { name: "Льон",             g: "m",  craftTier: 1, price: 2,  description: "Волокно для лляного одягу й полотняних колчанів." },
  leather_strap:{ name: "Ремінь",          g: "m",  craftTier: 1, price: 3,  description: "Шкіряний ремінь — обмотка руків'я, кріплення броні." },
  glass:       { name: "Скло",             g: "n",  craftTier: 1, price: 4,  description: "Для скляних сфер чародіїв." },
  flint:       { name: "Кремінь",          g: "m",  craftTier: 2, price: 6,  description: "Твердий камінь для кам'яної зброї." },
  lapis:       { name: "Лазурит",          g: "m",  craftTier: 2, price: 15, description: "Синій камінь — серце лазурних сфер." },
  onyx:        { name: "Онікс",            g: "m",  craftTier: 3, price: 40, description: "Чорний камінь для оніксових сфер." },
  gem:         { name: "Самоцвіт",         g: "m",  craftTier: 3, price: 60, description: "Камінь для золотих прикрас." },
  copper_ore:  { name: "Мідна руда",       g: "f",  craftTier: 1, price: 3,  description: "Переплавляється в горні на мідні злитки." },
  copper_ingot:{ name: "Мідний злиток",    g: "m",  craftTier: 1, price: 8,  description: "Мідь для перших прикрас." },
  silver_ore:  { name: "Срібна руда",      g: "f",  craftTier: 2, price: 10, description: "Переплавляється в горні на срібні злитки." },
  silver_ingot:{ name: "Срібний злиток",   g: "m",  craftTier: 2, price: 25, description: "Срібло для прикрас тіру 2." },
  iron_ore:    { name: "Залізна руда",     g: "f",  craftTier: 3, price: 12, description: "Переплавляється в горні на залізні злитки." },
  iron_ingot:  { name: "Залізний злиток",  g: "m",  craftTier: 3, price: 30, description: "Залізо для зброї й броні тіру 3." },
  gold_ore:    { name: "Золота руда",      g: "f",  craftTier: 3, price: 30, description: "Переплавляється в горні на золоті злитки." },
  gold_ingot:  { name: "Золотий злиток",   g: "m",  craftTier: 3, price: 75, description: "Золото для прикрас тіру 3. Не плутати з монетами." },
  // ---------- Альвгейм — матеріали комплектів професій (data/profsets.js) ----------
  // Перші шість падають з усіх ворогів своєї локації Альвгейму, рідкісні — лише з її боса (зі зменшеним шансом)
  silver_pollen: { name: "Сріблястий пилок", g: "m", craftTier: 3, price: 40, description: "Пилок з крил сутінкових мотилів Сріблястого гаю. Ним просочують тканину й шкіру комплектів професій." },
  mirror_scale:  { name: "Дзеркальна луска", g: "f", craftTier: 3, price: 40, description: "Луска з Дзеркального озера, у якій видно чуже небо. Пластини й оздоби комплектів професій." },
  spring_shoot:  { name: "Пагін вічної весни", g: "m", craftTier: 3, price: 40, description: "Живий пагін із Садів вічної весни, що не в'яне навіть зірваним. Переплетення й держаки." },
  dawn_shard:    { name: "Уламок світанку",  g: "m", craftTier: 3, price: 40, description: "Застиглий промінь із Веж світанку. Світиться в темряві; ним гартують метал і сфери." },
  golden_bristle:{ name: "Золота щетина",    g: "f", craftTier: 3, price: 40, description: "Щетина вепрів Чертогу Фрейра, тверда й блискуча, як золото. Обшивки, тятиви, ремені." },
  stag_antler:   { name: "Оленячий ріг",     g: "m", craftTier: 3, price: 40, description: "Ріг з Поля Белі — таким рогом колись Фрейр здолав велетня. Руків'я, накладки, амулети броні." },
  moth_wing:     { name: "Крило Матері мотилів", g: "n", craftTier: 3, price: 400, description: "Рідкісний трофей Матері мотилів: крило, з якого досі сиплеться сонний пил. Серце комплектів розбійника й мисливця." },
  necken_string: { name: "Струна Неккена",   g: "f", craftTier: 3, price: 400, description: "Рідкісний трофей Неккена: струна його скрипки, що й досі тихо співає. Серце комплектів мага води й мага вітру." },
  rot_rose:      { name: "Тлінна троянда",   g: "f", craftTier: 3, price: 400, description: "Рідкісний трофей Тлінного садівника: троянда, що цвіте й гниє водночас. Серце комплектів мага землі й монаха." },
  dawn_eye:      { name: "Око світанку",     g: "n", craftTier: 3, price: 400, description: "Рідкісний трофей Верховного мага ліосальвів: кришталь із серця рунного кола. Серце комплектів мага вогню й жерця." },
  gullin_tusk:   { name: "Ікло Гуллінбурсті", g: "n", craftTier: 3, price: 400, description: "Рідкісний трофей Тіні Гуллінбурсті: ікло, наполовину зі світла, наполовину з диму. Серце комплектів лицаря й паладина." },
  beli_bronze:   { name: "Бронза Белі",      g: "f", craftTier: 3, price: 400, description: "Рідкісний трофей Белі: уламок його бронзової сокири, ще теплий від Хеллиного диму. Серце комплектів воїна, берсерка й шамана." },
  // ---------- Тір 4 — сталь ванів (Ванагейм) ----------
  steel_ingot:   { name: "Сталевий злиток",   g: "m", craftTier: 4, price: 90,  description: "Залізо, двічі перепалене з вугіллям і загартоване в морській воді, як учать ванські ковалі. Переплавка: 2 залізні злитки + 2 вугілля." },
  platinum_ore:  { name: "Платинова руда",    g: "f", craftTier: 4, price: 50,  description: "Біла руда з морського дна біля Ноатуну. Переплавляється на платинові злитки." },
  platinum_ingot:{ name: "Платиновий злиток", g: "m", craftTier: 4, price: 130, description: "Біла платина для прикрас тіру 4." },
  yew_wood:      { name: "Тисова деревина",   g: "f", craftTier: 4, price: 20,  description: "Темний пружний тис Ванагейму — на луки, посохи й держаки сокир." },
  seal_leather:  { name: "Тюленяча шкіра",    g: "f", craftTier: 4, price: 40,  description: "Шкіра з узбережжя Бухти Ран, не боїться солоної води. Обмотки руків'їв, ремені броні, колчани." },
  amber:         { name: "Бурштин",           g: "m", craftTier: 4, price: 90,  description: "Застиглі сльози Фрейї, що шукала свого чоловіка Ода. Серце бурштинових сфер." },
  pearl:         { name: "Перлина",           g: "f", craftTier: 4, price: 110, description: "Біла перлина з Бухти Ран — для платинових прикрас." },
  // ---------- Тір 5 — двергська сталь (Свартальвгейм) ----------
  darksteel_ingot:{ name: "Злиток двергської сталі", g: "m", craftTier: 5, price: 250, description: "Чорна сталь із кузень Брокка й Ейтрі. Переплавка: 2 сталеві злитки + 3 вугілля в рунному горні двергів." },
  ironwood:      { name: "Залізне дерево",    g: "n", craftTier: 5, price: 60,  description: "Деревина з підземних гаїв Нідавелліру, важка й тверда, як метал. Держаки, посохи, луки." },
  lizard_leather:{ name: "Шкіра печерного ящура", g: "f", craftTier: 5, price: 120, description: "Луската шкіра, що не горить у жарі горна. Обмотки, ремені й колчани двергів." },
  rock_crystal:  { name: "Гірський кришталь", g: "m", craftTier: 5, price: 220, description: "Чистий кришталь із печер Андварі. Серце криштальних сфер." },
  rune_gem:      { name: "Рунний самоцвіт",   g: "m", craftTier: 5, price: 300, description: "Самоцвіт із глибин Нідавелліру, у якому дверги вирізали руну. Для прикрас і навершя посохів." },
  // ---------- Тір 6 — небесний метал Асгарду ----------
  celestial_ore: { name: "Небесна руда",      g: "f", craftTier: 6, price: 250, description: "Уламки, що падають з неба над Асгардом. Переплавляється на злитки небесного металу." },
  celestial_ingot:{ name: "Злиток небесного металу", g: "m", craftTier: 6, price: 600, description: "Білий метал зі світлом усередині — з нього кують зброю ейнгер'їв." },
  sun_gold_ingot:{ name: "Злиток сонячного золота", g: "m", craftTier: 6, price: 400, description: "Золото, переплавлене під небесним ковадлом у промені Соль. Переплавка: 3 золоті злитки." },
  white_ash:     { name: "Білий ясен",        g: "m", craftTier: 6, price: 150, description: "Світла деревина з гаїв Гладсгейму — на луки, посохи й держаки." },
  eagle_feather: { name: "Орлине перо",       g: "n", craftTier: 6, price: 200, description: "Перо з крила орла, що сидить на вершині Іггдрасиля. Оперення стріл, оздоби луків і посохів." },
  bifrost_shard: { name: "Уламок Біфросту",   g: "m", craftTier: 6, price: 700, description: "Шматочок райдужного мосту між Мідгардом і Асгардом. Серце райдужних сфер і сонячних прикрас." },
  // ---------- Тір 7 — Іггдрасиль ----------
  ygg_heartwood: { name: "Серцевина Іггдрасиля", g: "f", craftTier: 7, price: 1500, description: "Окам'яніла серцевина Світового Дерева, твердіша за будь-який метал. З неї вирізають зброю." },
  ygg_bark:      { name: "Кора Іггдрасиля",   g: "f", craftTier: 7, price: 900,  description: "Кора Світового Дерева, яку не прорубає навіть меч Сурта. Броня й щити." },
  ygg_root:      { name: "Корінь Іггдрасиля", g: "m", craftTier: 7, price: 900,  description: "Живий корінь, що досі шукає воду. Посохи, ремені й переплетення броні." },
  ygg_sap:       { name: "Золотий сік Іггдрасиля", g: "m", craftTier: 7, price: 1200, description: "Кров Іггдрасиля — золотий сік, що загоює рани Дерева. Скріплює кожну річ тіру 7." },
  mimir_water:   { name: "Вода з джерела Мімира", g: "f", craftTier: 7, price: 2500, description: "Крапля мудрості з-під кореня Дерева, за ковток якої Одін віддав око. Серце Мімирових сфер." },
  star_spark:    { name: "Зоряна іскра",      g: "f", craftTier: 7, price: 3000, description: "Іскра Муспельгейму, яку боги колись прибили до неба зорею. Для зоряних прикрас." }
};
for (const [id, m] of Object.entries(CRAFT_MATERIALS)) {
  ITEMS[id] = { name: m.name, g: m.g, craftTier: m.craftTier, type: "material", price: m.price,
                stackable: true, maxStack: MATERIAL_STACK, noShop: true, description: m.description };
}
// Прикраси (кільця, сережки, амулети): основа — магічний захист, решта — бонуси (рішення користувача 2026-11-17).
// Значення — половина захисту нагрудника того ж тіру; його й посилює гартування в Горні Сварога (rarity.js → temperKeys).
const JEWEL_MDEF = [0, 1, 5, 9, 15, 21, 28, 36];
for (const it of Object.values(ITEMS)) {
  if (it.type !== "accessory" || !it.tier) continue;
  const { magicDefense = 0, ...rest } = it.stats || {};
  it.stats = { magicDefense: Math.max(JEWEL_MDEF[it.tier] || 0, magicDefense), ...rest };   // основа — першою в описі
}

// Небесна іскра — лише легендарна, без інших рідкостей
ITEMS.heavenly_spark = {
  name: "Небесна іскра", type: "material", grade: "legendary", noGrades: true, price: 1000,
  stackable: true, maxStack: MATERIAL_STACK, noShop: true,
  description: "Вогник з горна Сварога. Без нього легендарна річ майже не народжується. Згоряє при куванні."
};

// ---------- Есенції стихій (стихії, етап 3 — зачарування в кузні; рішення користувача 2026-12-09) ----------
// По одній на стихію (data/enemies.js → ELEMENTS; поле essence — ключ стихії). Падають з ворогів своєї стихії
// (data/enemies.js → ESSENCE_DROP), лишаються після розбору речі зі стихією (craft.js → ESSENCE_SALVAGE),
// витрачаються на зачарування (craft.js → ENCHANT). Рідкостей немає (noGrades). Іконок поки немає — у клітинці назва;
// промти — «Есенції стихій (промти).txt».
const ESSENCES = {
  ess_fire:  { el: "fire",  name: "Есенція вогню",   description: "Жаринка, що не холоне й не обпікає долоню. Падає з ворогів стихії вогню. Нею зачаровують зброю, щити й броню в кузні власного дому або Гільдії ремісників." },
  ess_earth: { el: "earth", name: "Есенція землі",   description: "Важкий теплий камінець, у якому б'ється серце гори. Падає з ворогів стихії землі. Нею зачаровують зброю, щити й броню в кузні власного дому або Гільдії ремісників." },
  ess_water: { el: "water", name: "Есенція води",    description: "Крапля, що не розтікається й не висихає. Падає з ворогів стихії води. Нею зачаровують зброю, щити й броню в кузні власного дому або Гільдії ремісників." },
  ess_wind:  { el: "wind",  name: "Есенція вітру",   description: "Подих бурі, замкнений у прозорій бульбашці. Падає з ворогів стихії вітру. Нею зачаровують зброю, щити й броню в кузні власного дому або Гільдії ремісників." },
  ess_light: { el: "light", name: "Есенція світла",  description: "Іскорка світанку, що сяє навіть у найглибшій печері. Падає з ворогів стихії світла. Нею зачаровують зброю, щити й броню в кузні власного дому або Гільдії ремісників." },
  ess_dark:  { el: "dark",  name: "Есенція темряви", description: "Холодний згусток тіні, що ховається від світла. Падає з ворогів стихії темряви. Нею зачаровують зброю, щити й броню в кузні власного дому або Гільдії ремісників." }
};
for (const [id, e] of Object.entries(ESSENCES)) {
  ITEMS[id] = { name: e.name, g: "f", type: "material", essence: e.el, price: 20, noGrades: true,
                stackable: true, maxStack: MATERIAL_STACK, noShop: true, description: e.description };
}

// ---------- АЛХІМІЯ: трави, мінерали, порожні колби, зілля тірів 4–8 (alchemy.js; дані — «Зілля — проєкт.xlsx») ----------
// Трави (зілля здоров'я) — з Лісопилок, мінерали (зілля мани) — з Шахт; колби продає Торгова гільдія та її філіали.
// Рідкостей у них немає (noGrades). Іконки — промти «Алхімія - матеріали, колби й зілля (промти).txt»; поки їх немає — у клітинці назва.
const ALCH_MATERIALS = {
  alch_plantain:      { name: "Подорожник",              tier: 1, kind: "hp", price: 1,  description: "Широке листя з придорожніх стежок. Найпростіша трава для зілля здоров'я." },
  alch_st_johns_wort: { name: "Звіробій",                tier: 2, kind: "hp", price: 2,  description: "Жовті квіти, що, кажуть, «звіра б'ють». Основа середнього зілля здоров'я." },
  alch_alf_chamomile: { name: "Альвійська ромашка",      tier: 3, kind: "hp", price: 4,  description: "Ромашка з золотим серцем, що світиться в сутінках Темного лісу." },
  alch_sea_grass:     { name: "Морська трава",           tier: 4, kind: "hp", price: 8,  description: "Довгі зелені стрічки з берегів Альвгейму й Ванагейму, ще мокрі від моря." },
  alch_cave_mushroom: { name: "Печерний гриб",           tier: 5, kind: "hp", price: 14, description: "Блідий гриб з синім сяйвом. Росте в печерах двергів і в холодних ущелинах йотунів." },
  alch_ash_root:      { name: "Попелястий корінь",       tier: 6, kind: "hp", price: 25, description: "Обвуглений корінь з Муспельгейму, у тріщинах якого досі жевріє вогонь." },
  alch_idunn_blossom: { name: "Цвіт Ідунниних яблунь",   tier: 7, kind: "hp", price: 40, description: "Біло-рожевий цвіт з садів Асгарду, що пахне вічною молодістю." },
  alch_ice_moss:      { name: "Крижаний мох",            tier: 8, kind: "hp", price: 60, description: "Мох, укритий інеєм, — єдине живе, що росте біля коріння в Ніфльгеймі." },
  alch_blue_salt:     { name: "Блакитна сіль",           tier: 1, kind: "mp", price: 1,  description: "Грубі блакитні кристали з солоних жил Гардарики. Основа малого зілля мани." },
  alch_silver_dust:   { name: "Срібний пил",             tier: 2, kind: "mp", price: 2,  description: "Дрібний блискучий пил зі срібних штолень." },
  alch_moonstone:     { name: "Місячний камінь",         tier: 3, kind: "mp", price: 4,  description: "Молочно-білий камінь, у якому ходить синє світло." },
  alch_mist_quartz:   { name: "Туманний кварц",          tier: 4, kind: "mp", price: 8,  description: "Кварц, у якому застиг туман ванських боліт." },
  alch_crystal_dust:  { name: "Кристальний пил",         tier: 5, kind: "mp", price: 14, description: "Синьо-фіолетовий пил з кристалів, що освітлюють печери двергів." },
  alch_ember_sulfur:  { name: "Жарова сірка",            tier: 6, kind: "mp", price: 25, description: "Сірка з лавових рік — гаряча навіть у долонях." },
  alch_bifrost_dust:  { name: "Райдужний пил Біфросту",  tier: 7, kind: "mp", price: 40, description: "Пил усіх кольорів веселки, що осипається з мосту Біфрост." },
  alch_nifl_ice:      { name: "Крига Ніфльгейму",        tier: 8, kind: "mp", price: 60, description: "Прадавня темно-синя крига, що не тане ніколи." }
};
for (const [id, m] of Object.entries(ALCH_MATERIALS)) {
  ITEMS[id] = { name: m.name, type: "material", price: m.price, alchTier: m.tier, alchKind: m.kind, noGrades: true,
                stackable: true, maxStack: MATERIAL_STACK, noShop: true,
                description: `${m.description} Матеріал алхімії, тір ${m.tier}: зілля ${m.kind === "hp" ? "здоров'я" : "мани"}.` };
}
const ALCH_FLASKS = {
  alch_flask_1: { name: "Глиняна колба",          tier: 1, price: 1 },
  alch_flask_2: { name: "Скляна колба",           tier: 2, price: 5 },
  alch_flask_3: { name: "Кришталева колба",       tier: 3, price: 20 },
  alch_flask_4: { name: "Колба з морського скла", tier: 4, price: 40 },
  alch_flask_5: { name: "Колба двергів",          tier: 5, price: 70 },
  alch_flask_6: { name: "Жаротривка колба",       tier: 6, price: 150 },
  alch_flask_7: { name: "Небесна колба",          tier: 7, price: 220 },
  alch_flask_8: { name: "Колба з вічного льоду",  tier: 8, price: 300 }
};
for (const [id, f] of Object.entries(ALCH_FLASKS)) {
  ITEMS[id] = { name: f.name, type: "material", price: f.price, alchTier: f.tier, alchFlask: true, noGrades: true,
                stackable: true, maxStack: MATERIAL_STACK, noShop: true,
                description: `Порожня колба для зілля ${f.tier} тіру. Продає Торгова гільдія та її філіали.` };
}
// Зілля тірів 4–8 (тіри 1–3 — потрібні вище: potion_hp_small … potion_mp_large)
const ALCH_POTIONS = {
  potion_hp_t4: { name: "Зілля морської трави",  hp: 400,  price: 120 }, potion_mp_t4: { name: "Зілля туманного вина", mp: 240,  price: 130 },
  potion_hp_t5: { name: "Рудний настій двергів", hp: 600,  price: 180 }, potion_mp_t5: { name: "Кристальний відвар",   mp: 360,  price: 200 },
  potion_hp_t6: { name: "Попелясте зілля",       hp: 1000, price: 300 }, potion_mp_t6: { name: "Жарове зілля",         mp: 600,  price: 330 },
  potion_hp_t7: { name: "Зілля Ідунниних яблук", hp: 1500, price: 450 }, potion_mp_t7: { name: "Небесна роса",         mp: 900,  price: 500 },
  potion_hp_t8: { name: "Зілля вічної криги",    hp: 2200, price: 650 }, potion_mp_t8: { name: "Сльоза Хельгейму",     mp: 1300, price: 720 }
};
for (const [id, p] of Object.entries(ALCH_POTIONS)) {
  ITEMS[id] = { name: p.name, type: "consumable", price: p.price, stackable: true, maxStack: POTION_STACK, noShop: true,
                effect: p.hp ? { healHp: p.hp } : { healMp: p.mp },
                description: p.hp ? `Відновлює ${p.hp} здоров'я.` : `Відновлює ${p.mp} мани.` };
}

// Рід назв наявних матеріалів (для назв магічних/епічних/легендарних стопок)
Object.assign(ITEMS.rat_tail, { g: "m" }); Object.assign(ITEMS.rat_skin, { g: "f" });
Object.assign(ITEMS.wolf_pelt, { g: "f" }); Object.assign(ITEMS.wolf_fang, { g: "n" });
Object.assign(ITEMS.white_pelt, { g: "f" }); Object.assign(ITEMS.slime_gel, { g: "m" });

// ---------- РІДКІСТЬ МАТЕРІАЛІВ ----------
// Кожен матеріал має 4 рідкості — 4 окремі стопки: <id> (звичайна), <id>_magic, <id>_epic, <id>_legendary.
// Зламаних матеріалів немає. Рідкість показує рамка клітинки (як у речей) і колір назви.
const MATERIAL_GRADES = {
  magic:     { mult: 2.5, adj: { m: "Магічний",    f: "Магічна",    n: "Магічне",    pl: "Магічні" } },
  epic:      { mult: 6,   adj: { m: "Епічний",     f: "Епічна",     n: "Епічне",     pl: "Епічні" } },
  legendary: { mult: 20,  adj: { m: "Легендарний", f: "Легендарна", n: "Легендарне", pl: "Легендарні" } }
};
const lowerFirst = s => s.charAt(0).toLowerCase() + s.slice(1);
for (const [id, base] of Object.entries(ITEMS)) {
  if (base.type !== "material" || base.noGrades || base.gradeOf) continue;
  base.grade = "common";
  for (const [gr, conf] of Object.entries(MATERIAL_GRADES)) {
    ITEMS[`${id}_${gr}`] = {
      ...base, grade: gr, gradeOf: id,
      name: `${conf.adj[base.g || "m"]} ${lowerFirst(base.name)}`,
      price: Math.ceil(base.price * conf.mult), noShop: true
    };
  }
}
// Базовий матеріал за ID будь-якої рідкості: "iron_ingot_epic" → "iron_ingot"
function materialBase(id) { return ITEMS[id]?.gradeOf || id; }
// ID матеріалу потрібної рідкості: materialOfGrade("iron_ingot", "epic") → "iron_ingot_epic"
function materialOfGrade(id, grade) {
  const base = materialBase(id);
  return !grade || grade === "common" ? base : (ITEMS[`${base}_${grade}`] ? `${base}_${grade}` : base);
}

// ---------- КОМПЛЕКТИ (бонус за кілька вдягнених речей одного set) ----------
// pieces — скільки речей комплекту треба вдягнути (кільця/сережки рахуються кожна);
// bonusPct — відсоткові бонуси поверх уже підрахованих характеристик
//            (mpRegen: 50 — відновлення мани ×1,5).
const ITEM_SETS = {
  slime: {
    name: "Комплект слизу",
    pieces: 3,
    bonusPct: { mpRegen: 50 },
    text: "+50% до відновлення мани"
  }
};

// Скільки речей кожного комплекту вдягнено: { slime: 2, ... }
function equippedSetCounts(save) {
  const counts = {};
  for (const slot in save.equipment || {}) {
    const ref = save.equipment[slot];
    const id = ref && (typeof ref === "string" ? ref : ref.id);
    const set = ITEMS[id]?.set;
    if (set) counts[set] = (counts[set] || 0) + 1;
  }
  return counts;
}

// ---------- Допоміжні функції ----------

// Повертає опис предмета або null, якщо такого ID немає
function getItem(id) {
  return ITEMS[id] || null;
}

// Окремі іконки (assets/images/items/icon_<id>.webp, 256×256) — мають перевагу над спрайт-листом.
// Інші файли даних можуть додавати свої (data/runes.js → іконки рун icon_rune_<знак>.webp).
const ICON_FILES = new Set(["sword", "dagger", "axe", "bow", "staff", "shield", "quiver", "orb", "knife"]
  .flatMap(w => [1, 2, 3, 4, 5, 6, 7].map(t => `${w}_t${t}`)));
// Речі 4–7 виду: броня й прикраси (зброя — вище). Іконки — new_assets/*_T4_T7_all_assets.zip, вирівняні під розмір 1–3 виду
["steel", "dwarf", "asgard", "ygg"].forEach(m => ["head", "chest", "legs", "hands", "feet"].forEach(s => ICON_FILES.add(`${m}_${s}`)));
["ring", "amulet", "earring"].forEach(k => [4, 5, 6, 7].forEach(t => ICON_FILES.add(`${k}_t${t}`)));
// Мішечки, ключі данжів і матеріали кузні (спрайт-листи items_2: new_assets/new_assets/items/Items_2-1…3.png)
["pouch_small", "pouch_medium", "pouch_large", "key_cave_secret", "key_web_nest", "key_dark_throne",
 "heavenly_spark", "coal", "gem", "glass", "oak_wood", "ash_wood", "flax", "leather_strap", "flint", "lapis", "onyx",
 "copper_ore", "copper_ingot", "silver_ore", "silver_ingot", "iron_ore", "iron_ingot", "gold_ore", "gold_ingot",
 "key_alf_grove", "key_alf_lake", "key_alf_gardens", "key_alf_towers", "key_alf_freyr", "key_alf_beli",
 "key_van_shore", "key_van_marsh", "key_van_kvasir", "key_van_barrow", "key_van_temple", "key_van_ran",
 // матеріали тірів 4–7 (спрайт-лист new_assets/new_assets/items/Items_mats_t4-7.png)
 "steel_ingot", "platinum_ore", "platinum_ingot", "yew_wood", "seal_leather", "amber", "pearl", "darksteel_ingot", "ironwood", "lizard_leather", "rock_crystal", "rune_gem",
 "celestial_ore", "celestial_ingot", "sun_gold_ingot", "white_ash", "eagle_feather", "bifrost_shard", "ygg_heartwood", "ygg_bark", "ygg_root", "ygg_sap", "mimir_water", "star_spark",
 // матеріали Альвгейму (Items_mats_alf.png), трофеї Темного лісу (Items_mats_dark.png), креслення за слотом (Items_blueprints.png),
 // особливі сфери (v0.3.16; промти — H:\Game_NEW\Іконки й портрети, яких не вистачає (промти).txt)
 "silver_pollen", "mirror_scale", "spring_shoot", "dawn_shard", "golden_bristle", "stag_antler",
 "moth_wing", "necken_string", "rot_rose", "dawn_eye", "gullin_tusk", "beli_bronze",
 "shadow_fur", "bog_moss", "grave_bone", "spider_silk", "werewolf_fang", "witch_ash", "black_bark",
 "blueprint_head", "blueprint_chest", "blueprint_legs", "blueprint_hands", "blueprint_feet", "blueprint_main", "blueprint_off",
 "orb_veles", "orb_gods"]
  .forEach(id => ICON_FILES.add(id));
// Іконки, додані скриптом tools/add-image.js (окремі файли assets/images/items/icon_<id>.webp)
["key_svart_alvis", "key_svart_falls", "key_svart_forges", "key_svart_mines", "key_svart_mokkur", "key_svart_quarters", "key_svart_runes", "heavenly_ember", "storm_amulet", "storm_axe", "storm_bow", "storm_chest", "storm_dagger", "storm_earring", "storm_feet", "storm_hands", "storm_head", "storm_knife", "storm_legs", "storm_orb", "storm_quiver", "storm_ring", "storm_shield", "storm_staff", "storm_sword", "blueprint_amulet", "blueprint_earring", "blueprint_ring", "alch_alf_chamomile", "alch_ash_root", "alch_bifrost_dust", "alch_blue_salt", "alch_cave_mushroom", "alch_crystal_dust", "alch_ember_sulfur", "alch_flask_1", "alch_flask_2", "alch_flask_3", "alch_flask_4", "alch_flask_5", "alch_flask_6", "alch_flask_7", "alch_flask_8", "alch_ice_moss", "alch_idunn_blossom", "alch_mist_quartz", "alch_moonstone", "alch_nifl_ice", "alch_plantain", "alch_sea_grass", "alch_silver_dust", "alch_st_johns_wort", "potion_hp_large", "potion_hp_medium", "potion_hp_small", "potion_hp_t4", "potion_hp_t5", "potion_hp_t6", "potion_hp_t7", "potion_hp_t8", "potion_mp_large", "potion_mp_medium", "potion_mp_small", "potion_mp_t4", "potion_mp_t5", "potion_mp_t6", "potion_mp_t7", "potion_mp_t8", "andvaranaut", "bifrost_fragment", "drowned_token", "gjallarbru_shingle", "gnawed_root", "hugin_feather", "idunn_apple", "kvasir_mead_drop", "moth_pollen", "munin_feather", "naglfar_nail", "nokken_harp_string", "obsidian_key", "ran_net_knot", "rune_tablet_shard", "scout_token", "serpent_scale", "silver_coffin_nail", "sinmara_casket", "slime_king_crown", "spider_queen_stinger", "tax_purse", "witch_yarn", "wrapped_hammer", "potion_magic", "rat_skin", "rat_tail", "slime_gel", "white_pelt", "wolf_fang", "wolf_pelt"].forEach(id => ICON_FILES.add(id));
["key_jot_passes", "key_jot_thrymheim", "key_jot_ironwood", "key_jot_thrym", "key_jot_waste", "key_jot_utgard", "key_jot_hymir", "key_jot_serpent"].forEach(id => ICON_FILES.add(id));
["key_musp_ash", "key_musp_lava", "key_musp_forges", "key_musp_fortress", "key_musp_sinmara", "key_musp_ginnungagap", "key_musp_surtr"].forEach(id => ICON_FILES.add(id));
["key_asg_himinbjorg", "key_asg_fensalir", "key_asg_breidablik", "key_asg_bilskirnir", "key_asg_valhalla", "key_asg_vingolf", "key_asg_gladsheim", "key_asg_square", "key_asg_hlidskjalf"].forEach(id => ICON_FILES.add(id));
["key_nifl_border", "key_nifl_elivagar", "key_nifl_hvergelmir", "key_nifl_roots", "key_nifl_nidafjoll", "key_nifl_nidhogg", "key_nifl_gjallarbru", "key_nifl_gnipahellir", "key_nifl_helgrind", "key_nifl_nastrond", "key_nifl_eljudnir", "key_nifl_throne"].forEach(id => ICON_FILES.add(id));
// Броня й прикраси 1–3 виду, комплект слизу — нові окремі іконки (2026-11-16; промти — «Речі 1-3 тіру - іконки (промти).txt» у H:/Game_NEW), замість листів armor / accessory
["linen", "leather", "iron"].forEach(m => ["head", "chest", "legs", "hands", "feet"].forEach(sl => ICON_FILES.add(`${m}_${sl}`)));
["ring", "amulet", "earring"].forEach(k => [1, 2, 3].forEach(t => ICON_FILES.add(`${k}_t${t}`)));
["slime_ring", "slime_amulet", "slime_earring"].forEach(id => ICON_FILES.add(id));
const ICON_FILE_BASE = RPG.asset("assets/images/items/icon_");

// Стиль іконки предмета (окремий файл або клітинка спрайт-листа); null — іконки немає (буде заглушка)
function itemIconStyle(id) {
  const file = ITEMS[id]?.iconFile;                 // квестовий предмет може брати іконку іншої речі (поки своєї немає)
  if (file && !ICON_FILES.has(id) && ICON_FILES.has(file)) id = file;
  // Магічний / епічний / легендарний матеріал — іконка звичайного (рідкість видно з рамки комірки)
  if (!ICON_FILES.has(id) && ITEMS[id]?.gradeOf && ICON_FILES.has(ITEMS[id].gradeOf)) id = ITEMS[id].gradeOf;
  if (ICON_FILES.has(id)) {
    return { backgroundImage: `url("${ICON_FILE_BASE}${id}.webp")`, backgroundSize: "100% 100%",
             backgroundPosition: "0 0", backgroundRepeat: "no-repeat" };
  }
  const icon = ITEMS[id]?.icon;
  const sheet = icon && ICON_SHEETS[icon[0]];
  if (!sheet) return null;
  return spriteStyle(IMG_BASE + icon[0] + ICON_EXT, sheet.cols, sheet.rows, ICON_SIZE, ICON_GAP, icon[1]);
}

// Старі ID предметів (до нового списку) → нові. Застосовується при завантаженні сейву.
const ITEM_RENAMES = {
  sword_wood: "sword_t1", sword_iron: "sword_t1", sword_steel: "sword_t1",
  dagger_rusty: "dagger_t1", club_spiked: "axe_t1",
  staff_oak: "staff_t1", staff_moon: "staff_t1",
  shield_wood: "shield_t1", shield_iron: "shield_t1",
  cap_leather: "linen_head", hood_wolf: "linen_head",
  shirt_linen: "linen_chest", armor_leather: "linen_chest", armor_wolf: "linen_chest",
  pants_linen: "linen_legs", pants_leather: "linen_legs",
  boots_simple: "linen_feet", boots_leather: "linen_feet",
  ring_copper: "ring_t1", ring_silver: "ring_t1", amulet_fang: "amulet_t1"
};

// Чи можна вдягнути предмет
function isEquippable(id) {
  return !!ITEMS[id]?.slot;
}

// Ціни торговця: продає за 150%, купує за 50% (мінімум 1 золотий)
const SHOP_SELL_RATE = 1.5;
const SHOP_BUY_RATE = 0.5;
// save — для доручення Скруджа (quests.js → SCROOGE): провал — купівля в усіх крамницях ×1,2; 1 ранг торговця — продаж за 55%
const shopPriceMult = save => (RPG.scroogePriceMult?.(save) || 1) * (RPG.commPriceMult?.(save) || 1);   // ображений Скрудж; бард у шинку (commissions.js)
const shopBuyRate = save => (RPG.scroogeSellRate?.(save) || SHOP_BUY_RATE) + (RPG.heartSellBonus?.(save) || 0);   // торговець серця локації — +5 пунктів (hearts.js)
function shopSellPrice(id, save) { return Math.ceil((ITEMS[id]?.price || 0) * SHOP_SELL_RATE * shopPriceMult(save)); }
function shopBuyPrice(id, save)  { return Math.max(1, Math.floor((ITEMS[id]?.price || 0) * shopBuyRate(save))); }

Object.assign(RPG, { MATERIAL_STACK, POTION_STACK,
  SLOTS, SLOT_GROUPS, slotsFor, ITEM_RENAMES, STAT_NAMES, ITEMS, getItem, ITEM_ICON_FILES: ICON_FILES, CRAFT_MATERIALS, MATERIAL_GRADES, materialBase, materialOfGrade, itemIconStyle, spriteStyle, ICON_SHEETS, isEquippable,
  OFFHAND_RULES, OFF_TYPE_NAMES, offHandAllowed, offHandRuleText, ITEM_SETS, equippedSetCounts,
  SHOP_SELL_RATE, SHOP_BUY_RATE, shopSellPrice, shopBuyPrice, shopPriceMult, shopBuyRate
});
})(window.RPG);
