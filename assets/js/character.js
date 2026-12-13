// ============================================================
// ЛОГІКА ПЕРСОНАЖА: створення, характеристики, досвід,
// зміна професії, інвентар, скриня, екіпірування, розхідники,
// відновлення HP/MP, загибель, Храм, торгівля.
// Усі функції змінюють об'єкт save. Після змін викликай saveGame(save).
// ============================================================

(function (RPG) {
const { ITEMS, CLASSES, getClass, DEFAULT_CLASS, availableClassChanges,
        expForLevel, maxLevel, maxExp, levelFromExp, newSlotId, SAVE_VERSION } = RPG;

// ---------- Налаштування механік ----------
const REGEN_TICK_MS = 10000;      // відновлення кожні 10 секунд
const HOME_REGEN_PCT = 0.05;      // у Домівці додатково +5% HP і MP за 10 с
const RESPAWN_HP_PCT = 0.10;      // після відродження — 10% здоров'я
const RESPAWN_MP_PCT = 0;         // і 0% мани
const DEATH_EXP_MULT = 10;        // штраф: досвід за переможця(ів) × 10 …
const DEATH_MAX_PCT = 25;         // … але не більше 25% смужки досвіду рівня
const ITEM_LOSS_CHANCE = 0.005;   // 0,5% на кожну вдягнену річ
const QUEUE_SIZE = 6;             // скільки дій у черзі бою
const BUY_MAX = 10000;            // найбільше штук за одну покупку (повна клітинка ресурсів)

// «Молитва благодаті» (Храм): +2% макс. HP кожні 5 с і +3% макс. MP кожні 10 с,
// діє 10 хвилин реального часу (і поки гра закрита теж).
const GRACE = { durationMs: 10 * 60 * 1000, hpPct: 0.02, hpEveryMs: 5000, mpPct: 0.03, mpEveryMs: 10000 };
// «Благословіння Перуна» (рішення користувача 2026-12-05) — бафф новачка, що бігає соло: головний герой отримує його
// при першій появі у світі (нова гра) або, якщо він нижче 5 рівня, при першому запуску оновленої гри (save.js → migrateSave; один раз).
// Діє 8 годин реального часу (і поки гра закрита) або поки герой не досягне 5 рівня — що настане раніше; на 5 рівні закінчується назавжди.
// Дає: захист і магічний захист +10%, відновлення HP і MP +2% від максимуму за 1 с (calcStats — і в бою, і поза боєм),
// вампіризм 18% (battle.js → makeHero). Поки діє, на навчальних локаціях (data/enemies.js → LOCATIONS[…].novice — Ферма)
// не трапляються чемпіони й вороги вище рівня героя +1 (noviceGuard → maze.js → locationMazeOpts).
const PERUN = { name: "Благословіння Перуна", durationMs: 8 * 3600 * 1000, untilLevel: 5, defPct: 10, regenPct: 2, lifestealPct: 18 };
function grantPerun(save, now = Date.now()) {
  save.character.perun = { until: now + PERUN.durationMs };
}
// Скільки мс благословіння ще діє (0 — не діє)
function perunLeft(save, now = Date.now()) {
  const ch = save?.character, p = ch?.perun;
  if (!p || typeof p.until !== "number" || (ch.level || 1) >= PERUN.untilLevel) return 0;
  return Math.max(0, p.until - now);
}
const perunActive = (save, now) => perunLeft(save, now) > 0;
const perunLifesteal = save => (perunActive(save) ? PERUN.lifestealPct : 0);
// ---------- Удача (план бойових механік, пункт 9; рішення користувача 2026-12-11) ----------
// Другорядна характеристика 0–10 (calcStats → stats.luck). Джерела різного типу складаються, однакові — ні (діє найбільше):
//   руна Даждьбог (data/runes.js → runeTotals().luck — найсильніша з вдягнених: +2/+3/+4/+5), «П'яний» (DRUNK, +2).
// Дає: перекидання за бій (удача 1+ — 1, 7+ — 2; battle.js → luckTry): невдале ухилення від удару, що вбив би героя чи є критом,
//   і рятівний кидок проти контролю ворога; «прокляття» ворогів забирає 2 удачі до кінця бою (battle.js → LUCK_B).
//   Здобич: шанс підняти рідкість речі на ступінь — +2,5% за очко найвищої удачі в групі, до +25% (lootLuckUp).
//   Крафт, оцінювач і вороги удачі не мають. До v0.9.61 руна Даждьбог давала +3…9% «шансу вищої рідкості», і в групі руни складалися.
const HERO_LUCK = { cap: 10, rerolls: [[7, 2], [1, 1]], lootPerPoint: 2.5, lootCap: 25 };
const luckRerolls = luck => (HERO_LUCK.rerolls.find(([min]) => (luck || 0) >= min) || [0, 0])[1];
// Найвища удача серед героїв групи (members — вигляди сейву, party.js → partyMembers)
function groupLuck(members) {
  let best = 0;
  for (const ms of members || []) if (ms?.character) best = Math.max(best, calcStats(ms).luck || 0);
  return best;
}
// Бонус удачі групи до шансу підняти рідкість речі зі здобичі, %
const lootLuckUp = members => Math.min(HERO_LUCK.lootCap, groupLuck(members) * HERO_LUCK.lootPerPoint);

// «П'яний» (Шинок, кухоль медовухи): +2 удачі й −5 точності на 10 хв реального часу (і поки гра закрита).
// Кухоль — на всю групу вдома (живі, не в експедиції), ціна за кожного героя; повторний лише оновлює час (не складається)
const DRUNK = { name: "П'яний", luck: 2, accuracy: -5, durationMs: 10 * 60 * 1000, price: 15 };
function drunkLeft(save, now = Date.now()) {
  const d = save?.character?.drunk;
  return d && typeof d.until === "number" ? Math.max(0, d.until - now) : 0;
}
const drunkActive = (save, now) => drunkLeft(save, now) > 0;
const meadTeam = save => (RPG.aliveMembers ? RPG.aliveMembers(save) : [save]);
const meadCost = save => DRUNK.price * meadTeam(save).length;
function buyMead(save, now = Date.now()) {
  const team = meadTeam(save);
  if (!team.length) return { ok: false, reason: "Усі герої групи полягли — пити нікому." };
  const cost = DRUNK.price * team.length;
  if ((save.character.gold || 0) < cost) return { ok: false, reason: `Не вистачає золота: потрібно ${cost}.` };
  save.character.gold -= cost;
  for (const ms of team) ms.character.drunk = { until: now + DRUNK.durationMs };
  return { ok: true, cost, heroes: team.length };
}

// Навчальна локація під благословінням: без чемпіонів і ворогів вище рівня героя +1
function noviceGuard(save, locationId) {
  return !!RPG.LOCATIONS?.[locationId]?.novice && perunActive(save);
}
// Ціна: сам — 100; група з n героїв (2–6) — 100 + (100 + 10 × n)
function graceCost(n) {
  return n <= 1 ? 100 : 100 + (100 + 10 * n);
}
// Перерозподіл атрибутів у Мерії: n × 500 + 500 × pct%,
// де n — порядковий номер цього скидання (1, 2, 3…), pct — накопичена надбавка:
// після кожного скидання вона зростає на випадкові 10–30%.
const RESET_BASE = 500;
const RESET_STEP_PCT = [10, 30];
function attrResetCost(n, pct) {
  return Math.round(n * RESET_BASE + RESET_BASE * (pct || 0) / 100);
}

// Скільки речей максимум можна втратити за одну смерть
function maxItemLoss(level) {
  if (level <= 10) return 1;
  if (level <= 20) return 2;
  if (level < 30) return 3;          // 21–29 — на майбутнє
  return RPG.randInt(3, 4);          // 30+ — від 3 до 4
}

// ---------- Стать героя (поки впливає лише на текст розмов і літопису) ----------
// save.character.gender = "m" | "f". Старі сейви без поля: жіноче ім'я зі списку найму → "f", інакше "m".
const FEMALE_NAMES = new Set(["Олена", "Мирослава", "Дарина", "Соломія", "Ярина", "Оксана", "Христина", "Леся", "Устина", "Злата"]);
function heroGender(ms) {
  const c = ms?.character || {};
  if (c.gender === "m" || c.gender === "f") return c.gender;
  return FEMALE_NAMES.has(String(c.name || "").trim()) ? "f" : "m";
}
// Слово за статтю: gw(save, "готовий", "готова")
function gw(ms, m, f) { return heroGender(ms) === "f" ? f : m; }

// ---------- Створення нового персонажа ----------

function createNewSave(name, classId = DEFAULT_CLASS, gender = null) {
  const cls = getClass(classId);
  name = String(name || "");
  const save = {
    id: newSlotId(),
    saveVersion: SAVE_VERSION,
    createdAt: Date.now(),
    savedAt: Date.now(),
    character: {
      name: name.trim() || "Герой",
      gender: gender === "f" ? "f" : gender === "m" ? "m" : (FEMALE_NAMES.has(name.trim()) ? "f" : "m"),
      classId,              // поточна професія
      level: 1,             // рівень у поточній професії
      exp: 0,               // досвід у поточній професії (накопичується)
      totalExp: 0,          // весь зароблений досвід за гру (ніколи не зменшується)
      classHistory: [],     // попередні професії: [{ classId, level, exp }]
      attrs: { ...cls.baseAttrs },
      freePoints: 0,        // вільні очки атрибутів
      gold: cls.startGold,
      kills: 0,             // скільки ворогів переможено
      deaths: 0,
      hp: 0,   // заповнимо нижче, після підрахунку характеристик
      mp: 0,
      regenAt: Date.now(),  // коли востаннє рахували відновлення
      mastery: {},          // володіння зброєю: { sword: 0..50, ... } (data/skills.js; без професії — до 20)
      skills: {},           // активні навички: { skillId: 1..10 }
      forks: {},            // розвилки навичок: { skillId: { 5: 0|1, 10: 0|1 } } (data/skills.js → FORKS)
      skillExp: {},         // досвід навичок до наступного рівня: { skillId: очки } (data/skills.js → addSkillExp)
      know: {}              // знання ремесла (craftknow.js): новий герой — з нуля, без знань за майстерність
    },
    equipment: {},
    inventory: [],
    lootLuck: RPG.newLuck(),   // прихований лічильник рідкісних речей (rarity.js)
    chests: { main: [] },   // сховища скринь: { storageId: [{ id, qty }] } — речі не зникають при смерті
    battleQueue: ["attack"],   // черга дій у бою (до QUEUE_SIZE)
    location: { map: cls.startLocation, page: "game" },
    settings: { battleView: "stepByStep" }   // або "result"
  };

  for (const it of cls.startItems) {
    const item = ITEMS[it.id];
    if (!item) continue;
    if (it.equip && item.slot) save.equipment[equipSlotFor(save, it.id)] = RPG.makeItem(it.id, "common", { fromShop: true });
    else addItem(save, it.id, it.qty || 1);
  }

  fullHeal(save);
  return save;
}

// ---------- Характеристики ----------
// Максимальні значення НЕ зберігаються — завжди рахуються:
// база професії + приріст за рівні + атрибути + екіпірування

const STAT_KEYS = ["hp", "mp", "attack", "magic", "defense", "magicDefense", "speed",
                   "crit", "dodge", "accuracy", "ccRes", "critRes", "blockPhys", "blockMag", "hpRegen", "mpRegen", "attackSpeedPct", "skillPct", "critDmg", "attackPct",
                   "atkPct", "magicPct", "defensePct", "magicDefensePct", "hpPct", "hpRegenPct", "mpRegenPct", "luck"];
const DECIMAL_KEYS = ["crit", "dodge", "ccRes", "critRes", "blockPhys", "blockMag", "hpRegen", "mpRegen", "attackSpeedPct",
                      "atkPct", "magicPct", "defensePct", "magicDefensePct", "hpPct", "hpRegenPct", "mpRegenPct"];

// trace — необов'язковий об'єкт: якщо передати {}, у нього запишеться, з чого склалась
// кожна характеристика: trace[key] = [{ label, value }] (сторінка «Персонаж» → підказки «i»).
// Сума value дорівнює результату до округлення; округлення — окремим рядком.
// Межа швидкості залежить від професії й рівня (stats.js → STAT_CAP):
// без професії — 250; професія (тір 2) і рівень 25+ — 350; друга професія (тір 3) і рівень 51+ — 450
function speedCap(save) {
  const CAP = RPG.STAT_CAP;
  const tier = getClass(save.character.classId).tier || 1;
  const lvl = save.character.level || 1;
  if (tier >= 3 && lvl >= 51) return CAP.speedProf2;
  if (tier >= 2 && lvl >= 25) return CAP.speedProf;
  return CAP.speed;
}

function calcStats(save, trace = null) {
  const cls = getClass(save.character.classId);
  const lvl = save.character.level;
  const stats = {};
  for (const key of STAT_KEYS) stats[key] = 0;
  // Записати частку: delta — на скільки змінилось значення
  const note = (key, label, delta) => {
    if (!trace || !delta || Math.abs(delta) < 1e-9) return;
    (trace[key] ??= []).push({ label, value: delta });
  };
  // Змінити значення через функцію і записати різницю
  const change = (key, label, fn) => {
    const before = stats[key] || 0;
    stats[key] = fn(before);
    note(key, label, stats[key] - before);
  };

  for (const key in cls.baseStats) {
    const grow = (cls.growth[key] || 0) * (lvl - 1);
    stats[key] += cls.baseStats[key] + grow;
    note(key, `Професія «${cls.name}»`, cls.baseStats[key]);
    note(key, "Рівень", grow);
  }
  // Сила криту: база ×1,5 (150%) у всіх; бонуси — зі зброї та сережок
  stats.critDmg = RPG.STAT_CAP.critDmgBase;
  note("critDmg", "Основа: критичний удар ×1,5", stats.critDmg);
  // Точність: основа 100 у всіх (stats.js → ACCURACY); Спритність і слоти речей додають
  stats.accuracy = RPG.ACCURACY?.base ?? 100;
  note("accuracy", "Основа", stats.accuracy);

  // Атрибути (власні + з речей)
  const attrs = RPG.totalAttrs(save);
  addStats(stats, RPG.attrBonuses(attrs, save.character.classId));      // Атака й Сила магії — за вагами професії
  if (trace && RPG.attrContrib) {
    for (const [key, parts] of Object.entries(RPG.attrContrib(attrs, save.character.classId))) {
      for (const pt of parts) note(key, pt.label, pt.value);
    }
  }

  // Бойові бонуси речей (атрибути з речей уже враховані вище).
  // Крит / ухилення / швидкість з ЛЕГЕНДАРНИХ речей відкладаємо окремо:
  // спершу все інше впирається в ліміт, а легендарні додаються зверху.
  const legendOver = {};
  for (const slot in save.equipment) {
    const ref = save.equipment[slot];
    const st = RPG.itemStats(ref);
    const legendary = RPG.rarityOf(ref) === "legendary";
    const offWeapon = slot === "offHand" && ITEMS[RPG.refId(ref)]?.weaponType;
    const name = trace ? RPG.itemFullName(ref) : "";
    for (const key in st) {
      if (key in RPG.ATTRS) continue;
      if (offWeapon && key === "attack") continue;   // атака другої сокири — окремим ударом (dualWield)
      if (legendary && RPG.LEGEND_OVERCAP.includes(key)) legendOver[key] = (legendOver[key] || 0) + st[key];
      else { stats[key] = (stats[key] || 0) + st[key]; note(key, `Річ: ${name}`, st[key]); }
    }
  }

  // Руни в гніздах вдягнених речей (data/runes.js → runeTotals): числа й пункти — до ліміту, як і речі
  const runes = RPG.runeTotals ? RPG.runeTotals(save) : null;
  if (runes) {
    for (const [key, v] of Object.entries(runes.flat)) { stats[key] = (stats[key] || 0) + v; note(key, "Руни в гніздах", v); }
    if (runes.luck) { stats.luck += runes.luck; note("luck", "Руна Даждьбог (діє найсильніша)", runes.luck); }
  }

  // Володіння вдягненою зброєю (data/skills.js)
  const mastery = RPG.masteryBonus ? RPG.masteryBonus(save) : {};
  for (const key in mastery) {
    if (key !== "attackSpeedPct") { stats[key] = (stats[key] || 0) + mastery[key]; note(key, "Володіння вдягненою зброєю (Тренер)", mastery[key]); }
  }

  // Пасивні навички (data/skills.js → kind "passive"): % до характеристик, крит/ухилення — у пунктах
  const pas = RPG.passiveBonus ? RPG.passiveBonus(save) : {};
  const PCT = { hpPct: "hp", mpPct: "mp", attackPct: "attack", magicPct: "magic",
                defensePct: "defense", magicDefensePct: "magicDefense", speedPct: "speed" };
  for (const [k, stat] of Object.entries(PCT)) if (pas[k]) change(stat, "Пасивні навички", v => v * (1 + pas[k] / 100));
  if (pas.crit) change("crit", "Пасивні навички", v => v + pas.crit);
  if (pas.dodge) change("dodge", "Пасивні навички", v => v + pas.dodge);
  if (pas.critDmg) change("critDmg", "Пасивні навички", v => v + pas.critDmg);   // «Холодна кров» Убивці — у % сили криту

  // Руни: % до атаки, захисту, магічного захисту, здоров'я й відновлення
  if (runes) for (const [key, v] of Object.entries(runes.pct)) change(key, "Руни в гніздах", x => x * (1 + v / 100));

  // Артефакти: «Атака, %» — і до атаки, і до сили магії (data/artifacts.js)
  if (stats.attackPct) {
    const p = stats.attackPct;
    change("attack", "Артефакти: атака, %", v => v * (1 + p / 100));
    change("magic", "Артефакти: атака, %", v => v * (1 + p / 100));
  }

  // Слоти речей (rarity.js → слоти характеристик): «Атака, %», «Захист, %»… — до своєї характеристики
  const ITEM_PCT = { atkPct: "attack", magicPct: "magic", defensePct: "defense", magicDefensePct: "magicDefense", hpPct: "hp" };
  for (const [k, stat] of Object.entries(ITEM_PCT)) {
    const p = stats[k];
    if (p) change(stat, `Речі: ${RPG.STAT_NAMES?.[k] || k}`, v => v * (1 + p / 100));
  }

  // Межі (STAT_CAP) діють один раз — у самому кінці, на суму з усіх джерел, і з легендарними речами теж
  const CAP = RPG.STAT_CAP;
  for (const key in legendOver) change(key, "Легендарні речі", v => v + legendOver[key]);

  // Швидкість атаки з володіння (напр. лук до +25%) — теж після першого ліміту,
  // а остаточна межа (STAT_CAP.speed) — нижче, разом з іншими
  stats.attackSpeedPct = mastery.attackSpeedPct || 0;
  note("attackSpeedPct", "Володіння вдягненою зброєю (Тренер)", stats.attackSpeedPct);
  if (stats.attackSpeedPct) change("speed", "Швидкість атаки (володіння зброєю)", v => v * (1 + stats.attackSpeedPct / 100));

  // Бонуси комплектів (data/items.js → ITEM_SETS), поверх усього іншого
  const setCounts = RPG.equippedSetCounts ? RPG.equippedSetCounts(save) : {};
  // steps — ступені комплекту (3 і 5 частин, data/profsets.js); без steps — один бонус за set.pieces
  for (const [setId, n] of Object.entries(setCounts)) {
    const set = RPG.ITEM_SETS[setId];
    if (!set) continue;
    const steps = set.steps || [{ pieces: set.pieces, pct: set.bonusPct }];
    for (const st of steps) {
      if (n < st.pieces) continue;
      const label = set.steps ? `${set.name} (${st.pieces})` : set.name;
      for (const [key, pct] of Object.entries(st.pct || {})) change(key, label, v => (v || 0) * (1 + pct / 100));
      for (const [key, add] of Object.entries(st.add || {})) change(key, label, v => (v || 0) + add);
    }
  }

  // Благословіння Перуна (PERUN): захист і маг. захист +10%, відновлення HP і MP +2% від максимуму за 1 с
  if (perunActive(save)) {
    change("defense", PERUN.name, v => v * (1 + PERUN.defPct / 100));
    change("magicDefense", PERUN.name, v => v * (1 + PERUN.defPct / 100));
    change("hpRegenPct", PERUN.name, v => (v || 0) + PERUN.regenPct);
    change("mpRegenPct", PERUN.name, v => (v || 0) + PERUN.regenPct);
  }
  // «П'яний» (DRUNK): удача +2 (до межі удачі), точність −5 (після межі точності — нижче)
  const drunk = drunkActive(save);
  if (drunk) change("luck", DRUNK.name, v => v + DRUNK.luck);

  // Остаточні межі — і з легендарними речами, володінням зброєю та комплектами: більше не враховується
  // (підказка «i» показує, скільки зрізано понад межу)
  change("crit", "Обмеження максимуму", v => Math.min(v, CAP.crit));
  change("dodge", "Обмеження максимуму", v => Math.min(v, CAP.dodge));
  change("accuracy", "Обмеження максимуму", v => Math.min(v, CAP.accuracy));
  change("ccRes", "Обмеження максимуму", v => Math.min(v, CAP.ccRes));
  change("critRes", "Обмеження максимуму", v => Math.min(v, CAP.critRes));
  change("luck", "Обмеження максимуму", v => Math.min(v, HERO_LUCK.cap));
  if (drunk) change("accuracy", DRUNK.name, v => v + DRUNK.accuracy);   // штраф — і героям із точністю понад межу
  change("speed", "Обмеження максимуму", v => Math.min(v, speedCap(save)));
  change("critDmg", "Обмеження максимуму", v => Math.min(v, CAP.critDmg));
  change("blockPhys", "Обмеження максимуму", v => Math.min(v, CAP.block));
  change("blockMag", "Обмеження максимуму", v => Math.min(v, CAP.block));

  for (const key in stats) {
    const raw = stats[key];
    stats[key] = DECIMAL_KEYS.includes(key)
      ? Math.round(stats[key] * 10) / 10
      : Math.floor(stats[key]);
    note(key, "Округлення", stats[key] - raw);
  }
  return stats;
}

function addStats(target, source) {
  for (const key in source) target[key] = (target[key] || 0) + source[key];
}

// Не даємо поточному HP/MP бути більшим за максимум
function clampHpMp(save) {
  const s = calcStats(save);
  const ch = save.character;
  ch.hp = Math.max(0, Math.min(ch.hp, s.hp));
  ch.mp = Math.max(0, Math.min(ch.mp, s.mp));
}

function fullHeal(save) {
  const s = calcStats(save);
  save.character.hp = s.hp;
  save.character.mp = s.mp;
}

// ---------- Відновлення HP / MP з часом ----------
// Відновлення за 1 секунду (рішення користувача 2026-11-25): HP = Витривалість × 0,2 + Сила × 0,1 + числові бонуси
//   + «Відновлення HP, % за 1 с» × макс. HP / 100; MP = Дух × 0,2 + Інтелект × 0,1 + бонуси + «Відновлення MP, %» × макс. MP / 100.
// Діє і в бою (battle.js: 1 раунд = 1 секунда), і поза боєм — тиком кожні 10 секунд (×10).
// У Домівці додатково +5% від максимуму HP і MP.
// Рахується і за час, поки гра була закрита.
// Повертає true, якщо щось змінилося (тоді варто зберегти гру).

// s — результат calcStats
function regenPerSecond(s) {
  return {
    hp: (s.hpRegen || 0) + s.hp * (s.hpRegenPct || 0) / 100,
    mp: (s.mpRegen || 0) + s.mp * (s.mpRegenPct || 0) / 100
  };
}

function regenPerTick(save) {
  const s = calcStats(save);
  const home = RPG.getLocation(save.location.map).type === "home";
  const sec = REGEN_TICK_MS / 1000, ps = regenPerSecond(s);
  return {
    hp: ps.hp * sec + (home ? s.hp * HOME_REGEN_PCT : 0),
    mp: ps.mp * sec + (home ? s.mp * HOME_REGEN_PCT : 0),
    home
  };
}

// Тики «Молитви благодаті»: окремо від звичайного відновлення
function applyGrace(save, now) {
  const ch = save.character, g = ch.grace;
  if (!g) return false;
  const end = Math.min(now, g.until);
  const hpTicks = Math.max(0, Math.floor((end - g.hpAt) / GRACE.hpEveryMs));
  const mpTicks = Math.max(0, Math.floor((end - g.mpAt) / GRACE.mpEveryMs));
  g.hpAt += hpTicks * GRACE.hpEveryMs;
  g.mpAt += mpTicks * GRACE.mpEveryMs;
  let changed = false;
  if ((hpTicks || mpTicks) && ch.hp > 0 && !ch.dead) {
    const s = calcStats(save);
    const hp = Math.min(s.hp, ch.hp + Math.round(s.hp * GRACE.hpPct * hpTicks));
    const mp = Math.min(s.mp, ch.mp + Math.round(s.mp * GRACE.mpPct * mpTicks));
    changed = hp !== ch.hp || mp !== ch.mp;
    ch.hp = hp; ch.mp = mp;
  }
  if (now >= g.until) { delete ch.grace; changed = true; }
  return changed;
}

// Скільки мілісекунд ще діє «Молитва благодаті» (0 — не діє)
function graceLeft(save, now = Date.now()) {
  const g = save.character.grace;
  return g ? Math.max(0, g.until - now) : 0;
}

// Храм, Черниця: «Молитва благодаті» для всієї групи
function buyGrace(save, now = Date.now()) {
  if (RPG.getLocation(save.location.map).type !== "temple") return { ok: false, reason: "Молитву читають лише в Храмі." };
  const members = RPG.partyMembers ? RPG.partyMembers(save) : [save];
  const cost = graceCost(members.length);
  if (save.character.gold < cost) return { ok: false, reason: `Потрібно ${cost} золота на пожертву.` };
  save.character.gold -= cost;
  for (const ms of members) {
    applyRegen(ms, now);
    ms.character.grace = { until: now + GRACE.durationMs, hpAt: now, mpAt: now };
  }
  return { ok: true, cost, count: members.length };
}

// Мерія, Розпорядник: повернути атрибути, які гравець вкладав сам
function attrResetPct(ch) {
  // старі збереження: лише лічильник скидань — рахуємо по 20% за кожне
  if (typeof ch.attrResetPct !== "number") ch.attrResetPct = (ch.attrResets || 0) * 20;
  return ch.attrResetPct;
}
function attrResetPrice(save) {
  return attrResetCost((save.character.attrResets || 0) + 1, attrResetPct(save.character));
}
function investedAttrs(save) {
  const ch = save.character;
  const base = getClass(ch.classHistory?.[0]?.classId || ch.classId).baseAttrs || {};
  let sum = 0;
  for (const k of Object.keys(RPG.ATTRS)) sum += Math.max(0, (ch.attrs[k] || 0) - (base[k] || 0));
  return { base, sum };
}
function resetAttrs(save) {
  const ch = save.character;
  const { base, sum } = investedAttrs(save);
  if (!sum) return { ok: false, reason: "Повертати нічого — очки ще не розподілені." };
  const cost = attrResetPrice(save);
  if (ch.gold < cost) return { ok: false, reason: `Потрібно ${cost} золота.` };
  ch.gold -= cost;
  for (const k of Object.keys(RPG.ATTRS)) {
    if ((ch.attrs[k] || 0) > (base[k] || 0)) ch.attrs[k] = base[k] || 0;
  }
  ch.freePoints = (ch.freePoints || 0) + sum;
  ch.attrResets = (ch.attrResets || 0) + 1;
  ch.attrResetPct = attrResetPct(ch) + RPG.randInt(RESET_STEP_PCT[0], RESET_STEP_PCT[1]);
  clampHpMp(save);
  return { ok: true, cost, points: sum };
}

function applyRegen(save, now = Date.now()) {
  const ch = save.character;
  if (!ch.regenAt || ch.regenAt > now) { ch.regenAt = now; return true; }
  // У данжі (dungeon.js) відновлення не працює — лише навички лікування.
  // Час не накопичується, тож після виходу з данжу «запасу» тиків не буде.
  if (save.dungeon) { ch.regenAt = now; return false; }
  const graceChanged = applyGrace(save, now);
  const ticks = Math.floor((now - ch.regenAt) / REGEN_TICK_MS);
  if (ticks <= 0) return graceChanged;
  ch.regenAt += ticks * REGEN_TICK_MS;

  const s = calcStats(save);
  const per = regenPerTick(save);
  const beforeHp = ch.hp, beforeMp = ch.mp;
  if (ch.hp > 0 && !ch.dead) {   // полеглих не лікує — їх відроджує молитва в Храмі
    ch.hp = Math.min(s.hp, ch.hp + per.hp * ticks);
    ch.mp = Math.min(s.mp, ch.mp + per.mp * ticks);
  }
  return graceChanged || ch.hp !== beforeHp || ch.mp !== beforeMp;
}

// Скільки мілісекунд до наступного відновлення
function msToNextRegen(save, now = Date.now()) {
  const left = REGEN_TICK_MS - ((now - (save.character.regenAt || now)) % REGEN_TICK_MS);
  return Math.max(0, left);
}

// ---------- Досвід та рівні ----------
// Досвід НЕ скидається при новому рівні — він постійно росте,
// а рівень визначається за таблицею поточної професії.
// Повертає масив нових рівнів, напр. [3] або [3, 4], щоб показати повідомлення

// ---------- Межа рівня ----------
// Усі герої — до 30 рівня. Після першої перемоги над Белі (фінальний бос Альвгейму, світ 3) межа для героїв
// з професією (будь-яка, крім Селянина) — 50. Перемоги над босами — save.bossKills[id] (page-game.js → нагорода).
// Межа 60 — лише другій професії (тір 3) і лише з відкритим Асгардом (світ 8 — перша перемога над Суртом).
// Другої професії в грі ще немає (рішення 2026-11-21: «Світ 8 - Асгард - рішення.txt»), тож поки межа — 50 для всіх.
const LEVEL_CAP_BASE = 30;
const LEVEL_CAP_PROFESSION = 50;
const LEVEL_CAP_SECOND = 60;
const LEVEL_CAP_BOSS = "alf_boss_beli";
const LEVEL_CAP_SECOND_BOSS = "musp_boss_surtr";
function levelCapOpen(save) { return !!save.bossKills?.[LEVEL_CAP_BOSS]; }
function levelCap(save) {
  const ch = save.character;
  const cls = getClass(ch.classId);
  const top = maxLevel(cls.levelTable);
  let cap = ch.classId !== RPG.DEFAULT_CLASS && levelCapOpen(save) ? LEVEL_CAP_PROFESSION : LEVEL_CAP_BASE;
  if (cap === LEVEL_CAP_PROFESSION && (cls.tier || 1) >= 3 && save.bossKills?.[LEVEL_CAP_SECOND_BOSS]) cap = LEVEL_CAP_SECOND;
  return Math.min(cap, top);
}

// На межі 50 (перша професія) досвід набирається до шкали 51 рівня, але зупиняється за EXP_HOLD до нього —
// доки Ульф Сто Клинків не обміняє знаки на другу професію (prof2.js; рішення 2026-12-02). Інші межі — як були.
const EXP_HOLD = 1000;
function expHold(save) {
  const table = getClass(save.character.classId).levelTable;
  const cap = levelCap(save);
  if (cap !== LEVEL_CAP_PROFESSION || maxLevel(table) <= cap) return null;
  if ((getClass(save.character.classId).tier || 1) >= 3) return null;   // знаки вже обміняно: до Сурта 50 — звичайний максимум
  return expForLevel(table, cap + 1) - EXP_HOLD;
}

function addExp(save, amount) {
  const ch = save.character;
  const table = getClass(ch.classId).levelTable;
  const cap = expHold(save) ?? expForLevel(table, levelCap(save));     // досвід — не більше початку рівня-межі (на 50 — до зупинки перед 51)

  // на максимумі досвід більше не нараховується
  const gained = Math.max(0, Math.min(Math.floor(amount), cap - ch.exp));
  ch.exp += gained;
  ch.totalExp += gained;

  const oldLevel = ch.level;
  ch.level = Math.min(levelFromExp(table, ch.exp), levelCap(save));
  if (ch.perun && ch.level >= PERUN.untilLevel) ch.perun.until = 0;   // Благословіння Перуна — до 5 рівня, назавжди

  const levelUps = [];
  for (let lvl = oldLevel + 1; lvl <= ch.level; lvl++) {
    levelUps.push(lvl);
    ch.freePoints = (ch.freePoints || 0) + RPG.POINTS_PER_LEVEL;
  }
  if (levelUps.length) fullHeal(save);      // новий рівень = повне лікування
  return levelUps;
}

// Межі смужки досвіду рівня level: { start, needed }
function levelBar(table, level) {
  const start = expForLevel(table, level);
  let next = expForLevel(table, level + 1);
  if (!isFinite(next)) next = start + (start - expForLevel(table, Math.max(1, level - 1)));   // максимальний рівень
  return { start, needed: Math.max(1, next - start) };
}

// Штраф досвіду за смерть.
// Знімається amount досвіду, але не більше DEATH_MAX_PCT (25%) смужки поточного рівня.
// Якщо на поточному рівні набрано менше, ніж штраф, — залишок (у відсотках)
// знімається вже зі смужки попереднього рівня: рівень знижується, а разом з ним
// зникають бонуси за цей рівень (приріст професії, сталі атрибути, вільні очки).
// Нижче 1 рівня поточної професії не опускається.
// Повертає { pct, expLost, levelDown, newLevel, pointsLost }
function deathExpPenalty(save, amount) {
  const ch = save.character;
  const table = getClass(ch.classId).levelTable;
  const oldLevel = ch.level;
  const before = ch.exp;
  const bar = levelBar(table, ch.level);
  const pct = Math.min(DEATH_MAX_PCT, (Math.max(0, amount) / bar.needed) * 100);
  const curPct = ((ch.exp - bar.start) / bar.needed) * 100;
  if (pct <= curPct || ch.level <= 1) {
    ch.exp = Math.max(ch.level <= 1 ? 0 : bar.start, ch.exp - Math.round(pct / 100 * bar.needed));
  } else {
    const rest = pct - curPct;                          // скільки % лишилось зняти
    const prev = levelBar(table, ch.level - 1);
    ch.exp = Math.max(prev.start, bar.start - Math.max(1, Math.round(rest / 100 * prev.needed)));
  }
  ch.level = levelFromExp(table, ch.exp);
  const lost = Math.max(0, oldLevel - ch.level);
  const pointsLost = lost ? removeLevelPoints(save, lost * RPG.POINTS_PER_LEVEL) : 0;
  if (lost) clampHpMp(save);
  return { pct: Math.round(pct * 10) / 10, expLost: before - ch.exp, levelDown: lost > 0, newLevel: ch.level, pointsLost };
}

// Забрати вільні очки атрибутів за втрачені рівні: спершу невкладені,
// потім — з найбільших вкладених атрибутів (стартові значення професії не чіпаємо).
// keep — скільки вкладених очок лишити в атрибуті, доки є з чого знімати деінде ({ str: 10 } — умови професії)
function removeLevelPoints(save, n, keep = {}) {
  const ch = save.character;
  let left = n;
  const free = Math.min(ch.freePoints || 0, left);
  ch.freePoints = (ch.freePoints || 0) - free;
  left -= free;
  const firstClass = getClass(ch.classHistory?.[0]?.classId || ch.classId);
  const baseAttrs = firstClass.baseAttrs || {};
  while (left > 0) {
    let best = null, bestSpent = 0;
    for (const k of Object.keys(RPG.ATTRS)) {
      const spent = (ch.attrs[k] || 0) - (baseAttrs[k] || 0) - (keep[k] || 0);
      if (spent > bestSpent) { best = k; bestSpent = spent; }
    }
    if (!best && Object.keys(keep).length) return n - left + removeLevelPoints(save, left);
    if (!best) break;
    ch.attrs[best]--;
    left--;
  }
  return n - left;
}

// Старий штраф (лишився для сумісності): без зниження рівня
function removeExp(save, amount) {
  const ch = save.character;
  const table = getClass(ch.classId).levelTable;
  const floor = Math.min(expForLevel(table, ch.level), ch.exp);
  const before = ch.exp;
  ch.exp = Math.max(floor, ch.exp - Math.floor(amount));
  return Math.max(0, before - ch.exp);
}

// Дані для смужки досвіду
function expProgress(save) {
  const ch = save.character;
  const table = getClass(ch.classId).levelTable;
  if (ch.level >= levelCap(save)) {
    const hold = expHold(save);
    if (hold != null) {     // 50 рівень до обміну знаків: смужка — до 51-го, зупинка за EXP_HOLD до нього
      const start = expForLevel(table, ch.level), next = expForLevel(table, ch.level + 1);
      const current = Math.max(0, ch.exp - start), needed = next - start;
      return { exp: ch.exp, nextLevelAt: next, current, needed, percent: Math.min(100, Math.floor(current / needed * 100)),
               max: true, cap: levelCap(save), hold: { at: hold, reached: ch.exp >= hold } };
    }
    return { exp: ch.exp, nextLevelAt: null, current: 0, needed: 0, percent: 100, max: true, cap: levelCap(save) };
  }
  const start = expForLevel(table, ch.level);
  const next = expForLevel(table, ch.level + 1);
  const current = ch.exp - start;
  const needed = next - start;
  return {
    exp: ch.exp,
    nextLevelAt: next,
    current,
    needed,
    percent: Math.floor((current / needed) * 100),
    max: false
  };
}

// ---------- Загибель героя ----------
// enemyIds — усі вороги, що були в бою (для групи — кілька).
// 1) Штраф досвіду: сума exp усіх ворогів × 10, але не більше 25% смужки рівня;
//    може знизити рівень (див. deathExpPenalty)
// 2) Кожна вдягнена річ — 0,5% шанс зникнути (ліміт залежить від рівня)
// 3) Відродження в Храмі: 10% HP, 0% MP
function applyDeath(save, enemyIds) {
  const ch = save.character;
  const expSum = enemyIds.reduce((sum, id) => sum + (RPG.getEnemy(id)?.exp || 0), 0);
  const penalty = expSum * DEATH_EXP_MULT;
  const limit = maxItemLoss(ch.level);       // ліміт — за рівнем до штрафу
  const exp = deathExpPenalty(save, penalty);
  const expLost = exp.expLost;

  // Перевірка втрати речей — у випадковому порядку слотів
  // Артефакти при загибелі не втрачаються
  const slots = Object.keys(save.equipment).filter(s => !s.startsWith("artifact")).sort(() => Math.random() - 0.5);
  const lostItems = [];
  for (const slot of slots) {
    if (lostItems.length >= limit) break;
    if (Math.random() < ITEM_LOSS_CHANCE) {
      lostItems.push(save.equipment[slot]);   // екземпляр речі (з рідкістю)
      delete save.equipment[slot];
    }
  }

  ch.deaths = (ch.deaths || 0) + 1;
  loseLife(save);                            // смертельний режим: −1 життя

  // Уся група загинула — кожен відроджується в Храмі.
  // (Якщо хтось вижив, полеглі лишаються мертвими — див. markFallen() і pray().)
  ch.dead = false;
  const s = calcStats(save);
  ch.hp = Math.max(1, Math.ceil(s.hp * RESPAWN_HP_PCT));
  ch.mp = Math.floor(s.mp * RESPAWN_MP_PCT);
  ch.regenAt = Date.now();
  placeAtRespawn(save);
  delete save.travel;

  return { penalty, expLost, expPct: exp.pct, levelDown: exp.levelDown, newLevel: exp.newLevel,
           pointsLost: exp.pointsLost, lostItems, itemLossLimit: limit };
}

// Герой упав у бою, але група перемогла: лишається полеглим (0 HP), поки
// живі не помоляться за нього в Храмі. ms — «вигляд» героя (party.js → memberSave)
function markFallen(ms) {
  ms.character.hp = 0;
  ms.character.mp = 0;
  ms.character.dead = true;
  ms.character.deaths = (ms.character.deaths || 0) + 1;
  loseLife(ms);
}

// ---------- Смертельний режим (хардкор, v0.3.29) ----------
// save.hardcore = true — вибирається при створенні гри (pages/new-game.html). У кожного героя HC_LIVES життів
// (character.lives); кожна загибель (applyDeath, markFallen, експедиція) забирає одне.
// Наслідки — party.js → hardcoreResolve: головний герой без життів — кінець гри (save.gameOver),
// напарник — іде з групи назавжди, його речі — в інвентар або в «мішок загиблого» (save.deathBag, 30 хв).
const HC_LIVES = 3;
function livesOf(ms) {
  return ms.hardcore ? Math.max(0, ms.character.lives ?? HC_LIVES) : null;
}
function loseLife(ms) {
  if (!ms.hardcore) return null;
  const ch = ms.character;
  ch.lives = Math.max(0, (ch.lives ?? HC_LIVES) - 1);
  return ch.lives;
}
// ---------- Режими складності (план бойових механік, пункт 8; рішення користувача 2026-12-11) ----------
// save.difficulty — "easy" | "normal" | "tactic" | "custom": вибір у «Новій грі», зміна — будь-коли (сторінка «Персонаж» → setDifficulty).
// Множники діють на всіх ворогів (і босів) у лабіринтах локацій, данжах і експедиціях (battle.js → createBattle opts.difficulty):
//   hp — здоров'я, attack — атака й магія, acc — точність (пункти), count — кількість ворогів у лабіринті локації (maze.js → ENCOUNTER),
//   exp — досвід, loot — шанс кожного предмета здобичі (data/enemies.js → rollLoot chanceMul). Легкий — ще й без люті й реакцій босів.
// Смертельний режим (save.hardcore) — окремо, поєднується з будь-яким. Наявні сейви — «Звичайний» (save.js → migrateSave).
// «Власний» — повзунки DIFF_CUSTOM; досвід ×0,8, якщо хоч один повзунок легший за звичайний; без бонусу здобичі й записів «Тактик».
// save.difficultyMin — найлегший режим за всю гру (ранг: Легкий і Власний 0, Звичайний 1, Тактик 2):
//   позначка «Тактик» у літописі — лише якщо вся гра на «Тактику» (tacticPure).
const DIFFICULTY = {
  easy:   { name: "Легкий", icon: "🌿", rank: 0, hp: 0.75, attack: 0.85, acc: -10, count: 1, exp: 0.8, loot: 1, noBossRage: true,
            hint: "Вороги слабші: здоров'я ×0,75, атака й магія ×0,85, точність −10. Боси без люті й реакцій. Досвід ×0,8." },
  normal: { name: "Звичайний", icon: "⚔", rank: 1, hp: 1, attack: 1, acc: 0, count: 1, exp: 1, loot: 1,
            hint: "Вороги — як задумано балансом гри." },
  tactic: { name: "Тактик", icon: "🛡", rank: 2, hp: 1.3, attack: 1.1, acc: 10, count: 1, exp: 1.25, loot: 1.1,
            hint: "Вороги сильніші: здоров'я ×1,3, атака й магія ×1,1, точність +10. Досвід ×1,25, шанс здобичі ×1,1." },
  custom: { name: "Власний", icon: "⚙", rank: 0,
            hint: "Свої множники ворогів. Досвід ×0,8, якщо хоч щось легше за звичайне; без бонусу здобичі й позначки «Тактик» у літописі." },
};
// Повзунки «Власного»: [мінімум, максимум, крок, звичайне значення]
const DIFF_CUSTOM = { hp: [0.5, 2, 0.05, 1], attack: [0.5, 2, 0.05, 1], acc: [-20, 20, 1, 0], count: [0.5, 1.5, 0.05, 1] };
const DIFF_KEYS = Object.keys(DIFFICULTY);
const difficultyKey = save => (DIFF_KEYS.includes(save?.difficulty) ? save.difficulty : "normal");
function difficultyCustom(src) {
  const out = {};
  for (const [k, [lo, hi, step, def]] of Object.entries(DIFF_CUSTOM)) {
    const v = Number(src?.[k]);
    out[k] = Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v)) / step) * step : def;
    out[k] = Math.round(out[k] * 100) / 100;
  }
  return out;
}
// Режим сейву з усіма числами: { key, name, icon, hint, rank, hp, attack, acc, count, exp, loot, noBossRage? }
function difficultyOf(save) {
  const key = difficultyKey(save);
  if (key !== "custom") return { key, ...DIFFICULTY[key] };
  const c = difficultyCustom(save.difficultyCustom);
  const easier = c.hp < 1 || c.attack < 1 || c.acc < 0 || c.count < 1;
  return { key, ...DIFFICULTY.custom, ...c, exp: easier ? 0.8 : 1, loot: 1 };
}
// Змінити режим (save — справжній сейв, не вигляд героя групи); custom — повзунки «Власного»; fresh — нова гра (відлік difficultyMin з нуля)
function setDifficulty(save, key, custom = null, fresh = false) {
  if (!DIFF_KEYS.includes(key)) return false;
  save.difficulty = key;
  if (key === "custom") save.difficultyCustom = difficultyCustom(custom || save.difficultyCustom);
  const rank = DIFFICULTY[key].rank;
  save.difficultyMin = fresh ? rank : Math.min(save.difficultyMin ?? rank, rank);
  return true;
}
// Уся гра — на «Тактику» (позначка в літописі, data/chronicle.js)
const tacticPure = save => difficultyKey(save) === "tactic" && (save.difficultyMin ?? 1) >= 2;

// ---------- Поведінка героїв у бою (план «Тактика і друга група», етап 1; рішення користувача 2026-12-13) ----------
// Ролі, варіанти й пресети — data/classes.js (TACTIC_ROLES, CLASS_TACTIC, TACTIC, TACTIC_PRESETS); дія в бою — battle.js (TACTIC_AI).
// Поведінка зберігається в героя: character.tactic = { role?, sets: { loc|boss|own: { move, target, press } } }.
// Чого немає (або зіпсоване) — береться пресет ролі. role — лише для змішаних професій (друга роль).
// Сейв групи: save.tacticUse — набір звичайних боїв ("loc" | "own"; бій із босом — завжди "boss");
// save.tacticOk — гравець підтвердив поведінку (у «Тактику» без цього перший бій не починається).
const TACTIC_SET_KEYS = ["loc", "boss", "own"];
function heroTacticRole(ms) {
  const roles = RPG.tacticRoles ? RPG.tacticRoles(ms.character.classId) : ["recruit"];
  const want = ms.character.tactic?.role;
  return roles.includes(want) ? want : roles[0];
}
// Поведінка героя в наборі set: { role, move, target, press, preset } (preset — нічого не змінено проти пресету ролі)
function heroTactic(ms, set = "loc") {
  const role = heroTacticRole(ms);
  const pre = RPG.TACTIC_PRESETS?.[role] || { move: "advance", target: "near", press: "answer" };
  const own = ms.character.tactic?.sets?.[TACTIC_SET_KEYS.includes(set) ? set : "loc"];
  const pick = k => (own && typeof own === "object" && RPG.TACTIC?.[k]?.[own[k]] ? own[k] : pre[k]);
  const out = { role, move: pick("move"), target: pick("target"), press: pick("press") };
  out.preset = out.move === pre.move && out.target === pre.target && out.press === pre.press;
  return out;
}
const tacticObj = ms => {
  const t = ms.character.tactic;
  if (!t || typeof t !== "object" || Array.isArray(t)) ms.character.tactic = {};
  if (!ms.character.tactic.sets || typeof ms.character.tactic.sets !== "object") ms.character.tactic.sets = {};
  return ms.character.tactic;
};
// Змінити рух / першу ціль / натиск героя в наборі set (key — "move" | "target" | "press")
function setHeroTactic(ms, set, key, value) {
  if (!TACTIC_SET_KEYS.includes(set) || !RPG.TACTIC?.[key]?.[value]) return false;
  const t = tacticObj(ms);
  t.sets[set] = { ...heroTactic(ms, set), [key]: value };
  delete t.sets[set].role;
  delete t.sets[set].preset;
  return true;
}
// Друга роль змішаної професії; поведінка героя в усіх наборах — пресет нової ролі
function setHeroRole(ms, role) {
  const roles = RPG.tacticRoles ? RPG.tacticRoles(ms.character.classId) : [];
  if (!roles.includes(role)) return false;
  const t = tacticObj(ms);
  if (role === roles[0]) delete t.role; else t.role = role;
  t.sets = {};
  return true;
}
// Пресети ролі для героя: в одному наборі або (set = null) у всіх
function resetHeroTactic(ms, set = null) {
  const t = tacticObj(ms);
  if (set) delete t.sets[set]; else t.sets = {};
}
// Набір поведінки для бою: із босом — "boss", інакше — обраний гравцем для звичайних боїв
function tacticSetFor(save, boss = false) {
  if (boss) return "boss";
  return rootSave(save)?.tacticUse === "own" ? "own" : "loc";
}
function setTacticUse(save, set) {
  if (set !== "loc" && set !== "own") return false;
  rootSave(save).tacticUse = set;
  return true;
}
// У «Тактику» перший бій — лише після підтвердження поведінки героїв (кнопки «Прийняти пресети» / «До бою!» у «Розстановці»)
const tacticNeedsSetup = save => difficultyKey(rootSave(save)) === "tactic" && !rootSave(save).tacticOk;
function confirmTactic(save, presets = false) {
  const root = rootSave(save);
  if (presets) for (const ms of (RPG.partyMembers ? RPG.partyMembers(root) : [root])) resetHeroTactic(ms);
  root.tacticOk = true;
}

// ---------- Умови черги дій (етап 2 плану «Тактика і друга група»; умови — data/classes.js → QUEUE_WHEN) ----------
// ms.character.queueRules[i] — умова рядка i черги ms.battleQueue: null (Завжди, увімкнено) або { when?, off? }.
// Немає жодної умови — поля немає зовсім (старі сейви такі самі).
function queueRule(ms, i) {
  const r = ms.character?.queueRules?.[i];
  const ok = r && typeof r === "object";
  return { when: ok && r.when !== "always" && RPG.QUEUE_WHEN?.[r.when] ? r.when : "always", on: !(ok && r.off) };
}
function setQueueRule(ms, i, patch = {}) {
  if (!(Number.isInteger(i) && i >= 0 && i < QUEUE_SIZE)) return false;
  const ch = ms.character;
  const next = { ...queueRule(ms, i), ...patch };
  const r = {};
  if (next.when !== "always" && RPG.QUEUE_WHEN?.[next.when]) r.when = next.when;
  if (next.on === false) r.off = true;
  const list = Array.isArray(ch.queueRules) ? ch.queueRules.slice(0, QUEUE_SIZE) : [];
  list[i] = Object.keys(r).length ? r : null;
  for (let k = 0; k < QUEUE_SIZE; k++) list[k] ??= null;
  if (list.some(Boolean)) ch.queueRules = list; else delete ch.queueRules;
  return true;
}
// Черга для бою: circle — дії рядків «Завжди» (по колу, як до етапу 2), rules — рядки з умовою згори вниз.
// Вимкнені рядки — ні там, ні там. Порожнє коло — звичайний удар (battle.js → makeHero)
function queuePlan(ms) {
  const circle = [], rules = [];
  (Array.isArray(ms.battleQueue) ? ms.battleQueue : []).slice(0, QUEUE_SIZE).forEach((a, i) => {
    if (!a || typeof a !== "string") return;
    const r = queueRule(ms, i);
    if (!r.on) return;
    if (r.when === "always") circle.push(a); else rules.push({ action: a, when: r.when, slot: i });
  });
  return { circle, rules };
}
// Умова за роллю для дії черги (кнопка «Умови за роллю»): лікування — «Союзник < 50%»; щит на союзника — теж;
// удар по площі — «Ворогів у досяжності ≥ 3» (ближній — «Під натиском»); ухильність — «Мій HP < 50%»;
// решта (удари, бафи, прокльони, провокація, «Відродження») — «Завжди»
function queueRoleWhen(ms, action) {
  const sk = RPG.SKILLS?.[action];
  if (!sk || sk.kind === "passive") return "always";
  if (sk.kind === "heal") return "ally50";
  if (sk.kind === "attack" && (sk.spread || sk.splash)) return sk.spread === "adjacent" ? "press" : "crowd";
  if (sk.kind === "buff" && sk.area === "guard") return "ally50";
  if (sk.kind === "buff" && !sk.area && !sk.taunt && !sk.blink && sk.effects?.dodge && !sk.effects?.attackPct && !sk.effects?.speedPct) return "me50";
  return "always";
}
// Кнопка «Умови за роллю»: ставить умови діям, що вже в черзі (самих дій не міняє, вимкнені рядки лишає вимкненими).
// Повертає, скільки рядків змінилося
function presetQueueRules(ms) {
  let n = 0;
  (ms.battleQueue || []).slice(0, QUEUE_SIZE).forEach((a, i) => {
    if (!a || typeof a !== "string") return;
    const want = queueRoleWhen(ms, a);
    if (queueRule(ms, i).when !== want) { setQueueRule(ms, i, { when: want }); n++; }
  });
  return n;
}
// Навички, що зникли з черги (нова професія), стають звичайним ударом — і їхні рядки знову «Завжди»
function dropQueueSkills(ms, drop) {
  const q = ms.battleQueue || [];
  q.forEach((a, i) => { if (drop(a)) { q[i] = "attack"; setQueueRule(ms, i, { when: "always" }); } });
}

// ---------- Рахунок гри (для смертельного режиму, v0.3.30) ----------
// Рахунок = n + b + v + c + x + z (hardcoreScore):
//   n — SCORE.heroLevel за кожен рівень головного героя (усі професії разом: heroLevels);
//   b — SCORE.mercLevel за кожен рівень, прокачаний найманим героєм ПІСЛЯ найму (і тими, хто вже поліг);
//   v — SCORE.locRank × місце найскладнішої пройденої локації в спільному списку всіх світів (1 — найлегша);
//   c — за кожного переможеного ворога: його рівень (бос — × SCORE.bossMult);
//   x — пройдений данж: SCORE.dungeon × рівень боса × номер світу; експедиція, що відходила весь час:
//       SCORE.expedition × рівень локації × номер світу;
//   z — спорядження й ремесло: SCORE.itemLevel × рівень кожної вдягненої речі всіх героїв групи
//       + SCORE.craftLevel × (загальна майстерність коваля − 1) + SCORE.craftCat × (рівень кожного виду − 1).
// Лічильники в сейві — save.score: { kills, dungeons, dunPts, exps, expPts } (рахуються в будь-якій грі).
const SCORE = { heroLevel: 100, mercLevel: 50, locRank: 100, bossMult: 5, dungeon: 20, expedition: 10, itemLevel: 5, craftLevel: 100, craftCat: 50 };
const REGION_WORLD = { start: 1, city: 1, dark: 2, alf: 3, van: 4, svartgard: 5, svart: 5, jot: 6, musp: 7, asg: 8, nifl: 9 };
function worldOfLoc(locId) {
  const r = RPG.LOCATIONS?.[locId]?.region || "start";
  return RPG.worldOfRegion?.(r) || REGION_WORLD[r] || 1;
}
// Рівень локації — найвищий рівень її ворогів
function locLevel(locId) {
  return Math.max(0, ...(RPG.LOCATIONS?.[locId]?.enemies || []).map(id => RPG.getEnemy(id)?.level || 0));
}
// Місце рівня серед усіх локацій з ворогами (1 — найлегша); рівні однакові — одне місце
function locRankOf(level) {
  if (!level) return 0;
  const levels = [...new Set(Object.keys(RPG.LOCATIONS || {}).map(locLevel).filter(Boolean))].sort((a, b) => a - b);
  return levels.filter(l => l <= level).length || 1;
}
// Усі рівні героя: попередні професії + поточна (після зміни професії рівень починається з 1)
function heroLevels(ch) {
  const hist = ch.classHistory || [];
  return hist.reduce((n, h) => n + (h.level || 1), 0) + (ch.level || 1) - hist.length;
}
function scoreState(save) {
  save.score ??= { kills: 0, dungeons: 0, dunPts: 0, exps: 0, expPts: 0 };
  return save.score;
}
// Переможені вороги: загальний лічильник групи (кожен ворог — один раз) і очки за рівні
function noteKills(save, enemyIds) {
  save.totalKills = (save.totalKills || 0) + enemyIds.length;
  const sc = scoreState(save);
  for (const id of enemyIds) { const e = RPG.getEnemy(id); sc.kills += (e?.level || 1) * (e?.boss ? SCORE.bossMult : 1); }
}
// Перемога в бою: вороги + найскладніша пройдена локація (за найвищим рівнем переможених ворогів;
// для данжу — лише коли його пройдено до кінця: dungeonName — тоді ще й очки за данж). save — спільний сейв.
function noteVictory(save, locId, enemyIds, dungeonName = null) {
  noteKills(save, enemyIds);
  const level = Math.max(0, ...enemyIds.map(id => RPG.getEnemy(id)?.level || 0));
  if (level > (save.bestLoc?.level || 0)) save.bestLoc = { loc: locId, level, dungeon: dungeonName || null, at: Date.now() };
  if (dungeonName) {
    const sc = scoreState(save);
    sc.dungeons++;
    sc.dunPts += SCORE.dungeon * level * worldOfLoc(locId);
  }
}
// Експедиція відходила весь свій час (expedition.js → finishExpedition, причина "time")
function noteExpedition(save, locId) {
  const sc = scoreState(save);
  sc.exps++;
  sc.expPts += SCORE.expedition * locLevel(locId) * worldOfLoc(locId);
}
function itemLevelOf(ref) {
  const it = ITEMS[RPG.refId(ref)];
  return it ? (it.levelReq || it.gsLevel || 1) : 0;
}
function hardcoreScore(save) {
  // Дві групи (groups.js): головний герой — завжди групи 1; лідер і напарники групи 2 — як найняті
  const g1 = RPG.groupView?.(save, 1) || save, g2 = RPG.groupView?.(save, 2) || null;
  const own = s => (RPG.partyMembers ? RPG.partyMembers(s) : [s]);
  const members = [...own(g1), ...(g2 && g2 !== g1 ? own(g2) : [])];
  const sc = scoreState(save);
  const mercGain = members.slice(1).reduce((n, ms) => n + Math.max(0, heroLevels(ms.character) - (ms.character.hireLevels ?? heroLevels(ms.character))), 0)
    + (save.hcFallen || []).reduce((n, f) => n + (f.gained || 0), 0);
  const items = members.reduce((n, ms) => n + Object.values(ms.equipment || {}).reduce((k, ref) => k + itemLevelOf(ref), 0), 0);
  const craft = save.character.craft;
  const craftPts = craft ? SCORE.craftLevel * Math.max(0, (craft.level || 1) - 1)
    + Object.values(craft.cats || {}).reduce((k, c) => k + SCORE.craftCat * Math.max(0, (c.level || 1) - 1), 0) : 0;
  const rank = locRankOf(save.bestLoc?.level || 0);
  const parts = {
    n: SCORE.heroLevel * heroLevels(g1.character),
    b: SCORE.mercLevel * mercGain,
    v: SCORE.locRank * rank,
    c: sc.kills,
    x: sc.dunPts + sc.expPts,
    z: SCORE.itemLevel * items + craftPts
  };
  return { ...parts, total: Object.values(parts).reduce((a, b) => a + b, 0),
           info: { heroLevels: heroLevels(g1.character), mercGain, rank, dungeons: sc.dungeons, exps: sc.exps, items, craftPts } };
}

// ---------- Храм: молитва за полеглих ----------
// Полеглі герої групи відроджуються з 10% HP і 0% MP.
function pray(save) {
  if (RPG.getLocation(save.location.map).type !== "temple") {
    return { ok: false, reason: "Помолитися можна лише в Храмі." };
  }
  const members = RPG.partyMembers ? RPG.partyMembers(save) : [save];
  const fallen = members.filter(ms => ms.character.dead || ms.character.hp <= 0);
  for (const ms of fallen) {
    const s = calcStats(ms);
    ms.character.dead = false;
    ms.character.hp = Math.max(1, Math.ceil(s.hp * RESPAWN_HP_PCT));
    ms.character.mp = Math.floor(s.mp * RESPAWN_MP_PCT);
    ms.character.regenAt = Date.now();
  }
  return { ok: true, revived: fallen.map(ms => ms.character.name) };
}

// ---------- Зміна професії ----------

function getClassChanges(save) {
  return availableClassChanges(save.character.classId, save.character.level);
}

// opts.force — без перевірки умов (професію видає квест «Шлях професії», quests.js)
function changeClass(save, newClassId, opts = {}) {
  const ch = save.character;
  if (!CLASSES[newClassId]) return { ok: false, reason: "Такої професії немає." };
  if (!opts.force && !getClassChanges(save).includes(newClassId)) {
    return { ok: false, reason: "Умови для цієї професії не виконані." };
  }

  // Перша професія (з Селянина): вивчені навички Селянина скидаються — їх треба вчити знову (володіння зброєю лишається)
  const skillsReset = getClass(ch.classId).tier === 1
    ? Object.entries(ch.skills || {}).filter(([, l]) => l > 0).map(([id]) => id) : [];
  if (skillsReset.length) {
    ch.skills = {};
    ch.forks = {}; ch.skillExp = {};               // розвилки й досвід навичок — разом із навичками (data/skills.js, пункти 15–16)
    dropQueueSkills(save, a => !!RPG.SKILLS?.[a]);   // у тому ж масиві (у напарника — його черга); їхні умови — «Завжди»
  }

  // У професію переходить лише здобуте до carryLevel (Селянин — 15 рівень): вільні очки за вищі рівні знімаються —
  // спершу невкладені, далі вкладені, але не нижче умов нової професії (сталі атрибути за ці рівні — stats.js → levelAttrs)
  const carry = getClass(ch.classId).carryLevel;
  const extra = carry ? Math.max(0, ch.level - carry) : 0;
  const pointsLost = extra ? removeLevelPoints(save, extra * RPG.POINTS_PER_LEVEL, CLASSES[newClassId].requires?.attrs || {}) : 0;

  ch.classHistory.push({ classId: ch.classId, level: ch.level, exp: ch.exp });

  ch.classId = newClassId;
  ch.level = 1;
  ch.exp = 0;

  const removed = [];
  for (const slot in save.equipment) {
    const ref = save.equipment[slot];
    const id = RPG.refId(ref);
    const bad = !canEquip(save, id).ok || (slot === "offHand" && ITEMS[id]?.weaponType && offHandProblem(save, "axe"));
    if (bad) {
      delete save.equipment[slot];
      addRefToList(save.inventory, ref);
      removed.push(ref);
    }
  }
  const off = fixHands(save);
  if (off) removed.push(off);

  fullHeal(save);
  return { ok: true, removed, skillsReset, levelsLost: extra, pointsLost };
}

// Старі сейви (до v0.9.44): герой, що взяв професію після carryLevel попередньої (Селянин — після 15 рівня), отримав
// вільні очки й за вищі рівні. Тепер вони не переходять — зняти так само, як у changeClass (save.js → migrateSave, один раз).
// Повертає, скільки очок знято.
function trimCarryPoints(save) {
  const ch = save.character;
  const prev = (ch.classHistory || [])[0];
  if (!prev) return 0;
  const carry = getClass(prev.classId).carryLevel;
  const extra = carry ? Math.max(0, (prev.level || 1) - carry) : 0;
  if (!extra) return 0;
  const lost = removeLevelPoints(save, extra * RPG.POINTS_PER_LEVEL, CLASSES[ch.classId]?.requires?.attrs || {});
  if (lost) clampHpMp(save);
  return lost;
}

// ---------- Списки предметів (інвентар, скриня) ----------
// Обидва — масиви [{ id, qty }]

function countInList(list, id) {
  return list.filter(e => e.id === id).reduce((sum, e) => sum + e.qty, 0);
}

// Зброя/броня з рідкістю — окремі екземпляри. Без вказаної рідкості
// додається звичайна (біла) річ без випадкових бонусів, як із магазину.
// maxOf(id) — ліміт стопки для цього списку (за замовчуванням item.maxStack; для скрині — chestStackMax).
function addToList(list, id, qty = 1, maxOf = null) {
  const item = ITEMS[id];
  if (!item || qty <= 0) return false;

  if (RPG.hasRarity(id)) {
    for (let i = 0; i < qty; i++) list.push(RPG.makeItem(id, "common", { fromShop: true }));
    return true;
  }

  if (item.stackable) {
    const max = maxOf ? maxOf(id) : (item.maxStack || 99);
    for (const entry of list) {
      if (entry.id === id && entry.qty < max) {
        const add = Math.min(max - entry.qty, qty);
        entry.qty += add;
        qty -= add;
        if (qty === 0) return true;
      }
    }
    while (qty > 0) {
      const add = Math.min(max, qty);
      list.push({ id, qty: add });
      qty -= add;
    }
  } else {
    for (let i = 0; i < qty; i++) list.push({ id, qty: 1 });
  }
  return true;
}

function removeFromList(list, id, qty = 1) {
  if (countInList(list, id) < qty) return false;
  for (let i = list.length - 1; i >= 0 && qty > 0; i--) {
    const entry = list[i];
    if (entry.id !== id) continue;
    const take = Math.min(entry.qty, qty);
    entry.qty -= take;
    qty -= take;
    if (entry.qty === 0) list.splice(i, 1);
  }
  return true;
}

// Покласти вже готовий запис (річ з рідкістю — як є, стопку — докупи)
function addRefToList(list, ref, maxOf = null) {
  ref = RPG.normalizeRef(ref);
  if (!ref || !ITEMS[ref.id]) return false;
  if (ITEMS[ref.id].stackable) return addToList(list, ref.id, ref.qty || 1, maxOf);
  list.push(ref);
  return true;
}

// ---------- Мішечок для рун (рішення користувача 2026-11-16) ----------
// Видає Артеміда (Гільдія авантюристів, Дубова Застава), коли герой говорить із нею й має руну в інвентарі.
// Після цього ВСІ руни (будь-якої рідкості) лежать не в інвентарі, а в мішечку: save.runePouch = true, save.runes = { id: к-сть }.
// Мішечок спільний для групи (як кишеня для ключів) і не займає клітинок; на кожну нову руну — нова клітинка (росте сам).
// У клітинці — до RUNE_POUCH.max однієї руни й рідкості, зламаних — до maxBroken; що понад це — пропадає при отриманні.
// countItem / addItem / removeItem / fitQty самі ведуть руни в мішечок — тож здобич, скрині, експедиції, Рунне горно,
// гнізда й розбір працюють без змін.
const RUNE_POUCH = { max: 300, maxBroken: 600 };
// Справжній спільний сейв (а не «вигляд» героя групи — party.js → memberSave)
function rootSave(save) {
  while (save && save.memberIndex && Object.getPrototypeOf(save) !== Object.prototype) save = Object.getPrototypeOf(save);
  return save;
}
function inRunePouch(save, id) { return !!(save?.runePouch && ITEMS[id]?.type === "rune"); }
function runeCap(id) { return ITEMS[id]?.grade === "broken" ? RUNE_POUCH.maxBroken : RUNE_POUCH.max; }
function runeAmount(save, id) { return Math.max(0, Math.floor(save?.runes?.[id] || 0)); }
// Покласти руни в мішечок; повертає, скільки влізло (решта пропадає)
function addToRunePouch(save, id, qty) {
  const root = rootSave(save);
  if (!root.runes || typeof root.runes !== "object") root.runes = {};
  const add = Math.max(0, Math.min(Math.floor(qty), runeCap(id) - runeAmount(root, id)));
  if (add) root.runes[id] = runeAmount(root, id) + add;
  return add;
}
// Чи дасть Артеміда мішечок: ще немає, а руна в інвентарі є
function canGetRunePouch(save) {
  const root = rootSave(save);
  return !root.runePouch && (root.inventory || []).some(e => ITEMS[e?.id]?.type === "rune");
}
// Отримати мішечок: усі руни з інвентаря переїжджають у нього. { ok, moved, lost } або { ok: false, reason }
function grantRunePouch(save) {
  const root = rootSave(save);
  if (root.runePouch) return { ok: false, reason: "Мішечок для рун уже є." };
  if (!canGetRunePouch(root)) return { ok: false, reason: "В інвентарі немає жодної руни." };
  root.runePouch = true;
  root.runes = {};
  const r = moveRunesToPouch(root);
  return { ok: true, ...r };
}
// Руни з інвентаря — у мішечок (отримання мішечка, старі й імпортовані сейви). { moved, lost }
function moveRunesToPouch(save) {
  let moved = 0, lost = 0;
  const keep = [];
  for (const e of save.inventory || []) {
    if (ITEMS[e?.id]?.type !== "rune") { keep.push(e); continue; }
    const q = e.qty || 1, add = addToRunePouch(save, e.id, q);
    moved += add; lost += q - add;
  }
  save.inventory = keep;
  return { moved, lost };
}
function migrateRunePouch(save) {
  if (!save.runePouch) return;
  if (!save.runes || typeof save.runes !== "object") save.runes = {};
  for (const [id, n] of Object.entries(save.runes)) {
    if (ITEMS[id]?.type !== "rune" || !(n > 0)) delete save.runes[id];
    else save.runes[id] = Math.min(Math.floor(n), runeCap(id));
  }
  moveRunesToPouch(save);
}
// Вміст мішечка для вікна: [{ id, qty, cap }] — руна за руною (порядок книги рун), у межах руни — від зламаної до легендарної
function runePouchList(save) {
  const keys = Object.keys(RPG.RUNES || {}), grades = RPG.RUNE_GRADE_ORDER || [];
  return Object.entries(rootSave(save)?.runes || {}).filter(([id, n]) => n > 0 && ITEMS[id])
    .map(([id, n]) => ({ id, qty: n, cap: runeCap(id) }))
    .sort((a, b) => keys.indexOf(ITEMS[a.id].rune) - keys.indexOf(ITEMS[b.id].rune) ||
      grades.indexOf(ITEMS[a.id].grade) - grades.indexOf(ITEMS[b.id].grade));
}

// ---------- Жарина Небесного горна (рішення користувача 2026-11-14 / 2026-11-16) ----------
// В інвентарі — одна стопка heavenly_ember; save.embers = [мітка часу, коли згасне, …] — по одній на жарину, за зростанням
// (першою гасне найстарша). Жарина живе EMBER.lifeMs; гасне й зникає безслідно (tickEmbers).
// Вівтар Храму Перуна (Гардарика): save.altar = { slots, embers: [скільки мс лишалось, …] } — там відлік стоїть.
// Місць спершу altarSlots, далі — пожертва Храму altarPrices[i] за кожне наступне, до altarMax.
const EMBER = { id: "heavenly_ember", lifeMs: 7 * 24 * 3600 * 1000, altarSlots: 3, altarMax: 9,
  altarPrices: [5000, 10000, 20000, 40000, 80000, 160000] };
function emberClock(save) {
  const root = rootSave(save);
  if (!Array.isArray(root.embers)) root.embers = [];
  return root.embers;
}
// Таймери збігаються з кількістю в стопці (нові — повний строк, зайві — найстаріші геть)
function syncEmbers(save) {
  const root = rootSave(save), t = emberClock(root), n = countInList(root.inventory || [], EMBER.id);
  t.sort((a, b) => a - b);
  while (t.length > n) t.shift();
  while (t.length < n) t.push(Date.now() + EMBER.lifeMs);
  return t;
}
// Погасити прострочені жарини. Повертає, скільки згасло (і додає до save.emberGone — показати гравцеві)
function tickEmbers(save, now = Date.now()) {
  const root = rootSave(save);
  if (!root || !Array.isArray(root.inventory)) return 0;
  const t = syncEmbers(root);
  let gone = 0;
  while (t.length && t[0] <= now) { t.shift(); gone++; }
  if (gone) {
    removeFromList(root.inventory, EMBER.id, gone);
    root.emberGone = (root.emberGone || 0) + gone;
  }
  return gone;
}
// Мс до згасання найстаршої жарини в інвентарі (або null)
function emberNextOut(save, now = Date.now()) {
  const t = syncEmbers(save);
  return t.length ? Math.max(0, t[0] - now) : null;
}
function altarOf(save) {
  const root = rootSave(save);
  if (!root.altar || typeof root.altar !== "object") root.altar = { slots: EMBER.altarSlots, embers: [] };
  if (!(root.altar.slots >= EMBER.altarSlots)) root.altar.slots = EMBER.altarSlots;
  if (!Array.isArray(root.altar.embers)) root.altar.embers = [];
  return root.altar;
}
const atTemple = save => save.location?.map === "temple";
// Покласти n жарин на вівтар (найстаріші з інвентаря). { ok, n } або { ok: false, reason }
function altarPut(save, n = 1) {
  if (!atTemple(save)) return { ok: false, reason: "Вівтар Перуна — у Храмі." };
  const root = rootSave(save), a = altarOf(root), t = syncEmbers(root);
  const free = a.slots - a.embers.length;
  if (!t.length) return { ok: false, reason: "В інвентарі немає жарин." };
  if (free < 1) return { ok: false, reason: `На вівтарі немає вільного місця (${a.embers.length}/${a.slots}).` };
  const k = Math.min(n, free, t.length), now = Date.now();
  for (let i = 0; i < k; i++) a.embers.push(Math.max(0, t.shift() - now));
  removeFromList(root.inventory, EMBER.id, k);
  return { ok: true, n: k };
}
// Забрати n жарин з вівтаря (спершу ті, яким лишилось найбільше): відлік іде далі з того, що лишалось
function altarTake(save, n = 1) {
  if (!atTemple(save)) return { ok: false, reason: "Вівтар Перуна — у Храмі." };
  const root = rootSave(save), a = altarOf(root);
  if (!a.embers.length) return { ok: false, reason: "На вівтарі немає жарин." };
  const k = Math.min(n, a.embers.length, fitQty(root, EMBER.id, n));
  if (k < 1) return { ok: false, reason: fullText(root, EMBER.id, 1) };
  a.embers.sort((x, y) => y - x);
  const now = Date.now(), t = syncEmbers(root);
  for (const left of a.embers.splice(0, k)) t.push(now + left);
  t.sort((x, y) => x - y);
  addToList(root.inventory, EMBER.id, k);
  return { ok: true, n: k };
}
// Ціна наступного місця на вівтарі (або null — більше не можна)
function altarSlotPrice(save) {
  const a = altarOf(save);
  return a.slots >= EMBER.altarMax ? null : EMBER.altarPrices[a.slots - EMBER.altarSlots] ?? null;
}
function altarBuySlot(save) {
  if (!atTemple(save)) return { ok: false, reason: "Пожертву приймають у Храмі." };
  const root = rootSave(save), price = altarSlotPrice(root);
  if (price == null) return { ok: false, reason: `Більше ${EMBER.altarMax} місць на вівтарі не буває.` };
  if (root.character.gold < price) return { ok: false, reason: `Пожертва — ${price} золота, а у вас менше.` };
  root.character.gold -= price;
  altarOf(root).slots++;
  return { ok: true, price, slots: altarOf(root).slots };
}

// ID усіх рун, що є в героя (з мішечка або, поки мішечка немає, з інвентаря) — для Рунного горна й гнізд
function runeIds(save) {
  if (save?.runePouch) return runePouchList(save).map(e => e.id);
  return [...new Set((save?.inventory || []).filter(e => ITEMS[e?.id]?.type === "rune").map(e => e.id))];
}

function countItem(save, id) {
  if (inRunePouch(save, id)) return runeAmount(save, id);
  return countInList(save.inventory, id);
}
function addItem(save, id, qty = 1) {
  if (inRunePouch(save, id)) { addToRunePouch(save, id, qty); return true; }
  if (id === EMBER.id) {                          // нові жарини — повний строк життя
    const t = syncEmbers(save), ok = addToList(save.inventory, id, qty);
    for (let i = 0; i < qty; i++) t.push(Date.now() + EMBER.lifeMs);
    t.sort((a, b) => a - b);
    return ok;
  }
  return addToList(save.inventory, id, qty);
}

// ---------- Місткість інвентаря ----------
// 36 клітинок. Коли вільних немає — трофеї, яким нема місця, пропадають (стопки ще доповнюються),
// а купити чи взяти зі скрині не вийде. Старі сейви з понад 36 речами нічого не втрачають.
const INV_SIZE = 36;
// ---------- Пояс: 5 слотів для мішечків (type: "pouch") ----------
// save.belt = [id | null, ...] — спільний для групи, як і інвентар. Кожен мішечок додає ITEMS[id].bag комірок.
const BELT_SLOTS = 5;
const POUCH_DROP = { chance: 0.01, weights: { pouch_small: 60, pouch_medium: 30, pouch_large: 10 } };
function beltOf(save) {
  if (!Array.isArray(save.belt)) save.belt = [];
  while (save.belt.length < BELT_SLOTS) save.belt.push(null);
  return save.belt;
}
function beltBonus(save) {
  return (Array.isArray(save.belt) ? save.belt : []).reduce((n, id) => n + (ITEMS[id]?.bag || 0), 0);
}
// Місткість інвентаря: 36 + мішечки на поясі
function invSize(save) { return INV_SIZE + beltBonus(save); }
function invFree(save) {
  return Math.max(0, invSize(save) - save.inventory.length);
}
// Повісити мішечок з інвентаря на пояс (у слот slot; зайнятий — мішечки міняються місцями)
function putOnBelt(save, invIndex, slot) {
  const belt = beltOf(save);
  const entry = save.inventory[invIndex];
  if (!entry || ITEMS[entry.id]?.type !== "pouch") return { ok: false, reason: "Це не мішечок на пояс." };
  if (!(slot >= 0 && slot < BELT_SLOTS)) return { ok: false, reason: "Немає такого слота." };
  const old = belt[slot];
  if (old && save.inventory.length > INV_SIZE + beltBonus(save) - (ITEMS[old].bag || 0) + (ITEMS[entry.id].bag || 0))
    return { ok: false, reason: "Після заміни речі не вмістяться в інвентар — спершу звільніть місце." };
  save.inventory.splice(invIndex, 1);
  belt[slot] = entry.id;
  if (old) save.inventory.push({ id: old, qty: 1 });
  return { ok: true, id: entry.id, old };
}
// Зняти мішечок з пояса в інвентар (якщо після цього все вміститься)
function takeFromBelt(save, slot) {
  const belt = beltOf(save);
  const id = belt[slot];
  if (!id) return { ok: false, reason: "Слот порожній." };
  if (save.inventory.length + 1 > invSize(save) - (ITEMS[id].bag || 0))
    return { ok: false, reason: "Без цього мішечка речі не вмістяться в інвентар — спершу звільніть місце." };
  belt[slot] = null;
  save.inventory.push({ id, qty: 1 });
  return { ok: true, id };
}
// Трофей з боса: 1% на мішечок (окремо від звичайної здобичі). Повертає id або null
function rollPouchDrop(enemyId) {
  if (!RPG.ENEMIES?.[enemyId]?.boss || Math.random() >= POUCH_DROP.chance) return null;
  const w = Object.entries(POUCH_DROP.weights);
  let x = Math.random() * w.reduce((n, [, v]) => n + v, 0);
  for (const [id, v] of w) { if (x < v) return id; x -= v; }
  return w[0][0];
}
// Скільки штук id ще влізе в інвентар
function fitQty(save, id, qty) {
  const item = ITEMS[id];
  if (!item || qty <= 0) return 0;
  if (inRunePouch(save, id)) return Math.max(0, Math.min(qty, runeCap(id) - runeAmount(save, id)));
  const free = invFree(save);
  if (RPG.hasRarity(id) || !item.stackable) return Math.min(qty, free);
  const max = item.maxStack || 99;
  let room = free * max;
  for (const e of save.inventory) if (e.id === id && !e.r && e.qty < max) room += max - e.qty;
  return Math.min(qty, room);
}
function fullText(save, id, qty) {
  if (inRunePouch(save, id)) return `Мішечок для рун: «${ITEMS[id].name}» уже ${runeAmount(save, id)}/${runeCap(id)} — більше не вміщується.`;
  const n = fitQty(save, id, qty);
  return n ? `Інвентар майже повний: влізе лише ${n} шт.` : "Інвентар повний — звільніть місце (продайте речі або покладіть у скриню вдома).";
}
function removeItem(save, id, qty = 1) {
  if (inRunePouch(save, id)) {
    const root = rootSave(save), have = runeAmount(root, id);
    if (have < qty) return false;
    if (have === qty) delete root.runes[id]; else root.runes[id] = have - qty;
    return true;
  }
  if (id === EMBER.id) {                          // забрали жарини — першими йдуть найстаріші
    const t = syncEmbers(save);
    if (!removeFromList(save.inventory, id, qty)) return false;
    t.splice(0, qty);
    return true;
  }
  return removeFromList(save.inventory, id, qty);
}

// ---------- Скрині ----------
// Скриня стоїть у локації, якщо в LOCATIONS (data/enemies.js) у неї є поле chest: "<id сховища>".
// Скрині з однаковим id сховища ПОВ'ЯЗАНІ: це одне спільне сховище, тож покладене
// в одній скрині можна забрати з будь-якої іншої (не треба вертатись на початок).
// Окрема (непов'язана) скриня — просто свій унікальний id сховища.
// Нове сховище додається в CHEST_STORAGES; місткість і ліміти стопок беруться з CHEST_DEFAULTS,
// якщо для сховища не задано своїх.
const CHEST_DEFAULTS = {
  size: 50,                                      // клітинок у скрині
  stack: { material: RPG.MATERIAL_STACK, consumable: RPG.POTION_STACK }   // штук в одній клітинці: матеріали / зілля (як в інвентарі)
};
const CHEST_STORAGES = {
  main: { name: "Скриня" }                       // Домівка (і майбутні пов'язані скрині)
};
const DEFAULT_CHEST = "main";

// ---------- Сфера Богів (предмет адміністратора, data/items.js → orb_gods) ----------
// Бонуси діють на всю групу, поки сфера в інвентарі (у скрині — ні). null — сфери в інвентарі немає.
const GODS_ORB = "orb_gods";
function godsOrb(save) {
  return countItem(save, GODS_ORB) > 0 ? ITEMS[GODS_ORB].gods : null;
}
// Чи є сфера де-небудь у збереженні (інвентар або будь-яка скриня)
function hasGodsOrb(save) {
  if (countItem(save, GODS_ORB) > 0) return true;
  return Object.values(save.chests || {}).some(list => (list || []).some(e => e?.id === GODS_ORB));
}
// Видати сферу (сторінка «Налаштування»): одна на збереження
function grantGodsOrb(save) {
  if (hasGodsOrb(save)) return { ok: false, reason: "Сфера Богів уже є в цьому збереженні (в інвентарі чи в скрині Домівки)." };
  if (!invFree(save)) return { ok: false, reason: "Інвентар повний — звільніть клітинку." };
  addItem(save, GODS_ORB, 1);
  return { ok: true };
}
// Прибрати сферу зі збереження (код god.mod.off): з інвентаря й з усіх скринь. Повертає { ok, removed }
function removeGodsOrb(save) {
  let removed = 0;
  const strip = list => {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i]?.id === GODS_ORB) { removed += list[i].qty || 1; list.splice(i, 1); }
    }
  };
  strip(save.inventory || []);
  for (const list of Object.values(save.chests || {})) if (Array.isArray(list)) strip(list);
  return removed ? { ok: true, removed } : { ok: false, reason: "Сфери Богів у цьому збереженні немає." };
}

// ---------- Замок на речах (v0.3.24) ----------
// entry.lock: true — замок закрито, false — відкрито; поля немає — за замовчуванням:
// легендарні речі, зілля (type "consumable") і матеріали (type "material": трофеї, руда, деревина…) — закриті,
// решта (звичайна зброя й броня будь-якої іншої рідкості, комплекти, руни, креслення…) — відкриті (v0.3.26).
// Закритий замок не дає продати, розібрати чи викинути річ; вдягнути й покласти в скриню — можна.
// Замок перемикається кнопкою в описі речі (game-common.js → itemInfo, опція onLock).
function lockedByDefault(entry) {
  const item = ITEMS[entry?.id];
  if (!item) return false;
  if (item.type === "consumable" || item.type === "material") return true;
  return !!(RPG.hasRarity?.(entry.id) && RPG.rarityOf?.(entry) === "legendary");
}
function isItemLocked(entry) {
  if (!entry || typeof entry !== "object") return false;
  return typeof entry.lock === "boolean" ? entry.lock : lockedByDefault(entry);
}
function toggleItemLock(entry) {
  if (!entry || typeof entry !== "object") return false;
  entry.lock = !isItemLocked(entry);
  return entry.lock;
}
const LOCKED_REASON = "Річ під замком — відкрийте замок в описі речі.";

// ---------- Печатка Адміністратора (data/items.js → admin_seal, код open.admin) ----------
// Лише в інвентарі (не в скрині), одна на збереження. Функції нижче працюють, лише поки печатка в інвентарі.
const ADMIN_SEAL = "admin_seal";
function hasAdminSeal(save) { return countItem(save, ADMIN_SEAL) > 0; }
function grantAdminSeal(save) {
  if (hasAdminSeal(save)) return { ok: false, reason: "Печатка Адміністратора вже є в інвентарі." };
  if (!invFree(save)) return { ok: false, reason: "Інвентар повний — звільніть клітинку." };
  addItem(save, ADMIN_SEAL, 1);
  return { ok: true };
}
// Прибрати печатку (код open.admin.off; також — з будь-якої скрині, якщо туди потрапила)
function removeAdminSeal(save) {
  let removed = 0;
  const strip = list => {
    for (let i = list.length - 1; i >= 0; i--) if (list[i]?.id === ADMIN_SEAL) { removed += list[i].qty || 1; list.splice(i, 1); }
  };
  strip(save.inventory || []);
  for (const list of Object.values(save.chests || {})) if (Array.isArray(list)) strip(list);
  return removed ? { ok: true, removed } : { ok: false, reason: "Печатки Адміністратора в цьому збереженні немає." };
}
const NO_SEAL = { ok: false, reason: "Потрібна Печатка Адміністратора в інвентарі." };

// Рівень героя групи (ms — його «вигляд» сейву) у межах 1…межа рівня. Вище — додаються очки атрибутів, як за звичайні рівні;
// нижче — очки знімаються (спершу невкладені), як при втраті рівня після загибелі.
function adminSetLevel(ms, level) {
  if (!hasAdminSeal(ms)) return NO_SEAL;
  const ch = ms.character;
  const table = getClass(ch.classId).levelTable;
  const cap = levelCap(ms);
  const L = Math.floor(Number(level));
  if (!(L >= 1 && L <= cap)) return { ok: false, reason: `Рівень — від 1 до ${cap}.` };
  const old = ch.level;
  if (L === old) return { ok: false, reason: `${ch.name} вже на ${L} рівні.` };
  const exp = expForLevel(table, L);
  if (L > old) {
    ch.totalExp = (ch.totalExp || 0) + Math.max(0, exp - ch.exp);
    ch.freePoints = (ch.freePoints || 0) + (L - old) * RPG.POINTS_PER_LEVEL;
    ch.exp = exp;
    ch.level = L;
    fullHeal(ms);
  } else {
    ch.exp = exp;
    ch.level = L;
    removeLevelPoints(ms, (old - L) * RPG.POINTS_PER_LEVEL);
    clampHpMp(ms);
  }
  return { ok: true, old, level: L };
}

// ---------- Друга професія (tier 3, data/classes.js → second) ----------
// Гілка нинішньої професії. Рівень і досвід лишаються (герой іде далі з 50 рівня), характеристики й речі — ті самі.
// Навички професій (cls) скидаються: навички першої професії лишаються доступними, але їх треба вчити заново
// (рішення 2026-12-07); у черзі бою вони стають звичайним ударом. Загальні навички зброї лишаються.
// В історію професій (classHistory) не пишеться: рівні йдуть далі, а батьківську професію древо бачить за лінією (classLine).
// opts.force — без перевірки рівня (адмінка). Звичайний шлях — обмін знаків в Ульфа (prof2.js → p2Exchange).
function promoteClass(save, classId, opts = {}) {
  const ch = save.character;
  const next = CLASSES[classId];
  if (!next?.parent) return { ok: false, reason: "Такої професії немає." };
  if (next.parent !== ch.classId) return { ok: false, reason: `Цю професію обирає лише ${getClass(next.parent).name.toLowerCase()}.` };
  const need = next.requires?.level || 0;
  if (!opts.force && ch.level < need) return { ok: false, reason: `Потрібен ${need} рівень.` };
  const oldId = ch.classId;
  const dropped = Object.keys(ch.skills || {}).filter(id => RPG.SKILLS?.[id]?.cls);
  for (const id of dropped) delete ch.skills[id];
  RPG.dropSkillProgress?.(ch, dropped);           // розвилки й досвід цих навичок (пункти 15–16)
  dropQueueSkills(save, a => dropped.includes(a));
  ch.classId = classId;
  if (next.levelTable !== getClass(oldId).levelTable) ch.exp = expForLevel(next.levelTable, ch.level);
  clampHpMp(save);
  return { ok: true, old: oldId, dropped };
}

// Інша професія того ж рангу для героя, що вже має професію. Рівень і досвід лишаються;
// навички старої професії зникають (у черзі бою — звичайний удар), речі, які нова професія не носить, — в інвентар.
// Друга професія нинішньої (next.parent === classId) — підвищення (promoteClass) без перевірки рівня.
function adminSetClass(ms, classId) {
  if (!hasAdminSeal(ms)) return NO_SEAL;
  const ch = ms.character;
  const cur = getClass(ch.classId);
  if ((cur.tier || 1) < 2) return { ok: false, reason: `${ch.name} ще без професії — змінити можна лише вже обрану професію.` };
  const next = CLASSES[classId];
  if (next?.parent && next.parent === ch.classId) {
    const r = promoteClass(ms, classId, { force: true });
    return r.ok ? Object.assign(r, { removed: [], mastery: null, promoted: true }) : r;
  }
  if (!next || next.tier !== cur.tier) return { ok: false, reason: "Такої професії немає." };
  if (classId === ch.classId) return { ok: false, reason: `${ch.name} вже ${next.name}.` };
  const oldId = ch.classId;
  const dropped = Object.keys(ch.skills || {}).filter(id => RPG.SKILLS?.[id]?.cls && !RPG.classIs(classId, RPG.SKILLS[id].cls));
  for (const id of dropped) delete ch.skills[id];
  RPG.dropSkillProgress?.(ch, dropped);
  dropQueueSkills(ms, a => dropped.includes(a));
  // Володіння основною зброєю: якщо основна зброя нової професії ще не прокачана (0) — рівень і досвід рівня
  // переносяться на неї, а в старої зброї обнуляються; якщо вже прокачана — обидва значення лишаються як були. Основна зброя старої — та, що в руці (якщо її професія носить), або перша з її списку.
  let mastery = null;
  const inHand = ITEMS[RPG.refId(ms.equipment.mainHand)]?.weaponType;
  const oldMain = (cur.weapons || []).includes(inHand) ? inHand : (cur.weapons || [])[0];
  const newMain = (next.weapons || [])[0];
  if (oldMain && newMain && !(next.weapons || []).includes(oldMain)) {
    ch.mastery ??= {};
    ch.masteryExp ??= {};
    const lvl = ch.mastery[oldMain] || 0, mexp = ch.masteryExp[oldMain] || 0;
    const trained = (ch.mastery[newMain] || 0) > 0 || (ch.masteryExp[newMain] || 0) > 0;
    if (trained) {
      // новою зброєю вже вчився — її володіння лишається, старе теж не чіпаємо
      mastery = { from: oldMain, to: newMain, level: ch.mastery[newMain] || 0, kept: true };
    } else if (lvl > 0 || mexp > 0) {
      // нова зброя ще не прокачана — володіння переноситься, а в старої зброї обнуляється
      ch.mastery[newMain] = lvl;
      ch.masteryExp[newMain] = mexp;
      ch.mastery[oldMain] = 0;
      ch.masteryExp[oldMain] = 0;
      mastery = { from: oldMain, to: newMain, level: lvl, moved: true };
    }
  }
  ch.classId = classId;
  if (next.levelTable !== cur.levelTable) ch.exp = expForLevel(next.levelTable, ch.level);
  const removed = [];
  for (const slot in ms.equipment) {
    const ref = ms.equipment[slot];
    const id = RPG.refId(ref);
    const bad = !canEquip(ms, id).ok || (slot === "offHand" && ITEMS[id]?.weaponType && offHandProblem(ms, "axe"));
    if (bad) {
      delete ms.equipment[slot];
      addRefToList(ms.inventory, ref);
      removed.push(ref);
    }
  }
  const off = fixHands(ms);
  if (off) removed.push(off);
  clampHpMp(ms);
  return { ok: true, old: oldId, removed, dropped, mastery };
}

// Повний комплект зброї й броні (вікно адміністрування, пункт 4).
// kind "tier": броня виду tier (5 частин, ADMIN_ARMOR_SETS) + зброя того ж виду (тип weaponType) і річ лівої руки до неї;
// kind "prof": комплект професії prof_<id> (5 частин) + зброя професії profw_<id> (2 речі).
// rarity — рідкість усіх речей. equip — одразу вдягнути на героя ms (що не вдягається — лишається в інвентарі).
const ADMIN_ARMOR_SETS = [
  { tier: 1, set: "linen",   name: "Лляна броня" },
  { tier: 2, set: "leather", name: "Шкіряна броня" },
  { tier: 3, set: "iron",    name: "Залізна броня" },
  { tier: 4, set: "steel",   name: "Сталева броня" },
  { tier: 5, set: "dwarf",   name: "Двергська броня" },
  { tier: 6, set: "asgard",  name: "Асгардська броня" },
  { tier: 7, set: "ygg",     name: "Іггдрасилева броня" }
];
const ADMIN_OFF_FOR = { sword: "shield", dagger: "knife", axe: "shield", bow: "quiver", staff: "orb" };
const ARMOR_ORDER = ["head", "chest", "legs", "hands", "feet"];
// Яка зброя пасує героєві (для пункту 4): типи зброї його професії, у Селянина — усі
function adminWeaponTypes(ms) {
  const cls = getClass(ms.character.classId);
  return cls.weapons?.length ? [...cls.weapons] : ["sword", "dagger", "axe", "bow", "staff"];
}
function adminGearIds(ms, kind, key, weaponType) {
  const bySlot = (a, b) => ARMOR_ORDER.indexOf(ITEMS[a].slot) - ARMOR_ORDER.indexOf(ITEMS[b].slot);
  if (kind === "prof") {
    if (!CLASSES[key] || (CLASSES[key].tier || 1) < 2) return null;
    if (RPG.classBase) key = RPG.classBase(key);                  // друга професія — комплект і зброя першої
    const armor = Object.keys(ITEMS).filter(id => ITEMS[id].set === `prof_${key}`).sort(bySlot);
    const arms = [`profw_${key}_main`, `profw_${key}_off`].filter(id => ITEMS[id]);
    return [...arms, ...armor];
  }
  const t = ADMIN_ARMOR_SETS.find(x => x.tier === Number(key));
  if (!t) return null;
  const armor = Object.keys(ITEMS).filter(id => ITEMS[id].type === "armor" && ITEMS[id].set === t.set).sort(bySlot);
  const main = `${weaponType}_t${t.tier}`;
  if (!ITEMS[main]) return null;
  const cls = getClass(ms.character.classId);
  let off = ADMIN_OFF_FOR[weaponType];
  if (cls.offHand && !cls.offHand.includes(off)) off = cls.offHand.find(o => o !== "axe" || weaponType === "axe") || null;
  const offId = off === "axe" ? `axe_t${t.tier}` : off ? `${off}_t${t.tier}` : null;
  return [main, ...(offId && ITEMS[offId] ? [offId] : []), ...armor];
}
function adminGiveGear(ms, kind, key, opts = {}) {
  if (!hasAdminSeal(ms)) return NO_SEAL;
  const rarity = RPG.RARITIES?.[opts.rarity] ? opts.rarity : "common";
  const ids = adminGearIds(ms, kind, key, opts.weaponType || adminWeaponTypes(ms)[0]);
  if (!ids?.length) return { ok: false, reason: "Такого комплекту немає." };
  const offInSet = ids.some(id => ITEMS[id].slot === "offHand" || (ITEMS[id].weaponType && id !== ids[0] && ITEMS[id].slot === "mainHand"));
  const mainInSet = ITEMS[ids[0]]?.slot === "mainHand";
  const need = ids.length + (opts.equip && offInSet && ms.equipment.offHand ? 1 : 0) + (opts.equip && mainInSet && ms.equipment.mainHand ? 1 : 0);
  if (invFree(ms) < need) return { ok: false, reason: `Потрібно ${need} вільних клітинок в інвентарі (вільно ${invFree(ms)}).` };
  const refs = ids.map(id => RPG.makeItem(id, rarity));
  for (const ref of refs) ms.inventory.push(ref);
  const equipped = [], left = [];
  if (opts.equip) {
    if (RPG.isAway?.(ms)) return { ok: true, refs, equipped, left: refs.map(ref => ({ ref, reason: `${ms.character.name} в експедиції.` })), away: true };
    // руки звільняються заздалегідь — щоб зброя стала в праву руку, а друга сокира Берсерка чи щит — у ліву
    const back = {};                                  // зняте заздалегідь — повернути, якщо нове не вдягнулось
    if (offInSet && ms.equipment.offHand && unequipItem(ms, "offHand").ok) back.offHand = ms.inventory[ms.inventory.length - 1];
    if (mainInSet && ms.equipment.mainHand && unequipItem(ms, "mainHand").ok) back.mainHand = ms.inventory[ms.inventory.length - 1];
    for (const ref of refs) {
      const idx = ms.inventory.indexOf(ref);
      const r = idx >= 0 ? equipItem(ms, idx) : { ok: false, reason: "" };
      if (r.ok) equipped.push(ref); else left.push({ ref, reason: r.reason || "" });
    }
    for (const slot of ["mainHand", "offHand"]) {
      const idx = back[slot] ? ms.inventory.indexOf(back[slot]) : -1;
      if (!ms.equipment[slot] && idx >= 0) equipItem(ms, idx);
    }
  }
  return { ok: true, refs, equipped, left: opts.equip ? left : refs.map(ref => ({ ref, reason: "" })) };
}

// ---------- Скрині ремесла на складі власного дому (план крафту, етап 5) ----------
// Склад добудовують при домі; на складі купують «меблі» — скрині ремесла. Кожна скриня — окреме
// сховище з id "<id дому>:<вид>:<номер>" (напр. "h_oak:mat:2"), свої для кожного дому.
// allow — які типи предметів можна класти; stack — штук в одній клітинці.
const WAREHOUSE_PRICE = 50000;
const CRAFT_CHESTS = {
  mat:  { name: "Скриня для матеріалів", size: 25, max: 4, price: 5000, allow: ["material"], stack: RPG.MATERIAL_STACK },
  pot:  { name: "Скриня для зілля",      size: 10, max: 1, price: 2000, allow: ["consumable"], stack: RPG.POTION_STACK },
  item: { name: "Скриня для речей",      size: 25, max: 4, price: 5000, allow: ["weapon", "shield", "offhand", "armor", "accessory"], stack: 1 }
};
const CRAFT_CHEST_ALLOW_TEXT = { mat: "лише матеріали", pot: "лише зілля", item: "лише зброя, броня й прикраси" };
// Скрині складу дому в Свартгарді (рішення користувача 2026-12-01): матеріали — одна скриня двергів, що росте без меж
// (grow: "auto", size: Infinity); речі — одна скриня, що росте докупівлями: +25 місць за кожну, до 10 разів (grow: "buy");
// зілля — одна скриня на 40 місць.
const SVART_CHESTS = {
  mat:  { name: "Скриня двергів для матеріалів", size: Infinity, max: 1, price: 80000, grow: "auto", allow: ["material"], stack: RPG.MATERIAL_STACK },
  pot:  { name: "Скриня для зілля",              size: 40, max: 1, price: 3000, allow: ["consumable"], stack: RPG.POTION_STACK },
  item: { name: "Скриня для речей",              step: 25, size: 250, max: 10, price: 3000, grow: "buy", allow: ["weapon", "shield", "offhand", "armor", "accessory"], stack: 1 }
};
// Види скринь складу для дому key (HOUSES[key].chests; за замовчуванням — як у Дубовій Заставі)
function houseChestTypes(key) { return HOUSES[key]?.chests || CRAFT_CHESTS; }
function parseCraftChest(storageId) {
  const m = /^([a-z0-9_]+):(mat|pot|item):(\d+)$/.exec(String(storageId || ""));
  return m ? { houseId: m[1], type: m[2], n: Number(m[3]) } : null;
}

// save — щоб знати розмір скрині, що росте (дім Свартгарда); без save — найбільший можливий розмір
function chestConf(storageId, save = null) {
  const cc = parseCraftChest(storageId);
  if (cc) {
    const key = cc.houseId.replace(/^h_/, "");
    const t = houseChestTypes(key)[cc.type] || CRAFT_CHESTS[cc.type];
    const stack = {};
    for (const type of t.allow) stack[type] = t.stack;
    const bought = save ? (houseOf(save, key)?.chests?.[cc.type] || 0) : t.max;
    const size = t.grow === "buy" ? t.step * bought : t.size;
    return { name: t.max > 1 && !t.grow ? `${t.name} ${cc.n}` : t.name, size, stack, allow: t.allow, craft: cc.type, grow: t.grow || null };
  }
  const conf = CHEST_STORAGES[storageId] || {};
  return {
    name: conf.name || "Скриня",
    size: conf.size || CHEST_DEFAULTS.size,
    stack: { ...CHEST_DEFAULTS.stack, ...(conf.stack || {}) }
  };
}
// Чи можна покласти предмет у сховище (скрині ремесла приймають лише свої типи)
function chestAllows(storageId, id) {
  const allow = chestConf(storageId).allow;
  return !allow || allow.includes(ITEMS[id]?.type);
}
// Скільки штук предмета влазить в одну клітинку скрині
function chestStackMax(id, storageId = DEFAULT_CHEST) {
  const item = ITEMS[id];
  if (!item) return 1;
  return chestConf(storageId).stack[item.type] || item.maxStack || 99;
}
// Вміст сховища (створюється порожнім, якщо його ще немає в сейві)
function chestList(save, storageId = DEFAULT_CHEST) {
  save.chests ??= {};
  save.chests[storageId] ??= [];
  return save.chests[storageId];
}
// id сховища скрині в поточній локації або null
function chestHere(save) {
  return RPG.getLocation(save.location.map).chest || null;
}
// Усі сховища, доступні тут: скриня локації + скрині ремесла складу власного дому
function chestsHere(save) {
  const out = [];
  const main = chestHere(save);
  if (main) out.push(main);
  const h = RPG.houseHere?.(save);
  if (h?.warehouse) out.push(...houseChestIds(h));
  return out;
}
// Сховища скринь ремесла дому: звичайні — по одному на куплену скриню, ті, що ростуть, — одне
function houseChestIds(h) {
  const out = [];
  if (!h?.warehouse) return out;
  for (const [type, t] of Object.entries(houseChestTypes(h.key))) {
    const have = h.chests?.[type] || 0;
    if (t.grow) { if (have) out.push(`${h.id}:${type}:1`); }
    else for (let n = 1; n <= have; n++) out.push(`${h.id}:${type}:${n}`);
  }
  return out;
}
// Назви локацій, де стоять скрині цього сховища
function chestPlaces(storageId = DEFAULT_CHEST) {
  return Object.values(RPG.LOCATIONS).filter(l => l.chest === storageId && !l.locked).map(l => l.name);
}
function chestFree(save, storageId = DEFAULT_CHEST) {
  return Math.max(0, chestConf(storageId, save).size - chestList(save, storageId).length);
}

function isAtHome(save) {
  return RPG.getLocation(save.location.map).type === "home";
}

// Покласти клітинку інвентаря в скриню поточної локації.
// Стопка спершу доповнює неповні стопки в скрині, решта йде у вільні клітинки;
// що не влізло — лишається в інвентарі. want — скільки штук зі стопки перекласти (null — усю стопку).
function moveToChest(save, invIndex, storageId = null, want = null) {
  const sid = storageId || chestHere(save);
  if (!sid || !chestsHere(save).includes(sid)) return { ok: false, reason: "Тут немає скрині." };
  const entry = save.inventory[invIndex];
  if (!entry) return { ok: false, reason: "Порожня клітинка." };
  if (ITEMS[entry.id]?.noChest) return { ok: false, reason: `«${ITEMS[entry.id].name}» завжди лежить в інвентарі — у скриню її не покласти.` };
  if (ITEMS[entry.id]?.locked && sid !== DEFAULT_CHEST) {
    return { ok: false, reason: `«${ITEMS[entry.id].name}» можна покласти лише в спільну скриню Домівки.` };
  }
  if (!chestAllows(sid, entry.id)) {
    const cc = parseCraftChest(sid);
    return { ok: false, reason: `${chestConf(sid).name}: ${CRAFT_CHEST_ALLOW_TEXT[cc?.type] || "не для цього предмета"}.` };
  }
  const list = chestList(save, sid);
  const item = ITEMS[entry.id];
  const free = chestFree(save, sid);
  const full = { ok: false, reason: `Скриня повна (${chestConf(sid, save).size} клітинок) — звільніть місце.` };

  if (entry.r || !item?.stackable) {
    if (!free) return full;
    save.inventory.splice(invIndex, 1);
    list.push(entry);
    return { ok: true, id: entry.id, qty: entry.qty || 1 };
  }
  const max = chestStackMax(entry.id, sid);
  let room = free * max;
  for (const e of list) if (e.id === entry.id && !e.r && e.qty < max) room += max - e.qty;
  const ask = want == null ? entry.qty : Math.max(1, Math.min(entry.qty, Math.floor(want)));
  const qty = Math.min(ask, room);
  if (!qty) return full;
  addToList(list, entry.id, qty, id => chestStackMax(id, sid));
  entry.qty -= qty;
  if (entry.qty <= 0) save.inventory.splice(invIndex, 1);
  return { ok: true, id: entry.id, qty, left: qty < ask ? ask - qty : 0 };
}

// Забрати клітинку скрині в інвентар. Якщо вся стопка не влазить — береться скільки влізе.
// want — скільки штук зі стопки взяти (null — усю стопку).
function takeFromChest(save, chestIndex, storageId = null, want = null) {
  const sid = storageId || chestHere(save);
  if (!sid || !chestsHere(save).includes(sid)) return { ok: false, reason: "Тут немає скрині." };
  const list = chestList(save, sid);
  const entry = list[chestIndex];
  if (!entry) return { ok: false, reason: "Порожня клітинка." };
  if (entry.r || !ITEMS[entry.id]?.stackable) {
    if (!invFree(save)) return { ok: false, reason: "Інвентар повний — звільніть місце." };
    list.splice(chestIndex, 1);
    save.inventory.push(entry);
    return { ok: true, id: entry.id, qty: entry.qty || 1 };
  }
  const ask = want == null ? entry.qty : Math.max(1, Math.min(entry.qty, Math.floor(want)));
  const qty = fitQty(save, entry.id, ask);
  if (!qty) return { ok: false, reason: "Інвентар повний — звільніть місце." };
  addToList(save.inventory, entry.id, qty);
  entry.qty -= qty;
  if (entry.qty <= 0) list.splice(chestIndex, 1);
  return { ok: true, id: entry.id, qty, left: qty < ask ? ask - qty : 0 };
}

// ---------- Екіпірування ----------

function canEquip(save, id) {
  const item = ITEMS[id];
  if (!item?.slot) return { ok: false, reason: "Цей предмет не можна вдягнути." };
  if ((item.levelReq || 1) > save.character.level) {
    return { ok: false, reason: `Потрібен ${item.levelReq} рівень.` };
  }
  // Артефакти — лише з професією (4 комірки); однакові можна вдягати хоч усі 4 — бонуси складаються
  if (item.slot === "artifact" && !RPG.hasArtifactSlots?.(save)) {
    return { ok: false, reason: "Комірки артефактів відкриваються з професією." };
  }
  if (item.classes && !item.classes.some(c => RPG.classIs ? RPG.classIs(save.character.classId, c) : c === save.character.classId)) {   // гілка носить речі першої професії
    const names = item.classes.map(c => CLASSES[c]?.name || c).join(", ");
    return { ok: false, reason: `Лише для професій: ${names}.` };
  }
  // Професія дозволяє лише свою зброю (data/classes.js → weapons, offHand)
  if (item.weaponType && !RPG.classAllowsWeapon(save.character.classId, item.weaponType)) {
    return { ok: false, reason: `Професія «${getClass(save.character.classId).name}» не може користуватися цією зброєю.` };
  }
  // Зброя 2–3 виду — лише з достатнім володінням
  if (item.weaponType && item.tier > 1 && RPG.TIER_MASTERY) {
    const need = RPG.TIER_MASTERY[item.tier];
    const have = RPG.getMastery(save, item.weaponType);
    if (have < need) {
      return { ok: false, reason: `Потрібно: ${RPG.WEAPON_TYPES[item.weaponType].mastery.toLowerCase()} ${need} (зараз ${have}).` };
    }
  }
  // Ліва рука: що можна тримати, залежить від зброї в правій (OFFHAND_RULES у data/items.js)
  if (item.slot === "offHand") {
    const why = offHandProblem(save, item.offType);
    if (why) return { ok: false, reason: why };
  }
  return { ok: true };
}

// Тип речі в лівій руці: offType, а для другої сокири Берсерка — "axe"
function offTypeOf(ref) {
  const item = ITEMS[RPG.refId(ref)];
  return item?.offType || item?.weaponType || null;
}
// Чому річ offType не можна тримати в лівій руці (null — можна)
function offHandProblem(save, offType) {
  const cls = getClass(save.character.classId);
  if (cls.offHand) {
    if (!cls.offHand.includes(offType)) {
      const names = cls.offHand.map(t => RPG.OFF_TYPE_NAMES?.[t] || t).join(" або ");
      return `Професія «${cls.name}» у лівій руці може тримати лише ${names}.`;
    }
    if (offType === "axe" && ITEMS[RPG.refId(save.equipment.mainHand)]?.weaponType !== "axe") {
      return "Другу сокиру можна взяти, лише коли в правій руці теж сокира.";
    }
    return null;
  }
  const mainType = ITEMS[RPG.refId(save.equipment.mainHand)]?.weaponType || "none";
  return RPG.offHandAllowed(mainType, offType) ? null : RPG.offHandRuleText(mainType);
}
// Чи може професія взяти сокиру в ліву руку (Берсерк)
function canDualWield(save, id) {
  return ITEMS[id]?.weaponType === "axe" && RPG.classAllowsOffHand(save.character.classId, "axe") &&
         !!getClass(save.character.classId).offHand;
}
// Друга сокира Берсерка: { mainAtk, offAtk, name } або null
function dualWieldInfo(save) {
  const off = save.equipment?.offHand;
  const offItem = ITEMS[RPG.refId(off)];
  const main = save.equipment?.mainHand;
  if (!offItem?.weaponType || ITEMS[RPG.refId(main)]?.weaponType !== offItem.weaponType) return null;
  return { mainAtk: RPG.itemStats(main).attack || 0, offAtk: RPG.itemStats(off).attack || 0, name: offItem.name };
}

// Якщо річ у лівій руці не пасує до зброї в правій — знімає її в інвентар.
// Повертає зняту річ або null.
function fixHands(save) {
  const off = save.equipment.offHand;
  if (!off) return null;
  // Права рука звільнилась, а в лівій — сокира: перекладаємо її в праву
  if (!save.equipment.mainHand && ITEMS[RPG.refId(off)]?.weaponType) {
    save.equipment.mainHand = off;
    delete save.equipment.offHand;
    return null;
  }
  if (!offHandProblem(save, offTypeOf(off))) return null;
  delete save.equipment.offHand;
  addRefToList(save.inventory, off);
  return off;
}

// У який слот персонажа піде річ (кільця/сережки — у вільний з двох)
function equipSlotFor(save, id) {
  // Берсерк: друга сокира йде в ліву руку, якщо в правій уже сокира, а ліва вільна
  if (canDualWield(save, id) && ITEMS[RPG.refId(save.equipment.mainHand)]?.weaponType === "axe" && !save.equipment.offHand) {
    return "offHand";
  }
  const group = RPG.slotsFor(ITEMS[id]?.slot);
  return group.find(s => !save.equipment[s]) || group[0];
}

// what — номер клітинки інвентаря (або ID — тоді береться перша така річ)
function invIndexOf(save, what) {
  if (typeof what === "number") return what;
  return save.inventory.findIndex(e => e.id === what);
}

function equipItem(save, what) {
  const index = invIndexOf(save, what);
  const entry = save.inventory[index];
  if (!entry) return { ok: false, reason: "Предмета немає в інвентарі." };
  if (RPG.isAway?.(save)) return { ok: false, reason: `${save.character.name} в експедиції — речі змінити, коли повернеться.` };
  if (RPG.isUnid(entry)) return { ok: false, reason: UNID_REASON };
  const check = canEquip(save, entry.id);
  if (!check.ok) return check;

  const slot = equipSlotFor(save, entry.id);
  const runeCheck = RPG.runeLimitEquip ? RPG.runeLimitEquip(save, entry, slot) : { ok: true };   // ліміт рун (Манназ — 5 на героя)
  if (!runeCheck.ok) return runeCheck;
  save.inventory.splice(index, 1);
  const old = save.equipment[slot];
  if (old) save.inventory.splice(index, 0, RPG.normalizeRef(old));  // знята річ — у ту ж клітинку
  save.equipment[slot] = RPG.normalizeRef(entry);

  // Нова зброя в правій руці — річ у лівій, що до неї не пасує, знімається в інвентар
  const removed = [];
  const off = fixHands(save);
  if (off) removed.push(off);
  clampHpMp(save);
  return { ok: true, replaced: old || null, ref: entry, slot, removed };
}

function unequipItem(save, slot) {
  const ref = save.equipment[slot];
  if (!ref) return { ok: false, reason: "Слот порожній." };
  if (RPG.isAway?.(save)) return { ok: false, reason: `${save.character.name} в експедиції — речі змінити, коли повернеться.` };
  delete save.equipment[slot];
  addRefToList(save.inventory, ref);
  fixHands(save);   // з вільною правою рукою ліва може тримати будь-що, але перевіряємо про всяк випадок
  clampHpMp(save);
  return { ok: true, ref };
}

// Як зміняться характеристики, якщо вдягнути предмет з клітинки інвентаря
function previewEquip(save, what) {
  const entry = save.inventory[invIndexOf(save, what)];
  const item = ITEMS[entry?.id];
  if (!item?.slot) return {};
  const before = calcStats(save);
  const test = { ...save, equipment: { ...save.equipment, [equipSlotFor(save, entry.id)]: entry } };
  const after = calcStats(test);
  const diff = {};
  for (const key in after) {
    const d = Math.round((after[key] - (before[key] || 0)) * 10) / 10;
    if (d !== 0) diff[key] = d;
  }
  return diff;
}

// ---------- Розхідники ----------

function useItem(save, id) {
  const item = ITEMS[id];
  if (item?.type === "blueprint" && RPG.learnBlueprint) return RPG.learnBlueprint(save, id);   // креслення → рецепт у кузні
  if (item?.type !== "consumable") return { ok: false, reason: "Цей предмет не можна використати." };
  // У данжі (dungeon.js) зілля не діють — лікування лише навичками й відновленням
  if (save.dungeon) return { ok: false, reason: "У данжі не можна пити зілля — лікують лише навички." };
  const s = calcStats(save);
  const ch = save.character;
  if (ch.hp <= 0) return { ok: false, reason: "Загиблий не може пити зілля." };
  const e = item.effect || {};
  const wantsHp = (e.healHp || e.healHpPct) && ch.hp < s.hp;
  const wantsMp = (e.healMp || e.healMpPct) && ch.mp < s.mp;
  if (!wantsHp && !wantsMp) return { ok: false, reason: "Здоров'я та мана вже повні." };
  if (!removeItem(save, id, 1)) return { ok: false, reason: "Предмета немає." };

  const result = { ok: true, healedHp: 0, healedMp: 0 };
  const hpAdd = (e.healHp || 0) + (e.healHpPct || 0) * s.hp;
  const mpAdd = (e.healMp || 0) + (e.healMpPct || 0) * s.mp;
  if (hpAdd) {
    const before = ch.hp;
    ch.hp = Math.min(s.hp, ch.hp + hpAdd);
    result.healedHp = Math.round(ch.hp - before);
  }
  if (mpAdd) {
    const before = ch.mp;
    ch.mp = Math.min(s.mp, ch.mp + mpAdd);
    result.healedMp = Math.round(ch.mp - before);
  }
  return result;
}

// ---------- Автозілля ----------
// Налаштування — core.js → RPG.getAutoPotion() (на пристрої, не в сейві). Викликається зі сторінки гри
// перед боєм і після бою (game.js → runAutoPotion). Зілля беруться лише з інвентаря групи.
// Для кожного живого героя: якщо HP (потім MP) нижче below% — п'є, поки не стане upTo% або більше
// (останнє зілля може дати більше), але не більше maxPer зілль цього виду. Усі параметри — окремо для HP і MP.
// У данжі не діє (як і ручне пиття).
// Повертає { lines: [текст для підсумку], missing: { hp, mp } — чи бракувало зілля, drank — скільки випито }.
const AUTO_POTIONS = {
  hp: { small: "potion_hp_small", medium: "potion_hp_medium", large: "potion_hp_large", amount: e => e.healHp || 0, pct: e => e.healHpPct || 0 },
  mp: { small: "potion_mp_small", medium: "potion_mp_medium", large: "potion_mp_large", amount: e => e.healMp || 0, pct: e => e.healMpPct || 0 }
};
const AUTO_MAGIC = "potion_magic";

// Скільки відновить зілля id для цього показника (stat — "hp" | "mp") при максимумі max
function potionGain(id, stat, max) {
  const e = ITEMS[id]?.effect || {};
  return AUTO_POTIONS[stat].amount(e) + AUTO_POTIONS[stat].pct(e) * max;
}

// Яке зілля пити: need — скільки ще бракує до цілі. null — нема чого пити
function pickAutoPotion(save, stat, side, need, max, allowMagic) {
  const set = AUTO_POTIONS[stat];
  const has = id => countItem(save, id) > 0;
  if (side.size !== "auto") {
    if (has(set[side.size])) return set[side.size];
    if (!side.fallback) return null;
  }
  // Авто: найменше зілля, якого одного вистачить до цілі; якщо такого немає — найбільше з наявних
  const avail = ["small", "medium", "large"].map(k => set[k]).filter(has)
    .sort((a, b) => potionGain(a, stat, max) - potionGain(b, stat, max));
  if (avail.length) return avail.find(id => potionGain(id, stat, max) >= need) || avail[avail.length - 1];
  return allowMagic && has(AUTO_MAGIC) ? AUTO_MAGIC : null;   // Чарівне — лише коли звичайних немає
}

// members — кого поїти (за замовчуванням живі герої вдома); експедиція (expedition.js) передає своїх героїв.
// out.used — скільки якого зілля випито всього: { id: n }
function autoPotion(save, cfg = RPG.getAutoPotion(), members = null) {
  const out = { lines: [], missing: { hp: false, mp: false }, drank: 0, used: {} };
  if ((!members && save.dungeon) || (!cfg.hp.on && !cfg.mp.on)) return out;
  members = members || (RPG.aliveMembers ? RPG.aliveMembers(save) : [save]);
  const group = members.length > 1;
  for (const ms of members) {
    const ch = ms.character;
    const used = {};                       // id → скільки випито
    const change = {};                     // stat → [було %, стало %]
    for (const stat of ["hp", "mp"]) {
      const side = cfg[stat];
      if (!side.on) continue;
      const max = calcStats(ms)[stat];
      if (!max || ch.hp <= 0) continue;
      const pct = () => (ch[stat] / max) * 100;
      if (pct() >= side.below) continue;   // поріг ще не перейдено
      const from = pct();
      const target = (max * side.upTo) / 100;
      for (let n = 0; n < side.maxPer && ch[stat] < target - 1e-9; n++) {
        const id = pickAutoPotion(ms, stat, side, target - ch[stat], max, side.magic);
        if (!id) { out.missing[stat] = true; break; }
        const r = useItem(ms, id);
        if (!r.ok) break;
        used[id] = (used[id] || 0) + 1;
        out.used[id] = (out.used[id] || 0) + 1;
        out.drank++;
      }
      if (ch[stat] > (from * max) / 100) change[stat] = [Math.floor(from), Math.floor(pct())];
    }
    const ids = Object.keys(used);
    if (!ids.length) continue;
    const what = ids.map(id => `${used[id]}× ${ITEMS[id].name}`).join(", ");
    const delta = Object.entries(change).map(([s, [a, b]]) => `${s === "hp" ? "HP" : "MP"} ${a}% → ${b}%`).join(", ");
    out.lines.push(`Автозілля: ${group ? ch.name + " — " : ""}${what}${delta ? ` (${delta})` : ""}`);
  }
  return out;
}

// ---------- Торгівля в Шинку ----------

// Шинок — свій асортимент; Дубова Застава — торговець Гільдії авантюристів
function currentShop(save) {
  const loc = RPG.getLocation(save.location.map);
  if (loc.type === "tavern") return loc.shop || [];
  if (loc.type === "city") return save.location.map === "city" ? (RPG.GUILD_SHOP || []) : null;   // торговець Гільдії — лише в Дубовій Заставі
  if (loc.type === "combat") return RPG.heartShopHere?.(save) || null;   // мандрівний торговець повного серця локації (hearts.js)
  return null;
}

// ---------- Торгова гільдія (Дубова Застава, Торговий район) ----------
// Відкривається з 20 рівня головного героя. Управляючий — Скрудж:
// продає речі 3 виду за потрійну ціну (price × 3).
const TRADE_MIN_LEVEL = 20;
const TRADE_PRICE_MULT = 3;
function tradeStock() {
  return Object.keys(ITEMS).filter(id => ITEMS[id].tier === 3 && !ITEMS[id].profSet);   // комплекти професій — лише з кузні
}
// ---------- Власні доми (план крафту, етап 4) ----------
// Дім купують в управителя Спального району Дубової Застави. Гравець дає дому назву один раз, при купівлі —
// згодом доми будуть і в інших містах. Скриня в домі — спільна з Домівкою (сховище "main").
// Стан: save.houses = [{ id, key, name, boughtAt }] (key — з HOUSES)
const HOUSE_NAME_MAX = 20;
// Власні доми. cityId — місто (локація type "city"), district — район, loc — локація дому (type "home").
// Дім у Свартгарді (v0.9.32, рішення користувача 2026-12-01) — лише через завдання будівничого Дваліна (quest):
// золото + матеріали (build); склад і кузня там теж коштують матеріалів (warehouse, forge); скрині — SVART_CHESTS.
const HOUSES = {
  oak: { city: "Дубова Застава", cityId: "city", district: "rest", loc: "house_oak", price: 100000,
         toolShop: "у коваля Кузьми (Торговий район)" },
  svart: { city: "Свартгард", cityId: "svartgard", district: "artisans", loc: "house_svart", price: 100000, quest: true,
           build: { gold: 100000, mats: { ironwood: 600, iron_ore: 400, yew_wood: 200, rock_crystal: 100 } },
           warehouse: { gold: 50000, mats: { ironwood: 200, iron_ore: 150 } },
           forge: { gold: 50000, mats: { iron_ore: 300, rock_crystal: 50 } },
           guest: { gold: 60000, mats: { ironwood: 200, yew_wood: 150 } },
           chests: SVART_CHESTS, toolShop: "у Кузнях «Свартгарда»" }
};
// Ціна будови: "build" (дім за завданням), "warehouse", "forge", "guest" (гостьова кімната) → { gold, mats }
function houseCost(key, what) {
  const conf = HOUSES[key] || {};
  if (conf[what]) return { gold: conf[what].gold || 0, mats: conf[what].mats || {} };
  return { gold: what === "warehouse" ? WAREHOUSE_PRICE : what === "forge" ? FORGE_PRICE : what === "guest" ? GUEST_PRICE : conf.price || 0, mats: {} };
}
// Чого бракує на будову (матеріали — з інвентаря): [{ id, need, have }] + gold
function costShort(save, cost) {
  const mats = Object.entries(cost.mats).map(([id, need]) => ({ id, need, have: countItem(save, id) }));
  return { mats, short: mats.filter(m => m.have < m.need), goldShort: save.character.gold < cost.gold };
}
function payCost(save, cost) {
  const c = costShort(save, cost);
  if (c.goldShort) return { ok: false, reason: `Не вистачає золота (потрібно ${cost.gold}).` };
  if (c.short.length) return { ok: false, reason: "Не вистачає матеріалів: " +
    c.short.map(m => `${ITEMS[m.id]?.name || m.id} ${m.have}/${m.need}`).join(", ") + "." };
  save.character.gold -= cost.gold;
  for (const [id, n] of Object.entries(cost.mats)) removeItem(save, id, n);
  return { ok: true };
}
function houseOf(save, key) { return (save.houses || []).find(h => h.key === key) || null; }
function houseHere(save) {
  const key = RPG.getLocation(save.location.map).house;
  return key ? houseOf(save, key) : null;
}
function cleanHouseName(name) { return String(name || "").replace(/\s+/g, " ").trim().slice(0, HOUSE_NAME_MAX); }
function buyHouse(save, key, name) {
  const conf = HOUSES[key];
  if (!conf) return { ok: false, reason: "Такого дому немає." };
  if (conf.quest) return { ok: false, reason: "Цей дім не продається — його будують за завданням." };
  if (houseOf(save, key)) return { ok: false, reason: "Цей дім уже ваш." };
  const title = cleanHouseName(name);
  if (!title) return { ok: false, reason: "Дайте дому назву." };
  if (save.character.gold < conf.price) return { ok: false, reason: `Не вистачає золота (потрібно ${conf.price}).` };
  save.character.gold -= conf.price;
  save.houses ??= [];
  const house = { id: "h_" + key, key, name: title, boughtAt: Date.now() };
  save.houses.push(house);
  return { ok: true, house, price: conf.price };
}
// ---------- Храм під горою (Свартгард) і мітка відродження (v0.9.33, рішення користувача 2026-12-01) ----------
// Храм будує Двалін за завданням (як дім): save.story.houseQuest.temple = "asked" → золото й матеріали → "done".
// Мітка відродження — одна на всю гру (save.respawnAt), безкоштовна; ставлять і переносять у будь-якому Храмі:
// Храм Дубової Застави ("temple") або Храм під горою ("svart_temple", коли збудовано). Пожертви й бафи Храму — пізніше.
const SVART_TEMPLE = { loc: "svart_temple", city: "svartgard", district: "artisans",
  build: { gold: 150000, mats: { ironwood: 400, rock_crystal: 300, platinum_ore: 200, gold_ore: 100 } } };
const RESPAWN_PLACES = {
  temple:       { name: "Храм Дубової Застави", where: "в Храмі" },
  svart_temple: { name: "Храм під горою (Свартгард)", where: "у Храмі під горою", district: "artisans", built: save => svartTempleBuilt(save) }
};
const svartTempleBuilt = save => rootSave(save).story?.houseQuest?.temple === "done";
// Де відроджується група: мітка, якщо її місце ще доступне, інакше — Храм Дубової Застави
function respawnAt(save) {
  const id = rootSave(save).respawnAt;
  const p = RESPAWN_PLACES[id];
  return p && (!p.built || p.built(save)) ? id : RPG.RESPAWN_LOCATION;
}
const respawnPlace = save => RESPAWN_PLACES[respawnAt(save)] || RESPAWN_PLACES.temple;
function placeAtRespawn(save) {
  const id = respawnAt(save);
  save.location.map = id;
  if (RESPAWN_PLACES[id]?.district) save.location.district = RESPAWN_PLACES[id].district;
}
function setRespawn(save) {
  const id = save.location?.map;
  const p = RESPAWN_PLACES[id];
  if (!p || (p.built && !p.built(save))) return { ok: false, reason: "Мітку відродження ставлять лише в Храмі." };
  if (respawnAt(save) === id) return { ok: false, reason: "Мітка вже стоїть тут." };
  rootSave(save).respawnAt = id;
  return { ok: true, name: p.name };
}
function buildSvartTemple(save) {
  if (svartTempleBuilt(save)) return { ok: false, reason: "Храм уже збудовано." };
  if (houseQuestState(save, "temple") !== "asked") return { ok: false, reason: "Спершу домовтеся з будівничим." };
  const pay = payCost(save, SVART_TEMPLE.build);
  if (!pay.ok) return pay;
  rootSave(save).story.houseQuest.temple = "done";
  return { ok: true, price: SVART_TEMPLE.build.gold };
}
function enterSvartTemple(save) {
  if (!svartTempleBuilt(save)) return { ok: false, reason: "Храму ще немає." };
  delete save.travel;
  save.location.map = SVART_TEMPLE.loc;
  save.location.district = SVART_TEMPLE.district;
  return { ok: true };
}

// Дім за завданням будівничого (Свартгард, Двалін): спершу взяти завдання (save.story.houseQuest[key] = "asked"),
// потім принести матеріали й золото (HOUSES[key].build) — і дім ваш
function houseQuestState(save, key) { return rootSave(save).story?.houseQuest?.[key] || null; }
function askHouseQuest(save, key) {
  if (!HOUSES[key]?.quest && key !== "temple") return { ok: false, reason: "Такого завдання немає." };
  const st = rootSave(save).story ??= {};
  (st.houseQuest ??= {})[key] ??= "asked";
  return { ok: true };
}
function buildQuestHouse(save, key, name) {
  const conf = HOUSES[key];
  if (!conf?.quest) return { ok: false, reason: "Такого дому немає." };
  if (houseOf(save, key)) return { ok: false, reason: "Цей дім уже ваш." };
  if (houseQuestState(save, key) !== "asked") return { ok: false, reason: "Спершу домовтеся з будівничим." };
  const title = cleanHouseName(name);
  if (!title) return { ok: false, reason: "Дайте дому назву." };
  const pay = payCost(save, houseCost(key, "build"));
  if (!pay.ok) return pay;
  save.houses ??= [];
  const house = { id: "h_" + key, key, name: title, boughtAt: Date.now() };
  save.houses.push(house);
  rootSave(save).story.houseQuest[key] = "done";
  return { ok: true, house, price: houseCost(key, "build").gold };
}
function enterHouse(save, key) {
  const conf = HOUSES[key];
  if (!conf || !houseOf(save, key)) return { ok: false, reason: "Дім вам не належить." };
  delete save.travel;
  save.location.map = conf.loc;
  save.location.district = conf.district;
  return { ok: true };
}

// Склад при домі: добудова, потім скрині ремесла
function buildWarehouse(save, key) {
  const h = houseOf(save, key);
  if (!h) return { ok: false, reason: "Дім вам не належить." };
  if (h.warehouse) return { ok: false, reason: "Склад уже збудовано." };
  const cost = houseCost(key, "warehouse");
  const pay = payCost(save, cost);
  if (!pay.ok) return pay;
  h.warehouse = true;
  h.chests ??= { mat: 0, pot: 0, item: 0 };
  return { ok: true, price: cost.gold };
}
function buyCraftChest(save, key, type) {
  const h = houseOf(save, key), t = houseChestTypes(key)[type];
  if (!h) return { ok: false, reason: "Дім вам не належить." };
  if (!h.warehouse) return { ok: false, reason: "Спершу збудуйте склад." };
  if (!t) return { ok: false, reason: "Такої скрині немає." };
  h.chests ??= { mat: 0, pot: 0, item: 0 };
  if ((h.chests[type] || 0) >= t.max) return { ok: false, reason: t.grow === "buy" ? `${t.name}: уже найбільша (${t.step * t.max} місць).`
    : t.max > 1 ? `${t.name}: уже максимум (${t.max}).` : `${t.name} уже стоїть на складі.` };
  if (save.character.gold < t.price) return { ok: false, reason: `Не вистачає золота (потрібно ${t.price}).` };
  save.character.gold -= t.price;
  h.chests[type] = (h.chests[type] || 0) + 1;
  return { ok: true, price: t.price, n: h.chests[type], name: t.name };
}
// «Розкласти все»: матеріали й зілля з інвентаря — у скрині ремесла цього дому (речі не чіпаємо)
function sortToCraftChests(save) {
  const ids = chestsHere(save).filter(sid => ["mat", "pot"].includes(parseCraftChest(sid)?.type));
  let moved = 0;
  for (let i = save.inventory.length - 1; i >= 0; i--) {
    const entry = save.inventory[i];
    if (!entry || entry.r) continue;
    for (const sid of ids) {
      if (!chestAllows(sid, entry.id)) continue;
      const r = moveToChest(save, i, sid);
      if (r.ok) moved += r.qty;
      if (save.inventory[i] !== entry) break;         // стопка переїхала повністю
    }
  }
  return { ok: true, moved, chests: ids.length };
}

// ---------- Кузня при домі і знаряддя (план крафту, етап 6) ----------
// Кузню добудовують при власному домі. Знаряддя продає коваль Кузьма (Гільдія ремісників, Торговий район)
// і одразу ставить у кузню. Ремесло доступне героям, які вже мають професію (ранг 2+).
// Стан: house.forge = { tools: { furnace: true, ... } }
const FORGE_PRICE = 50000;
// shop: "svartgard" — продається лише в Кузнях «Свартгарда» (місто світу 5), решту продає Кузьма в Дубовій Заставі.
// need: true — без цього не кують нічого; for — для яких рецептів потрібне; bonus — +% до шансу успіху
const FORGE_TOOLS = {
  furnace:     { name: "Горно",                    price: 5000, need: true, text: "Вогонь для металу й переплавки руди." },
  anvil:       { name: "Ковадло",                  price: 3000, need: true, text: "Основа, на якій б'ють метал." },
  hammer:      { name: "Молот коваля",             price: 2000, need: true, text: "Кує зброю, броню й кільця." },
  tongs:       { name: "Кліщі",                    price: 1000, need: true, text: "Тримають розпечене залізо." },
  quench:      { name: "Діжка для гартування",     price: 1000, need: true, text: "Гартування — річ отримує рідкість." },
  bellows:     { name: "Міхи",                     price: 4000, for: "залізо (тір 3) і метали тірів 4–6", text: "Жар для заліза." },
  leatherwork: { name: "Верстак шкірника",         price: 3000, for: "шкіряна броня, колчани, щити тіру 2", text: "Для роботи зі шкірою." },
  carving:     { name: "Різці й рубанок",          price: 2000, for: "луки, посохи, дерев'яні речі", text: "Для роботи з деревом." },
  crucible:    { name: "Тигель і ювелірні щипці",  price: 3000, for: "кільця, амулети, сережки", text: "Для прикрас." },
  iron_anvil:  { name: "Залізне ковадло",          price: 5000, bonus: 3, text: "Краще ковадло: +3% до успіху кування." },
  vanir_quench:{ name: "Гартівна ванна ванів",      price: 15000, for: "сталь ванів (тір 4) і сталеві злитки", text: "Ванна з морською водою Ноатуну: у ній ванські ковалі гартують сталь." },
  rune_forge:  { name: "Рунне горно двергів",       price: 40000, shop: "svartgard", for: "двергська сталь (тір 5) і її злитки", text: "Горно з рунами Брокка й Ейтрі — жар, у якому чорніє сталь." },
  sky_anvil:   { name: "Небесне ковадло",           price: 90000, shop: "svartgard", for: "небесний метал і сонячне золото (тір 6)", text: "Ковадло, що впало з Асгарду: лише на ньому кується небесний метал." },
  ygg_chisel:  { name: "Різець Іггдрасиля",         price: 200000, shop: "svartgard", for: "речі з серцевини Іггдрасиля (тір 7)", text: "Різець із зуба Нідгьоґа — єдине, що бере серцевину Світового Дерева." }
};
// Ремесло — для героїв з професією (головний герой)
function hasCraftAccess(save) {
  return getClass(save.character.classId).tier > 1;
}
// Доми з кузнею; forgeHouse — куди за замовчуванням ставлять знаряддя: у Свартгарді — у кузню дому Свартгарда,
// деінде — у кузню дому Дубової Застави (якщо такої немає — у будь-яку збудовану)
function forgeHouses(save) { return (save.houses || []).filter(h => h.forge); }
function forgeHouse(save) {
  const list = forgeHouses(save);
  const prefer = save.location?.map === "svartgard" ? "svart" : "oak";
  return list.find(h => h.key === prefer) || list[0] || null;
}
function buildForge(save, key) {
  const h = houseOf(save, key);
  if (!h) return { ok: false, reason: "Дім вам не належить." };
  if (h.forge) return { ok: false, reason: "Кузню вже збудовано." };
  const cost = houseCost(key, "forge");
  const pay = payCost(save, cost);
  if (!pay.ok) return pay;
  h.forge = { tools: {} };
  return { ok: true, price: cost.gold };
}
// ---------- Гостьова кімната (план «Тактика і друга група», етап 5, пункт 10; рішення користувача 2026-12-13) ----------
// Добудова власного дому: Дубова Застава — GUEST_PRICE золота, Свартгард — золото й матеріали (HOUSES.svart.guest).
// Герої в кімнаті — party.js (house.guests, GUEST_ROOM_SIZE місць, «Вирушити самотужки» / «Зібрати групу»).
// Стан: house.guest = true (збудовано), house.guests = [напарник як у save.party], house.soloIds = [id] (лишені кнопкою соло)
const GUEST_PRICE = 60000;
function buildGuestRoom(save, key) {
  const h = houseOf(save, key);
  if (!h) return { ok: false, reason: "Дім вам не належить." };
  if (h.guest) return { ok: false, reason: "Гостьову кімнату вже збудовано." };
  const cost = houseCost(key, "guest");
  const pay = payCost(save, cost);
  if (!pay.ok) return pay;
  h.guest = true;
  h.guests ??= [];
  return { ok: true, price: cost.gold };
}
// Кузні «Свартгарда» продають усі знаряддя (v0.9.32), Кузьма — усі, крім двергських (shop: "svartgard").
// houseKey — у кузню якого дому поставити (за замовчуванням — forgeHouse)
function buyForgeTool(save, toolId, houseKey = null) {
  const t = FORGE_TOOLS[toolId];
  if (!t) return { ok: false, reason: "Такого знаряддя немає." };
  if (t.shop && save.location.map !== t.shop) return { ok: false, reason: "Це знаряддя продають лише в Кузнях «Свартгарда» (Свартальвгейм)." };
  if (!hasCraftAccess(save)) return { ok: false, reason: "Знаряддя продають лише тим, хто вже має професію." };
  const h = houseKey ? houseOf(save, houseKey) : forgeHouse(save);
  if (houseKey && !h?.forge) return { ok: false, reason: "У цьому домі ще немає кузні." };
  if (!h) return { ok: false, reason: "Спершу збудуйте кузню при своєму домі (Спальний район)." };
  if (h.forge.tools[toolId]) return { ok: false, reason: `${t.name} уже стоїть у кузні.` };
  if (save.character.gold < t.price) return { ok: false, reason: `Не вистачає золота (потрібно ${t.price}).` };
  save.character.gold -= t.price;
  h.forge.tools[toolId] = true;
  return { ok: true, price: t.price, name: t.name, house: h.name };
}
// Книга «Небесна кузня. Настанова» (data/books.js) — «перша наука»: без неї кувати не можна.
// Не предмет: save.books.forge = true.
function hasForgeBook(save) { return !!save.books?.forge; }
// Книга «Кров Іггдрасиля — Боги пантеонів» (data/books.js → GODS_BOOK): продається в Мерії за GODS_BOOK.price,
// лише власникам дому; читати — у бібліотеці дому. save.books.gods = true
function hasGodsBook(save) { return !!save.books?.gods; }
function buyGodsBook(save) {
  const B = RPG.GODS_BOOK;
  if (!B) return { ok: false, reason: "Книги немає." };
  if (hasGodsBook(save)) return { ok: false, reason: "Ця книга у вас уже є." };
  if (!(save.houses || []).length) return { ok: false, reason: "Мерія продає цю книгу лише власникам дому в Заставі." };
  if (save.character.gold < B.price) return { ok: false, reason: `Не вистачає золота (потрібно ${B.price}).` };
  save.character.gold -= B.price;
  save.books ??= {};
  save.books.gods = true;
  return { ok: true, price: B.price, name: B.title };
}
function buyForgeBook(save) {
  const B = RPG.FORGE_BOOK;
  if (!B) return { ok: false, reason: "Книги немає." };
  if (hasForgeBook(save)) return { ok: false, reason: "Ця книга у вас уже є." };
  if (!hasCraftAccess(save)) return { ok: false, reason: "Кузьма продає книгу лише тим, хто вже має професію." };
  if (save.character.gold < B.price) return { ok: false, reason: `Не вистачає золота (потрібно ${B.price}).` };
  save.character.gold -= B.price;
  save.books ??= {};
  save.books.forge = true;
  return { ok: true, price: B.price, name: B.title };
}
// Чого бракує в кузні для початку роботи (обов'язкові знаряддя)
function forgeMissing(house) {
  const tools = house?.forge?.tools || {};
  return Object.entries(FORGE_TOOLS).filter(([id, t]) => t.need && !tools[id]).map(([id]) => id);
}

// save — провал доручення Скруджа робить усе на 20% дорожчим (quests.js → SCROOGE)
function tradePrice(id, save) {
  return Math.ceil((ITEMS[id]?.price || 0) * TRADE_PRICE_MULT * RPG.shopPriceMult(save));
}
function buyFromTrade(save, id, qty = 1) {
  if (save.location.map !== "city") return { ok: false, reason: "Торгова гільдія — у Дубовій Заставі, в Торговому районі." };
  if (save.character.level < TRADE_MIN_LEVEL) return { ok: false, reason: `Торгова гільдія приймає з ${TRADE_MIN_LEVEL} рівня.` };
  if (!tradeStock().includes(id)) return { ok: false, reason: "Скрудж цього не продає." };
  qty = Math.floor(Number(qty));
  if (!(qty >= 1 && qty <= BUY_MAX)) return { ok: false, reason: `Вкажіть кількість від 1 до ${BUY_MAX}.` };
  const unit = tradePrice(id, save), price = unit * qty;
  if (save.character.gold < price) return { ok: false, reason: `Не вистачає золота (потрібно ${price}).` };
  if (fitQty(save, id, qty) < qty) return { ok: false, reason: fullText(save, id, qty) };
  save.character.gold -= price;
  addItem(save, id, qty);
  RPG.scroogeOnBuy?.(save, price, "scrooge");      // доручення Скруджа: лічильник покупок
  return { ok: true, price, qty, unit };
}

// Чи відкритий район Дубової Застави: Центральний — з 6 рівня, Торговий — з 1 рівня (Торгова гільдія Скруджа в ньому — з 20)
// Район «Кузня Брокка й Ейтрі» (Свартгард): відкривається, щойно переможено Кованого стража Хелли — братів звільнено (WORLDS_4-7.md, п. 4)
const BROKK_FREED_BY = "svart_boss_hels_forged_guardian";
function isDistrictOpen(save, d) {
  if (!d.locked) return true;
  if (d.id === "center") return RPG.isCentralOpen(save);
  if (d.id === "trade") return true;   // з 1 рівня (v0.9.24); Торгова гільдія Скруджа — з TRADE_MIN_LEVEL (page-game-city.js)
  if (d.id === "north") return RPG.canPassNorth ? RPG.canPassNorth(save) : getClass(save.character.classId).tier > 1;   // професія, Селянин з 16 рівня або «Знак відреченого»
  if (d.id === "rest") return !!RPG.isCoalDone?.(save);
  if (d.id === "brokk") return !!rootSave(save).bossKills?.[BROKK_FREED_BY];   // братів звільнено — Кований страж Хелли переможений
  if (d.id === "palace") return !!RPG.p2PalaceOpen?.(rootSave(save));         // Палац королів — з 45 рівня (Ульф, prof2.js)
  return false;
}
function districtLockText(d) {
  if (d.id === "center") return `Варта не пускає до Мерії новачків. Повертайтеся з ${RPG.CENTRAL_MIN_LEVEL} рівня.`;
  if (d.id === "trade") return `Торговий район: Гільдія ремісників пускає героїв, що вже мають професію; Торгова гільдія — з ${TRADE_MIN_LEVEL} рівня.`;
  if (d.id === "north") return `Варта не пускає до брами слабких селян. Повертайтеся з ${RPG.NORTH_PEASANT_LEVEL || 16} рівня або з професією (квест «Шлях професії»).`;
  if (d.id === "rest") return "Спальний район відкривається після завдання Мерії «Збір вугілля» (Розпорядник Захар, Центральний район).";
  if (d.id === "brokk") return "Двері запечатані рунами Хелли. Брокк і Ейтрі в полоні в локації «Кузні Брокка й Ейтрі» — переможіть Кованого стража Хелли в данжі «Запечатане горно», і брати повернуться.";
  if (d.id === "palace") return `Варта Палацу королів пускає лише героїв від ${RPG.PROF2_LETTER_LEVEL || 45} рівня — до Ульфа Сто Клинків, Наставника другої професії.`;
  return "Закрито — відкриється згодом.";
}

// qty — скільки штук купити за раз
function buyItem(save, id, qty = 1) {
  const shop = currentShop(save);
  if (!shop) return { ok: false, reason: "Тут немає торговця." };
  if (!shop.includes(id) || (ITEMS[id]?.noShop && !shop.heart)) return { ok: false, reason: "Торговець цього не продає." };   // торговець серця локації — і здобич (hearts.js)
  qty = Math.floor(Number(qty));
  if (!(qty >= 1 && qty <= BUY_MAX)) return { ok: false, reason: `Вкажіть кількість від 1 до ${BUY_MAX}.` };
  const unit = RPG.shopSellPrice(id, save);
  const price = unit * qty;
  if (save.character.gold < price) return { ok: false, reason: `Не вистачає золота (потрібно ${price}).` };
  if (fitQty(save, id, qty) < qty) return { ok: false, reason: fullText(save, id, qty) };
  save.character.gold -= price;
  addItem(save, id, qty);
  return { ok: true, price, qty, unit };
}

// qty — скільки штук продати з цієї клітинки (за замовчуванням 1,
// більше ніж є — продається вся стопка)
function sellItem(save, invIndex, qty = 1) {
  if (!currentShop(save)) return { ok: false, reason: "Тут немає торговця." };
  const entry = save.inventory[invIndex];
  if (!entry) return { ok: false, reason: "Порожня клітинка." };
  if (ITEMS[entry.id]?.quest) return { ok: false, reason: "Квестові предмети торговець не купує." };
  if (ITEMS[entry.id]?.locked) return { ok: false, reason: `«${ITEMS[entry.id].name}» — предмет адміністратора, його не можна продати.` };
  if (isItemLocked(entry)) return { ok: false, reason: LOCKED_REASON };
  qty = Math.floor(Number(qty));
  if (!(qty >= 1)) return { ok: false, reason: "Вкажіть кількість від 1." };
  qty = Math.min(qty, entry.qty);
  const price = RPG.refSellPrice(entry, save) * qty;   // рідкісніша річ — дорожча; ранг торговця — дорожче
  entry.qty -= qty;
  if (entry.qty <= 0) save.inventory.splice(invIndex, 1);
  save.character.gold += price;
  if (atScrooge(save)) RPG.scroogeOnSell?.(save, price);   // доручення Скруджа: лічильник продажу
  return { ok: true, id: entry.id, qty, price, ref: entry };
}

// ---------- Оцінювач Торгової гільдії: розпізнати нерозпізнану річ (rarity.js → UNID) ----------
// Гордій Скельце сидить у Торговій гільдії (Дубова Застава, Торговий район) з 1 рівня; з ним знайомить Скрудж,
// коли герой показує йому нерозпізнану річ (save.story.appraiser). Плата — за тіром, у гільдію: іде в обидва лічильники
// доручення Скруджа (покупки й продаж) і в загальну суму save.story.appraiseSpent (на майбутні особливі завдання).
const UNID_REASON = "Річ не розпізнана: що вона вміє, невідомо. Покажіть її оцінювачу Торгової гільдії в Дубовій Заставі.";
function inTradeGuild(save) {
  return save.location?.map === "city" && RPG.whereIs?.(save)?.spot === "trade";
}
const hasUnid = save => (save.inventory || []).some(ref => RPG.isUnid(ref));
// Скрудж кличе оцінювача (один раз)
function meetAppraiser(save) {
  const st = rootSave(save).story ??= {};
  if (st.appraiser) return { ok: true, already: true };
  if (!hasUnid(save)) return { ok: false, reason: "Показувати нічого: нерозпізнаних речей в інвентарі немає." };
  st.appraiser = true;
  return { ok: true };
}
const appraiserMet = save => !!rootSave(save).story?.appraiser;
// ---------- Головний філіал Торгової гільдії (Свартгард, Будинки ремісників; v0.9.34, рішення користувача 2026-12-01) ----------
// Розпорядник Аудун Срібний Ключ веде зали за розкладом (справжній годинник пристрою, місцевий час):
//   торгові зали — 4 торговці, кожен за прилавком 3,5 години, далі наступний (коло — 14 годин); поки без товару;
//   зали оцінки — 3 оцінювачі, зміни по 8 годин (00:00, 08:00, 16:00); кожен розпізнає за свою ціну (mult × UNID.fee).
// Алхімічний станок філіалу — за плату за годину роботи (alchemy.js → ALCH_STATIONS.branch).
const BRANCH = {
  district: "artisans",
  merchants: ["br_grimma", "br_selviel", "br_hrodgar", "br_nar"], merchantShiftMs: 3.5 * 3600000,
  appraisers: ["br_eyvind", "br_torni", "br_essi"], appraiserShiftMs: 8 * 3600000
};
// Оцінювачі: mult — множник плати оцінювачу (UNID.fee за тіром), кругляк до 10 золота
const APPRAISERS = {
  gordiy:    { mult: 1 },
  br_eyvind: { mult: 1.5 },
  br_torni:  { mult: 1 },
  br_essi:   { mult: 0.8 }
};
const appraiseFee = (id, who = "gordiy") => Math.max(10, Math.round(RPG.identifyFee(id) * (APPRAISERS[who]?.mult ?? 1) / 10) * 10);
function inBranch(save) {
  return save.location?.map === "svartgard" && RPG.whereIs?.(save)?.spot === BRANCH.district;
}
// Хто зараз на зміні: { id, endsAt, next } — за місцевим часом пристрою
function branchShift(kind, now = Date.now()) {
  const list = kind === "appraiser" ? BRANCH.appraisers : BRANCH.merchants;
  const len = kind === "appraiser" ? BRANCH.appraiserShiftMs : BRANCH.merchantShiftMs;
  const off = new Date(now).getTimezoneOffset() * 60000;
  const n = Math.floor((now - off) / len);
  return { id: list[n % list.length], endsAt: (n + 1) * len + off, next: list[(n + 1) % list.length] };
}
// who — хто оцінює: "gordiy" (Дубова Застава, після знайомства через Скруджа) або оцінювач філіалу на зміні
function identifyItem(save, invIndex, who = "gordiy") {
  const root = rootSave(save);
  if (who === "gordiy") {
    if (!inTradeGuild(save)) return { ok: false, reason: "Оцінювач сидить у Торговій гільдії Дубової Застави." };
    if (!appraiserMet(save)) return { ok: false, reason: "Спершу покажіть нерозпізнану річ Скруджу." };
  } else {
    if (!APPRAISERS[who] || !inBranch(save)) return { ok: false, reason: "Цей оцінювач сидить у філіалі Торгової гільдії в Свартгарді." };
    if (branchShift("appraiser").id !== who) return { ok: false, reason: "Зміна цього оцінювача вже скінчилася." };
  }
  const ref = save.inventory[invIndex];
  if (!RPG.isUnid(ref)) return { ok: false, reason: "Ця річ уже розпізнана." };
  const fee = appraiseFee(ref.id, who);
  if (root.character.gold < fee) return { ok: false, reason: `Не вистачає золота: оцінка коштує ${fee}.` };
  root.character.gold -= fee;
  delete ref.unid;
  root.story ??= {};
  root.story.appraiseSpent = (root.story.appraiseSpent || 0) + fee;
  RPG.scroogeOnBuy?.(root, fee, "scrooge");   // плата йде в гільдію — і як покупка,
  RPG.scroogeOnSell?.(root, fee);             // і як продаж (рішення користувача 2026-11-30)
  return { ok: true, ref, fee };
}

// Чи герой зараз у Торговій гільдії Скруджа (Дубова Застава, Торговий район)
function atScrooge(save) {
  return save.location?.map === "city" && RPG.whereIs?.(save)?.spot === "trade" && save.character.level >= TRADE_MIN_LEVEL;
}

// Що з інвентаря піде в «Продати все»: усе з відкритим замком, крім квестових предметів, ключів, мішечків на пояс
// і предметів адміністратора
function sellAllCandidates(save) {
  const out = [];
  save.inventory.forEach((entry, index) => {
    const item = ITEMS[entry?.id];
    if (!item || item.quest || item.type === "quest" || item.pocket === "keys" || item.type === "pouch" || item.locked) return;
    if (isItemLocked(entry)) return;
    out.push({ entry, index, price: RPG.refSellPrice(entry, save) * (entry.qty || 1) });
  });
  return out;
}
// Продати все одним махом (торговець має бути поруч). Повертає { ok, count, kinds, gold } або { ok: false, reason }
function sellAll(save) {
  if (!currentShop(save)) return { ok: false, reason: "Тут немає торговця." };
  const list = sellAllCandidates(save);
  if (!list.length) return { ok: false, reason: "Нічого продати: усе в інвентарі під замком або не продається." };
  let gold = 0, count = 0, kinds = 0;
  for (const { index } of [...list].sort((a, b) => b.index - a.index)) {
    const entry = save.inventory[index];
    const r = sellItem(save, index, entry.qty || 1);
    if (r.ok) { gold += r.price; count += r.qty; kinds++; }
  }
  return { ok: true, gold, count, kinds };
}

// ---------- Нагорода за бій ----------

// «Спритні руки» (друга професія Розбійника, data/skills.js → steal): після перемоги з кожного переможеного ворога —
// шанс поцупити ще здобич: одну річ з нового кидка його здобичі (rollLoot), а якщо речей не випало — його золото.
// team — герої, що бились і вижили; шанс — найкращий серед них (у групі не складається).
// Повертає [{ ms, enemyId, loot: { gold, items } }] — лише вдалі кидки (порожній масив — нічого)
function sleightLoot(team, enemyIds) {
  let best = 0, who = null;
  for (const ms of team || []) {
    for (const [id, lvl] of Object.entries(ms?.character?.skills || {})) {
      const sk = RPG.SKILLS?.[id];
      if (!sk?.steal || lvl < 1) continue;
      const v = RPG.skillValue(sk.steal, lvl);
      if (v > best) { best = v; who = ms; }
    }
  }
  const out = [];
  if (!best) return out;
  for (const enemyId of enemyIds || []) {
    if (Math.random() * 100 >= best) continue;
    const l = RPG.rollLoot(enemyId);
    const loot = l.items.length ? { gold: 0, items: [{ ...RPG.pick(l.items) }] } : { gold: l.gold || 0, items: [] };
    if (loot.gold || loot.items.length) out.push({ ms: who, enemyId, loot });
  }
  return out;
}

// Для кожної речі луту: it.got — скільки підібрано, it.lost — скільки пропало (не було місця)
// it.filtered — речі, які викинув фільтр здобичі (rarity.js → lootFilter), вони не займають місця
function applyReward(save, exp, loot) {
  save.character.gold += loot?.gold || 0;
  const world = loot?.world || worldOfLoc(save.location?.map);   // світ бою — шанс нерозпізнаної речі (rarity.js → UNID)
  const loc = loot?.loc || save.location?.map;                   // локація бою — стихія речі (rarity.js → rollDropElement)
  for (const it of loot?.items || []) {
    if (RPG.hasRarity(it.id)) {
      // зброя/броня: рідкість кожної речі визначається окремо (з лічильником удачі)
      it.refs = [];
      it.filtered = [];
      const filterOn = RPG.lootFilterActive(save);
      for (let i = 0; i < it.qty; i++) {
        if (!filterOn && !invFree(save)) break;        // місця немає — решта пропадає
        // артефакт — завжди своєї рідкості, повз лічильник удачі й фільтр здобичі
        const fixedR = ITEMS[it.id]?.rarityFixed;
        if (fixedR) { if (invFree(save)) { const ref = RPG.rollUnid(RPG.makeItem(it.id, fixedR), world); save.inventory.push(ref); it.refs.push(ref); } continue; }
        let r = RPG.rollRarity(save);
        // удача групи (lootLuckUp; руна Даждьбог, «П'яний»): шанс підняти рідкість на крок (крім легендарної)
        if (loot.rarityUp && r !== "legendary" && Math.random() * 100 < loot.rarityUp) r = RPG.RARITY_ORDER[RPG.RARITY_ORDER.indexOf(r) + 1];
        if (filterOn && RPG.isFilteredOut(save, r)) { it.filtered.push(RPG.makeItem(it.id, r)); continue; }
        if (!invFree(save)) continue;                  // не викинута, але й не влізла — пропала
        const ref = RPG.rollDropElement(RPG.rollUnid(RPG.makeItem(it.id, r), world), loc);
        save.inventory.push(ref);
        it.refs.push(ref);
      }
      it.got = it.refs.length;
      it.lost = it.qty - it.got - it.filtered.length;
      continue;
    }
    const got = fitQty(save, it.id, it.qty);
    it.got = got;
    it.lost = it.qty - got;
    if (got) {
      addItem(save, it.id, got);
    }
  }
  return addExp(save, exp);   // масив нових рівнів
}

Object.assign(RPG, {
  BRANCH, APPRAISERS, appraiseFee, inBranch, branchShift,
  worldOfLoc, UNID_REASON, inTradeGuild, hasUnid, meetAppraiser, appraiserMet, identifyItem,
  autoPotion, AUTO_POTIONS, GODS_ORB, godsOrb, hasGodsOrb, grantGodsOrb, removeGodsOrb,
  ADMIN_SEAL, hasAdminSeal, grantAdminSeal, removeAdminSeal, adminSetLevel, adminSetClass, promoteClass,
  isItemLocked, lockedByDefault, toggleItemLock, LOCKED_REASON, sellAllCandidates, sellAll,
  RUNE_POUCH, runeCap, runeAmount, canGetRunePouch, grantRunePouch, migrateRunePouch, runePouchList, runeIds,
  EMBER, syncEmbers, tickEmbers, emberNextOut, altarOf, altarPut, altarTake, altarSlotPrice, altarBuySlot,
  ADMIN_ARMOR_SETS, adminWeaponTypes, adminGearIds, adminGiveGear, INV_SIZE, invFree, fitQty, invSize, BELT_SLOTS, POUCH_DROP, beltOf, beltBonus, putOnBelt, takeFromBelt, rollPouchDrop,
  TRADE_MIN_LEVEL, TRADE_PRICE_MULT, tradeStock, tradePrice, buyFromTrade, atScrooge, isDistrictOpen, districtLockText,
  HOUSES, HOUSE_NAME_MAX, houseOf, houseHere, buyHouse, enterHouse,
  SVART_TEMPLE, RESPAWN_PLACES, svartTempleBuilt, respawnAt, respawnPlace, placeAtRespawn, setRespawn, buildSvartTemple, enterSvartTemple,
  SVART_CHESTS, houseChestTypes, houseChestIds, houseCost, costShort, houseQuestState, askHouseQuest, buildQuestHouse, forgeHouses,
  FORGE_PRICE, FORGE_TOOLS, hasCraftAccess, forgeHouse, buildForge, buyForgeTool, forgeMissing, hasForgeBook, buyForgeBook, hasGodsBook, buyGodsBook,
  GUEST_PRICE, buildGuestRoom,
  WAREHOUSE_PRICE, CRAFT_CHESTS, CRAFT_CHEST_ALLOW_TEXT, parseCraftChest, chestAllows, chestsHere, buildWarehouse, buyCraftChest, sortToCraftChests,
  QUEUE_SIZE, queueRule, setQueueRule, queuePlan, queueRoleWhen, presetQueueRules, BUY_MAX, GRACE, graceCost, graceLeft, buyGrace, PERUN, grantPerun, perunLeft, perunActive, perunLifesteal, noviceGuard,
  HERO_LUCK, luckRerolls, groupLuck, lootLuckUp, DRUNK, drunkLeft, drunkActive, meadCost, buyMead, attrResetCost, attrResetPrice, investedAttrs, resetAttrs,
  REGEN_TICK_MS, HOME_REGEN_PCT, RESPAWN_HP_PCT, DEATH_EXP_MULT, ITEM_LOSS_CHANCE, maxItemLoss,
  createNewSave, calcStats, speedCap, clampHpMp, fullHeal, FEMALE_NAMES, heroGender, gw,
  regenPerTick, regenPerSecond, applyRegen, msToNextRegen,
  addExp, expHold, EXP_HOLD, levelCap, levelCapOpen, LEVEL_CAP_BASE, LEVEL_CAP_PROFESSION, LEVEL_CAP_SECOND, LEVEL_CAP_BOSS, LEVEL_CAP_SECOND_BOSS, removeExp, deathExpPenalty, DEATH_MAX_PCT, expProgress, applyDeath, markFallen, pray,
  HC_LIVES, livesOf, loseLife, DIFFICULTY, DIFF_CUSTOM, difficultyKey, difficultyCustom, difficultyOf, setDifficulty, tacticPure,
  TACTIC_SET_KEYS, heroTacticRole, heroTactic, setHeroTactic, setHeroRole, resetHeroTactic, tacticSetFor, setTacticUse, tacticNeedsSetup, confirmTactic, noteVictory, noteKills, noteExpedition, hardcoreScore, heroLevels, locLevel, locRankOf, SCORE,
  getClassChanges, changeClass, trimCarryPoints,
  rootSave, countInList, addToList, addRefToList, removeFromList, countItem, addItem, removeItem,
  isAtHome, moveToChest, takeFromChest,
  CHEST_DEFAULTS, CHEST_STORAGES, DEFAULT_CHEST, chestConf, chestStackMax, chestList, chestHere, chestPlaces, chestFree,
  canEquip, fixHands, offTypeOf, offHandProblem, canDualWield, dualWieldInfo, equipSlotFor, equipItem, unequipItem, previewEquip, useItem,
  currentShop, buyItem, sellItem, applyReward, sleightLoot
});
})(window.RPG);
