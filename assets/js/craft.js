// ============================================================
// craft.js — КУВАННЯ В КУЗНІ ВЛАСНОГО ДОМУ (план крафту, етап 7)
//
// Майстерність коваля — лише в головного героя (save.character.craft = { level, exp, cats }), а речі носить уся група.
// Загальна майстерність 1–30: шанс успіху росте з 10% на 1 рівні до 95% на 30-му (+2,93% за рівень) і частки рідкостей.
// Тіри вона НЕ відкриває — це робить майстерність виду (cats.weapon / armor / jewel, data/recipes.js → RECIPE_GROUPS):
// у кожного виду свій рівень 1–60, що росте від кування й розбору речей цього виду; максимум виду —
// рівень, на якому відкривається його найвищий наявний тір (тір 7 → 60).
// Невдача — річ виходить ЗЛАМАНОЮ (матеріали витрачено). Успіх — рідкість за таблицею RARITY_ANCHORS
// (опорні рівні 1, 5, 10, 15, 20, 25, 30, між ними — плавно). Числа — з «Небесна_кузня_крафт_v2.xlsx».
//
// Ковадло (v0.6.27): гравець обирає рецепт, кількість (1 / 5 / 10 / усі — craftBatch), рідкість кожного матеріалу (grades)
// і вручну кладе креслення-дублікати (+0,5% до легендарної за кожне, до 10 за кування).
// Якість матеріалів: середня рідкість витрачених стопок (звичайна 0, магічна 1, епічна 2, легендарна 3)
// переносить частину звичайних результатів у кращі рідкості; Небесна іскра (за бажанням) додає +10% до легендарної і згоряє.
// Кувати можна лише в домі з кузнею і всіма обов'язковими знаряддями, героєві з професією —
// або в Горні Сварога (Свартгард, Кузня Брокка й Ейтрі): там усі знаряддя є, а вогонь Сварога додає +5% до легендарної.
// Там же — гартування речей +1…+25 (temperItem; бонус до характеристик — rarity.js → TEMPER_*).
// Кузня Гільдії ремісників (v0.9.24, рішення користувача 2026-11-28): у Торговому районі Дубової Застави коваль Кузьма пускає
// кувати на своєму ковадлі — усі знаряддя на місці, як у власній кузні, але кожне кування коштує плату гільдії
// (GUILD_FORGE.fee за видом і тіром: зброя 250 … 50 000, броня 150 … 45 000, біжутерія 300 … 55 000 золота) і +5% кожного матеріалу понад рецепт (вгору, мінімум +5 шт.;
// для матеріалів, що падають лише з босів, — мінімум +1). Переплавка й розбір у гільдії — без плати.
// Комплекти професій (profSet: броня prof_* і зброя profw_*) Кузьма не кує — лише власна кузня або Горно Сварога (guildBans).
// Зачарування стихією (v0.9.54) — у кузні дому й у гільдії: золото + есенції стихії (ENCHANT, enchantItem).
// Знання коваля (craftknow.js, етап 7 плану бойових механік): вузли гілки виду — Тверда рука (+шанс успіху), Око майстра
// (частина звичайних спроб — у магічні й епічні), Ощадливість (шанс, що матеріали не витратяться), Друга пара рук (подвійний виріб).
// Викувана річ має позначку ref.mk = 1 — лише такі приймає Кузьма в замовлення; перший успішний виріб рецепта дає очко знань.
// Підключається ПІСЛЯ character.js, data/items.js, data/recipes.js, rarity.js.
// ============================================================

(function (RPG) {
  const MAX_LEVEL = 30;            // загальна майстерність (шанс успіху й рідкість)
  const CAT_MAX_LEVEL = 60;        // майстерність виду (Зброя / Броня / Ювелір) — відкриває тіри 1–7
  const MIN_CHANCE = 0.10, MAX_CHANCE = 0.95;
  // Досвід до наступного рівня: 10 × рівень² (1→2: 10, 9→10: 810, 29→30: 8 410; разом до 30 ≈ 85 550, до 60 ≈ 696 000).
  // Загальна майстерність зупиняється на 30 (addCraftExp), майстерність виду — на 60.
  const expToNext = lvl => lvl >= CAT_MAX_LEVEL ? Infinity : 10 * lvl * lvl;
  // Досвід за кування: тір 1…7 → 15 / 40 / 100 / 250 / 600 / 1400 / 3000; зламана — половина; переплавка — 1 за злиток
  const CRAFT_EXP = { 1: 15, 2: 40, 3: 100, 4: 250, 5: 600, 6: 1400, 7: 3000 };
  const SMELT_EXP = 1;
  // Опорні точки: частки магічних / епічних / легендарних речей від усіх спроб
  const RARITY_ANCHORS = [
    [1, 0, 0, 0], [5, 0.03, 0, 0], [10, 0.07, 0.01, 0], [15, 0.13, 0.04, 0],
    [20, 0.20, 0.08, 0.01], [25, 0.28, 0.11, 0.03], [30, 0.35, 0.17, 0.06]
  ];
  const GRADE_SCORE = { common: 0, magic: 1, epic: 2, legendary: 3 };
  const GRADE_ORDER = ["common", "magic", "epic", "legendary"];
  const SPARK_BONUS = 0.10;
  // Креслення-дублікати на ковадлі (рішення користувача 2026-11-21): +0,5% до легендарної за кожне, не більше 10 за одне кування.
  // Кладуться лише вручну; у серії кожне кування бере до 10 з покладених, доки вони є (30 на 5 речей → 10, 10, 10, 0, 0).
  const BLUEPRINT_LEGEND_BONUS = 0.005, BLUEPRINT_MAX = 10;
  // Скільки речей кувати за одне натискання: 1, 5, 10 або «усі» (на всі матеріали)
  const CRAFT_BATCH = [1, 5, 10, "all"];

  function craftState(save) {
    const ch = save.character;
    ch.craft ??= { level: 1, exp: 0 };
    ch.craft.cats ??= {};
    for (const g of RPG.RECIPE_GROUPS) ch.craft.cats[g.id] ??= { level: 1, exp: 0 };
    return ch.craft;
  }
  // ---------- Майстерність виду (Зброя / Броня / Ювелір) ----------
  function catState(save, cat) { return craftState(save).cats[cat] || null; }
  // Найвищий рівень виду: рівень, що відкриває найвищий наявний тір цього виду (не більше 60)
  function catMaxLevel(cat) {
    const g = RPG.RECIPE_GROUPS.find(x => x.id === cat);
    let tier = 1;
    for (const [id, r] of Object.entries(RPG.RECIPES)) if (g?.types.includes(RPG.ITEMS[id]?.type)) tier = Math.max(tier, r.tier);
    return Math.min(CAT_MAX_LEVEL, RPG.CRAFT_TIER_LEVEL[tier] || CAT_MAX_LEVEL);
  }
  // Найвищий тір, відкритий рівнем виду
  function catOpenTier(level) {
    let t = 1;
    for (const [tier, lvl] of Object.entries(RPG.CRAFT_TIER_LEVEL)) if (level >= lvl) t = Math.max(t, Number(tier));
    return t;
  }
  function addCatExp(save, cat, amount) {
    const st = catState(save, cat), max = catMaxLevel(cat), ups = [];
    if (!st || st.level >= max) { if (st) st.exp = 0; return ups; }
    st.exp += Math.max(0, Math.floor(amount));
    while (st.level < max && st.exp >= expToNext(st.level)) {
      st.exp -= expToNext(st.level);
      st.level++;
      ups.push(st.level);
    }
    if (st.level >= max) st.exp = 0;
    return ups;
  }
  function baseChance(level) {
    return Math.min(MAX_CHANCE, MIN_CHANCE + (level - 1) * (MAX_CHANCE - MIN_CHANCE) / (MAX_LEVEL - 1));
  }
  // Бонус знарядь (залізне ковадло) — у частках
  function toolBonus(house) {
    let b = 0;
    for (const [id, t] of Object.entries(RPG.FORGE_TOOLS)) if (t.bonus && house?.forge?.tools?.[id]) b += t.bonus / 100;
    return b;
  }
  // cat — вид ремесла рецепта: + «Тверда рука» його гілки знань (craftknow.js)
  function successChance(save, house, cat = null) {
    return Math.min(MAX_CHANCE, baseChance(craftState(save).level) + toolBonus(house) + (cat ? RPG.knowBonus?.(save, "forge", cat, "sure") || 0 : 0));
  }
  // «Око майстра»: частка e усіх спроб переходить зі звичайних у магічні (2/3) й епічні (1/3); легендарних не додає
  function applyEye(tab, e) {
    if (!(e > 0)) return tab;
    const t = { ...tab }, a = Math.min(t.common, e);
    t.common -= a; t.magic += a * 2 / 3; t.epic += a / 3;
    return t;
  }
  // Частки рідкостей для рівня (без бонусів якості): { broken, common, magic, epic, legendary }
  function rarityTable(level, success) {
    let i = 0;
    while (i < RARITY_ANCHORS.length - 1 && RARITY_ANCHORS[i + 1][0] <= level) i++;
    const lo = RARITY_ANCHORS[i], hi = RARITY_ANCHORS[Math.min(i + 1, RARITY_ANCHORS.length - 1)];
    const t = hi[0] === lo[0] ? 0 : (level - lo[0]) / (hi[0] - lo[0]);
    const lerp = k => lo[k] + (hi[k] - lo[k]) * t;
    const magic = lerp(1), epic = lerp(2), legendary = lerp(3);
    // базова таблиця розрахована на базовий шанс — частки рідкостей масштабуємо до фактичного успіху
    const scale = success / Math.max(0.0001, baseChance(level));
    const out = { magic: magic * scale, epic: epic * scale, legendary: legendary * scale };
    out.common = Math.max(0, success - out.magic - out.epic - out.legendary);
    out.broken = 1 - success;
    return out;
  }
  // Зсув за якістю матеріалів (q — середній бал 0..3) та Небесною іскрою
  // Якість переносить частину ЗВИЧАЙНИХ результатів у кращі рідкості (на низькій майстерності ефект малий):
  // за кожен бал якості — 15% звичайних у магічні, 8% у епічні, 2% у легендарні (при q = 3 — разом 75%).
  // Небесна іскра — ще до +10% (від усіх спроб) до легендарної, але не більше 60% звичайних, що лишились.
  function applyQuality(tab, q, spark, svarog = false, blueprints = 0) {
    const t = { ...tab };
    const base = t.common;
    const move = (to, amount) => { const a = Math.max(0, Math.min(t.common, amount)); t.common -= a; t[to] += a; };
    move("magic", base * 0.15 * q);
    move("epic", base * 0.08 * q);
    move("legendary", base * 0.02 * q);
    if (spark) move("legendary", Math.min(SPARK_BONUS, t.common * 0.6));
    if (svarog) move("legendary", Math.min(SVAROG.legendBonus, t.common * 0.6));   // вогонь Сварога
    if (blueprints > 0) move("legendary", Math.min(blueprints, BLUEPRINT_MAX) * BLUEPRINT_LEGEND_BONUS);   // креслення-дублікати на ковадлі
    return t;
  }

  // ---------- Горно Сварога (рішення користувача 2026-11-17) ----------
  // Стоїть у Небесній кузні, яку Брокк і Ейтрі стережуть для Сварога (Свартгард → район «brokk»).
  // Розпалюється ПЕРШОЮ Жариною Небесного горна — назавжди (save.svarogLit). Три дії: кування, Рунне горно, гартування.
  const SVAROG = { city: "svartgard", district: "brokk", legendBonus: 0.05 };
  function atSvarogForge(save) { return save?.location?.map === SVAROG.city && save?.location?.district === SVAROG.district; }
  function svarogLit(save) { return !!RPG.rootSave(save)?.svarogLit; }
  function lightSvarog(save) {
    const root = RPG.rootSave(save);
    if (root.svarogLit) return { ok: false, reason: "Горно Сварога вже горить." };
    if (!atSvarogForge(save)) return { ok: false, reason: "Горно Сварога — у Небесній кузні Свартгарда." };
    if (RPG.countItem(root, "heavenly_ember") < 1) return { ok: false, reason: "Потрібна Жарина Небесного горна — її лишає зброя Темної душі." };
    RPG.removeItem(root, "heavenly_ember", 1);
    root.svarogLit = Date.now();
    return { ok: true };
  }
  // ---------- Кузня Гільдії ремісників (Дубова Застава → Торговий район) ----------
  const GUILD_FORGE = { city: "city", district: "trade", fee: {
    // вид рецепта (data/recipes.js → RECIPE_GROUPS; щити й друга рука — зброя) → плата за тір 1…7
    weapon: [250, 500, 1000, 2700, 7000, 19000, 50000],
    armor:  [150, 350, 750, 2000, 6000, 16000, 45000],
    jewel:  [300, 600, 1300, 3300, 8500, 21500, 55000] },
    extraPct: 0.05, extraMin: 5, extraMinBoss: 1 };
  function atGuildForge(save) { return save?.location?.map === GUILD_FORGE.city && save?.location?.district === GUILD_FORGE.district; }
  function guildFee(tier, cat) { const t = Math.max(1, Math.min(7, Math.floor(tier) || 1)); return (GUILD_FORGE.fee[cat] || GUILD_FORGE.fee.weapon)[t - 1]; }
  // Чи заборонено кувати рецепт у гільдії: комплекти професій — лише вдома або в Горні Сварога
  const guildBans = (save, itemId) => atGuildForge(save) && !!RPG.ITEMS[itemId]?.profSet;
  // Матеріал «з босів»: падає лише з босів і не добувається інакше (шахти й лісопилки, переплавка, крамниця Скруджа)
  let bossMats = null;
  function isBossMaterial(id) {
    if (!bossMats) {
      const by = {}, other = new Set(Object.keys(RPG.SMELT || {}));
      for (const e of Object.values(RPG.ENEMIES || {})) for (const l of e.loot || []) { const s = (by[l.id] ??= { b: 0, n: 0 }); if (e.boss) s.b++; else s.n++; }
      for (const l of Object.values(RPG.LOCATIONS || {})) for (const y of l.yields || []) other.add(y);
      for (const x of RPG.tradeStock?.() || []) other.add(x);
      bossMats = new Set(Object.keys(by).filter(k => by[k].b && !by[k].n && !other.has(k)));
    }
    return bossMats.has(id);
  }
  // Скільки матеріалу понад рецепт бере гільдія: +5% угору, мінімум +5 (з босів — мінімум +1)
  function guildExtra(baseId, qty) {
    return Math.max(isBossMaterial(baseId) ? GUILD_FORGE.extraMinBoss : GUILD_FORGE.extraMin, Math.ceil(qty * GUILD_FORGE.extraPct));
  }
  // Матеріали рецепта тут і зараз: у гільдії — з доплатою, деінде — як у рецепті
  function craftMats(save, itemId) {
    const recipe = RPG.RECIPES[itemId];
    if (!recipe) return [];
    return atGuildForge(save) ? recipe.mats.map(([id, q]) => [id, q + guildExtra(id, q)]) : recipe.mats;
  }
  // Плата за одне кування тут (0 — не в гільдії)
  // Жало Королеви для Кузьми (commissions.js): одне кування в гільдії без плати
  function craftFee(save, itemId) { return atGuildForge(save) && !(RPG.commFreeLeft?.(save, "forge") > 0) ? guildFee(RPG.RECIPES[itemId]?.tier || 1, RPG.recipeGroupOf(itemId)) : 0; }

  // «Дім» для кування в Горні Сварога і в Гільдії ремісників: усі знаряддя на місці
  let svarogHouse = null, guildHouse = null;
  const allTools = () => Object.fromEntries(Object.keys(RPG.FORGE_TOOLS).map(id => [id, true]));
  function craftHouse(save) {
    if (atSvarogForge(save) && svarogLit(save)) {
      svarogHouse ??= { svarog: true, name: "Горно Сварога", forge: { tools: allTools() } };
      return svarogHouse;
    }
    if (atGuildForge(save)) {
      guildHouse ??= { guild: true, name: "Кузня Гільдії ремісників", forge: { tools: allTools() } };
      return guildHouse;
    }
    return RPG.houseHere(save);
  }

  // ---------- Зачарування стихією (стихії, етап 3 — v0.9.54; рішення користувача 2026-12-09) ----------
  // Де: кузня власного дому (будь-якого, де збудовано кузню) і Кузня Гільдії ремісників (Торговий район Дубової Застави).
  // Професія, книга й знаряддя не потрібні — лише гроші й есенції. Що: зброя, щит або річ броні (rarity.js → canHaveElement),
  // розпізнана й не зламана; з інвентаря головного героя або вдягнена на героях групи (крім тих, хто в експедиції).
  // Поле стихії одне (ref.el): порожнє — заповнюється, зайняте іншою стихією — перезаписується (стара зникає).
  // Ціна за тіром речі 1…7: золото ENCHANT.gold і есенції обраної стихії ENCHANT.essences (data/items.js → ess_*;
  // беруться з інвентаря і скринь для матеріалів цього дому). Однакова в домі й у гільдії.
  const ENCHANT = { gold: [100, 250, 500, 1000, 2500, 5000, 10000], essences: [2, 2, 3, 3, 4, 4, 5] };
  // Розбір речі зі стихією повертає ще й есенції її стихії — за рідкістю речі
  const ESSENCE_SALVAGE = { broken: 1, common: 1, magic: 1, epic: 2, legendary: 3 };
  const essenceOf = el => (RPG.ELEMENTS?.[el] ? "ess_" + el : null);
  function enchantPlace(save) {
    if (atGuildForge(save)) return { ok: true, guild: true };
    const h = RPG.houseHere?.(save);
    if (h?.forge) return { ok: true, house: h };
    return { ok: false, reason: "Зачаровують у кузні власного дому або в Кузні Гільдії ремісників (Торговий район Дубової Застави)." };
  }
  const enchantable = ref => !!ref && typeof ref === "object" && RPG.canHaveElement(ref.id) && !RPG.isUnid(ref) && RPG.rarityOf(ref) !== "broken";
  function enchantCost(ref) {
    const t = Math.max(1, Math.min(7, Math.floor(RPG.ITEMS[RPG.refId(ref)]?.tier || 1)));
    return { tier: t, gold: ENCHANT.gold[t - 1], essences: ENCHANT.essences[t - 1] };
  }
  // Речі, які можна зачарувати: [{ ref, inv }] — з інвентаря (inv — індекс), [{ ref, member, slot }] — вдягнені (member — номер героя)
  function enchantTargets(save) {
    const root = RPG.rootSave(save), out = [];
    (root.inventory || []).forEach((ref, inv) => { if (enchantable(ref)) out.push({ ref, inv }); });
    RPG.partyMembers(root).forEach((ms, member) => {
      if (RPG.isAway?.(ms)) return;
      for (const [slot, ref] of Object.entries(ms.equipment || {})) if (enchantable(ref)) out.push({ ref, member, slot });
    });
    return out;
  }
  function enchantRef(save, target) {
    const root = RPG.rootSave(save);
    if (!target) return null;
    if (Number.isInteger(target.inv)) return root.inventory?.[target.inv] || null;
    const ms = RPG.partyMembers(root)[target.member];
    return ms && !RPG.isAway?.(ms) ? ms.equipment?.[target.slot] || null : null;
  }
  // Чи можна зачарувати річ стихією el тут і зараз: { ok, reason, ref, cost, ess, have, from }
  function enchantInfo(save, target, el) {
    const ref = enchantRef(save, target);
    if (!enchantable(ref)) return { ok: false, reason: "Цю річ не зачарувати: лише розпізнані зброя, щити й броня, не зламані." };
    const ess = essenceOf(el);
    if (!ess) return { ok: false, reason: "Невідома стихія.", ref };
    const place = enchantPlace(save), cost = enchantCost(ref), have = countMat(save, ess), from = ref.el || null;
    let reason = "";
    if (!place.ok) reason = place.reason;
    else if (from === el) reason = "Річ уже має цю стихію.";
    else if (RPG.rootSave(save).character.gold < cost.gold) reason = "Не вистачає золота.";
    else if (have < cost.essences) reason = `Бракує есенцій: треба ${cost.essences}, є ${have}.`;
    return { ok: !reason, reason, ref, cost, ess, have, from };
  }
  // Зачарувати: { ok, ref, from, to, cost, ess, name } або { ok: false, reason }
  function enchantItem(save, target, el) {
    const info = enchantInfo(save, target, el);
    if (!info.ok) return { ok: false, reason: info.reason };
    const { ref, cost, ess, from } = info;
    RPG.rootSave(save).character.gold -= cost.gold;
    takeMat(save, ess, cost.essences);
    ref.el = el;
    return { ok: true, ref, from, to: el, cost, ess, name: RPG.itemFullName(ref) };
  }

  // ---------- Гартування: +1…+25, невдача знищує річ (v0.9.24; до того — +1…+10) ----------
  // Шанс успіху на рівень +1…+25; ціна спроби — золото 10 000 + 500 × рівень героя × тір речі × рівень гартування
  // і Небесні іскри — стільки, на який рівень гартується річ. На +4, +8, +12, +16, +20, +24 віха влучає в одну випадкову
  // позицію характеристик речі (слот 1…9; v0.9.30) і посилює лише її: разом за 1 / 2 / 3 / 4 влучання в ту саму позицію —
  // +50% / +100% / +200% / +400% до її основи (rarity.js → TEMPER_MILESTONE_PCT, hitMilestone); після 4-го влучання ця
  // позиція більше не розігрується. Та сама характеристика в іншому слоті — окрема позиція.
  // Шанси: +1…+8 — 99%, +9…+12 — 90%, +13…+16 — 80%, +17…+20 — 70%, +21…+24 — 60%, +25 — лише 5% (найважчий крок).
  const TEMPER_CHANCE = [...Array(8).fill(0.99), ...Array(4).fill(0.9), ...Array(4).fill(0.8), ...Array(4).fill(0.7), ...Array(4).fill(0.6), 0.05];
  const TEMPER_GOLD = { base: 10000, per: 500 };
  function temperCost(save, ref) {
    const to = RPG.temperLevel(ref) + 1;
    const tier = RPG.ITEMS[RPG.refId(ref)]?.tier || 1;
    const lvl = RPG.rootSave(save).character.level || 1;
    if (RPG.commFreeLeft?.(save, "temper") > 0) return { to, gold: 0, sparks: 0, free: true, chance: TEMPER_CHANCE[to - 1] ?? 0 };   // перстень Андварі для Брокка
    return { to, gold: TEMPER_GOLD.base + TEMPER_GOLD.per * lvl * tier * to, sparks: to, chance: TEMPER_CHANCE[to - 1] ?? 0 };
  }
  // Стан речі в інвентарі для гартування: { ref, up, max, cost, can, reason } або null (річ не гартується)
  function temperInfo(save, index) {
    const ref = save.inventory?.[index];
    if (!ref || typeof ref !== "object" || !RPG.canTemper(ref.id) || RPG.isUnid(ref)) return null;   // нерозпізнану — не гартують
    const up = RPG.temperLevel(ref), max = up >= RPG.TEMPER_MAX;
    const cost = max ? null : temperCost(save, ref);
    let reason = "";
    if (!atSvarogForge(save) || !svarogLit(save)) reason = "Гартують лише в розпаленому Горні Сварога.";
    else if (max) reason = `Річ уже загартована до +${RPG.TEMPER_MAX}.`;
    else if (RPG.rootSave(save).character.gold < cost.gold) reason = "Не вистачає золота.";
    else if (countMat(save, "heavenly_spark") < cost.sparks) reason = "Не вистачає Небесних іскор.";
    return { ref, up, max, cost, can: !reason, reason };
  }
  // Гартувати річ з інвентаря. rng — для тестів. Успіх: { ok, success: true, ref, up, boost }; невдача: { ok, success: false, name }
  function temperItem(save, index, rng = Math.random) {
    const info = temperInfo(save, index);
    if (!info) return { ok: false, reason: "Цю річ не загартувати: лише зброя, щити, броня й прикраси." };
    if (!info.can) return { ok: false, reason: info.reason };
    const { ref, cost } = info;
    RPG.rootSave(save).character.gold -= cost.gold;
    if (cost.sparks) takeMat(save, "heavenly_spark", cost.sparks);
    if (cost.free) RPG.commUseFree?.(save, "temper");
    if (rng() >= cost.chance) {
      const name = RPG.itemFullName(ref);
      save.inventory.splice(index, 1);
      return { ok: true, success: false, name, cost };
    }
    ref.up = cost.to;
    // Віха: влучання в одну позицію (речі зі слотами — rarity.js → hitMilestone) чи характеристику (старі речі)
    const hit = RPG.TEMPER_MILESTONES.includes(cost.to) ? RPG.hitMilestone(ref, rng) : null;
    return { ok: true, success: true, ref, up: cost.to, boost: hit?.key || null, boostPos: hit?.pos ?? null,
      boostN: hit?.n || 0, boostPct: hit ? RPG.temperMilestonePct(hit.n) : 0, cost };
  }

  // ---------- Матеріали для кузні: інвентар + скрині для матеріалів складу цього дому ----------
  // Кування й переплавка беруть матеріали і з інвентаря, і зі скринь для матеріалів (спершу зі скринь).
  // Розбір — ні: річ для розбору має лежати в інвентарі, повернуті матеріали йдуть в інвентар.
  function matChests(save) {
    return (RPG.chestsHere?.(save) || []).filter(id => RPG.parseCraftChest(id)?.type === "mat");
  }
  function countMat(save, id) {
    return RPG.countItem(save, id) + matChests(save).reduce((n, sid) => n + RPG.countInList(RPG.chestList(save, sid), id), 0);
  }
  function takeMat(save, id, qty) {
    if (countMat(save, id) < qty) return false;
    for (const sid of matChests(save)) {
      const list = RPG.chestList(save, sid);
      const take = Math.min(qty, RPG.countInList(list, id));
      if (take > 0) { RPG.removeFromList(list, id, take); qty -= take; }
      if (!qty) return true;
    }
    return RPG.removeItem(save, id, qty);
  }
  // Скільки штук влізе: в інвентар, а що не влізло — у скрині для матеріалів
  function matRoom(save, id, qty) {
    let room = RPG.fitQty(save, id, qty);
    for (const sid of matChests(save)) {
      if (room >= qty) break;
      const max = RPG.chestStackMax(id, sid);
      let r = RPG.chestFree(save, sid) * max;
      for (const e of RPG.chestList(save, sid)) if (e.id === id && !e.r && e.qty < max) r += max - e.qty;
      room += r;
    }
    return Math.min(qty, room);
  }
  function putMat(save, id, qty) {
    const inv = RPG.fitQty(save, id, qty);
    if (inv) RPG.addItem(save, id, inv);
    let left = qty - inv;
    for (const sid of matChests(save)) {
      if (!left) break;
      const max = RPG.chestStackMax(id, sid);
      let r = RPG.chestFree(save, sid) * max;
      for (const e of RPG.chestList(save, sid)) if (e.id === id && !e.r && e.qty < max) r += max - e.qty;
      const k = Math.min(left, r);
      if (k) { RPG.addToList(RPG.chestList(save, sid), id, k, x => RPG.chestStackMax(x, sid)); left -= k; }
    }
    return qty - left;
  }

  // Скільки є матеріалу (усіх рідкостей) в інвентарі і скринях для матеріалів
  function haveMaterial(save, baseId) {
    return GRADE_ORDER.reduce((n, g) => n + countMat(save, RPG.materialOfGrade(baseId, g)), 0);
  }
  // План витрати: які стопки брати. preferRare — спершу рідкісніші, інакше спершу звичайні
  // grades — { [базовий id]: рідкість } — гравець сам поклав на ковадло стопки цієї рідкості (лише вони й беруться)
  function pickMaterials(save, mats, mult = 1, preferRare = false, grades = null) {
    const order = preferRare ? [...GRADE_ORDER].reverse() : GRADE_ORDER;
    const plan = [];
    let score = 0, units = 0;
    for (const [baseId, qty] of mats) {
      let left = qty * mult;
      const fixed = grades?.[baseId];
      for (const g of fixed && GRADE_ORDER.includes(fixed) ? [fixed] : order) {
        const id = RPG.materialOfGrade(baseId, g);
        if (g !== "common" && id === baseId) continue;
        const take = Math.min(left, countMat(save, id));
        if (take > 0) { plan.push([id, take]); score += GRADE_SCORE[g] * take; units += take; left -= take; }
        if (!left) break;
      }
      if (left > 0) return null;
    }
    return { plan, quality: units ? score / units : 0 };
  }

  // Перевірка, чи можна кувати тут і зараз. Повертає { ok, reason, house }
  function forgeReady(save, toolsNeeded = []) {
    if (!RPG.hasCraftAccess(save)) return { ok: false, reason: "Кувати можна, коли головний герой має професію." };
    if (!RPG.hasForgeBook(save)) return { ok: false, reason: "Спершу придбайте в коваля Кузьми книгу «Небесна кузня. Настанова» — першу науку коваля." };
    const house = craftHouse(save);
    if (!house) return { ok: false, reason: "Кувати можна у власному домі з кузнею, у Гільдії ремісників (Торговий район) або в Горні Сварога." };
    if (!house.forge) return { ok: false, reason: "Спершу збудуйте кузню при домі." };
    const miss = RPG.forgeMissing(house);
    if (miss.length) return { ok: false, reason: `Бракує знарядь: ${miss.map(id => RPG.FORGE_TOOLS[id].name.toLowerCase()).join(", ")}.`, house };
    const extra = toolsNeeded.filter(id => !house.forge.tools[id]);
    if (extra.length) return { ok: false, reason: `Для цього потрібно: ${extra.map(id => RPG.FORGE_TOOLS[id].name.toLowerCase()).join(", ")}.`, house };
    return { ok: true, house };
  }

  // Стан рецепта для показу: { recipe, level, tierLevel, levelOk, tools: [{id, have}], mats: [{id, need, have}], canCraft, reason }
  function recipeInfo(save, itemId) {
    const recipe = RPG.RECIPES[itemId];
    if (!recipe) return null;
    const cat = RPG.recipeGroupOf(itemId);
    const st = catState(save, cat) || { level: 1 };
    const g = RPG.RECIPE_GROUPS.find(x => x.id === cat);
    const house = craftHouse(save);
    const tierLevel = recipe.catLevel || RPG.CRAFT_TIER_LEVEL[recipe.tier];
    const mats = craftMats(save, itemId).map(([id, need]) => ({ id, need, have: haveMaterial(save, id) }));
    const fee = craftFee(save, itemId);
    const tools = recipe.tools.map(id => ({ id, have: !!house?.forge?.tools?.[id] }));
    const ready = forgeReady(save, recipe.tools);
    const open = RPG.craftTierOpen ? RPG.craftTierOpen(save, recipe.tier) : { ok: true };
    let reason = "";
    const known = RPG.knowsRecipe ? RPG.knowsRecipe(save, itemId) : true;   // рецепт комплекту професії — лише за кресленням
    if (!known) { const def = RPG.tierBlueprintDef?.(itemId); reason = def ? `Потрібне креслення — падає ${def.where}.` : `Потрібне креслення — падає з боса «${RPG.blueprintSource(itemId)}».`; }
    else if (guildBans(save, itemId)) reason = "Комплекти професій Кузьма не кує — лише у власній кузні або в Горні Сварога.";
    else if (!open.ok) reason = open.reason;
    else if (st.level < tierLevel) reason = `Потрібен рівень «${g?.name || "майстерності"}» ${tierLevel}.`;
    else if (!ready.ok) reason = ready.reason;
    else if (mats.some(m => m.have < m.need)) reason = fee ? "Бракує матеріалів (з доплатою гільдії)." : "Бракує матеріалів.";
    else if (fee && RPG.rootSave(save).character.gold < fee) reason = `Не вистачає золота на плату гільдії (${fee}).`;
    else if (!RPG.invFree(save)) reason = "Інвентар повний.";
    // bagFull — усе є, бракує лише місця в інвентарі (ковадло показує рецепт, а натискання — повідомлення «Інвентар повний»)
    return { recipe, cat, tierLevel, levelOk: st.level >= tierLevel, tierOpen: open.ok, known, mats, tools, fee, canCraft: !reason, reason, bagFull: reason === "Інвентар повний." };
  }

  function addCraftExp(save, amount) {
    const st = craftState(save);
    const ups = [];
    if (st.level >= MAX_LEVEL) return ups;
    st.exp += Math.max(0, Math.floor(amount));
    while (st.level < MAX_LEVEL && st.exp >= expToNext(st.level)) {
      st.exp -= expToNext(st.level);
      st.level++;
      ups.push(st.level);
    }
    if (st.level >= MAX_LEVEL) st.exp = 0;
    return ups;
  }

  function rollFrom(tab) {
    let x = Math.random();
    for (const r of ["legendary", "epic", "magic", "common", "broken"]) {
      if (x < tab[r]) return r;
      x -= tab[r];
    }
    return "common";
  }

  // Шанси для показу перед куванням (з урахуванням вибраних матеріалів та іскри)
  function craftOdds(save, itemId, opts = {}) {
    const recipe = RPG.RECIPES[itemId];
    const house = craftHouse(save), cat = RPG.recipeGroupOf(itemId);
    const success = successChance(save, house, cat);
    const pick = recipe ? pickMaterials(save, craftMats(save, itemId), 1, !!opts.preferRare, opts.grades) : null;
    const spark = !!opts.spark && countMat(save, "heavenly_spark") > 0;
    return applyEye(applyQuality(rarityTable(craftState(save).level, success), pick?.quality ?? gradesQuality(recipe, opts.grades), spark, !!house?.svarog,
      Math.min(BLUEPRINT_MAX, Math.max(0, Math.floor(opts.blueprints || 0)))), RPG.knowBonus?.(save, "forge", cat, "eye") || 0);
  }

  // Якість, якщо матеріалів вибраної рідкості поки не вистачає (для показу шансів)
  function gradesQuality(recipe, grades) {
    if (!recipe || !grades) return 0;
    let score = 0, units = 0;
    for (const [baseId, qty] of recipe.mats) { score += (GRADE_SCORE[grades[baseId]] || 0) * qty; units += qty; }
    return units ? score / units : 0;
  }
  // Креслення-дублікат для рецепта: { id, have } або null (рецепт без креслення)
  function blueprintSlot(save, itemId) {
    const id = RPG.blueprintOf?.(itemId);
    return id ? { id, have: countMat(save, id) } : null;
  }

  // Кувати річ. opts: { preferRare, spark, grades: { базовий id: рідкість }, blueprints: 0–10, rng — для тестів (Ощадливість, Друга пара рук) }.
  // Повертає { ok, reason } або { ok, ref, rarity, exp, levelUps, blueprints, saved, twin, know }
  function craftItem(save, itemId, opts = {}) {
    const info = recipeInfo(save, itemId);
    if (!info) return { ok: false, reason: "Такого рецепта немає." };
    if (!info.canCraft) return { ok: false, reason: info.reason, full: !RPG.invFree(save) };
    const pick = pickMaterials(save, craftMats(save, itemId), 1, !!opts.preferRare, opts.grades);
    if (!pick) return { ok: false, reason: opts.grades ? "Бракує матеріалів вибраної рідкості." : "Бракує матеріалів." };
    const spark = !!opts.spark && countMat(save, "heavenly_spark") > 0;
    const slot = blueprintSlot(save, itemId);
    const bps = slot ? Math.min(BLUEPRINT_MAX, slot.have, Math.max(0, Math.floor(opts.blueprints || 0))) : 0;
    const tab = craftOdds(save, itemId, { ...opts, blueprints: bps });
    const rng = opts.rng || Math.random;
    // «Ощадливість» гілки виду (craftknow.js): з шансом матеріали рецепта не витрачаються (плата, іскра й креслення — так)
    const saved = rng() < (RPG.knowBonus?.(save, "forge", info.cat, "thrift") || 0);
    if (!saved) for (const [id, qty] of pick.plan) takeMat(save, id, qty);
    if (info.fee) RPG.rootSave(save).character.gold -= info.fee;   // плата Гільдії ремісників
    else if (atGuildForge(save)) RPG.commUseFree?.(save, "forge");   // безплатне кування (commissions.js)
    if (spark) takeMat(save, "heavenly_spark", 1);
    if (bps) takeMat(save, slot.id, bps);
    const rarity = rollFrom(tab);
    const ref = RPG.makeItem(itemId, rarity);
    if (typeof ref === "object") ref.mk = 1;       // викувано героєм — для замовлень Кузьми (craftknow.js)
    save.inventory.push(ref);
    // «Друга пара рук»: друга річ того ж рецепта, рідкість — окремим кидком (зламана стає звичайною); лише якщо є місце
    let twin = null;
    if (rarity !== "broken" && rng() < (RPG.knowBonus?.(save, "forge", info.cat, "twin") || 0) && RPG.invFree(save)) {
      const r2 = rollFrom(tab);
      twin = RPG.makeItem(itemId, r2 === "broken" ? "common" : r2);
      if (typeof twin === "object") twin.mk = 1;
      save.inventory.push(twin);
    }
    // перший успішний виріб рецепта — очко знань коваля
    const know = rarity !== "broken" ? RPG.knowFirst?.(save, "forge", itemId) || 0 : 0;
    const exp = Math.round(CRAFT_EXP[info.recipe.tier] * (rarity === "broken" ? 0.5 : 1));
    const levelUps = addCraftExp(save, exp);
    const catUps = addCatExp(save, info.cat, exp);
    return { ok: true, ref, rarity, exp, levelUps, cat: info.cat, catUps, spark, blueprints: bps, fee: info.fee || 0, saved, twin, know };
  }

  // Скільки речей вистачить матеріалів (з вибраною рідкістю)
  function craftMaxCount(save, itemId, opts = {}) {
    const recipe = RPG.RECIPES[itemId];
    if (!recipe || guildBans(save, itemId)) return 0;
    let n = Infinity;
    const fee = craftFee(save, itemId);
    if (fee) n = Math.floor(RPG.rootSave(save).character.gold / fee);
    for (const [baseId, qty] of craftMats(save, itemId)) {
      const g = opts.grades?.[baseId];
      const have = g && GRADE_ORDER.includes(g) ? countMat(save, RPG.materialOfGrade(baseId, g)) : haveMaterial(save, baseId);
      n = Math.min(n, Math.floor(have / qty));
    }
    return Number.isFinite(n) ? n : 0;
  }
  // Серія кувань за одне натискання. count — 1, 5, 10 або "all" (на всі матеріали).
  // opts.blueprints — скільки креслень-дублікатів покладено (кожне кування бере до 10, доки є).
  // Зупиняється, коли бракує матеріалів або місця в інвентарі (stop: "full").
  // Повертає { ok, made: [результати craftItem], stop, reason, exp, levelUps, catUps, blueprints, sparks, know, saved, twins }
  function craftBatch(save, itemId, count = 1, opts = {}) {
    const all = count === "all";
    const want = all ? 999 : Math.max(1, Math.floor(count) || 1);
    let bpLeft = Math.max(0, Math.floor(opts.blueprints || 0));
    const made = [], levelUps = [], catUps = [];
    let exp = 0, blueprints = 0, sparks = 0, fee = 0, know = 0, saved = 0, twins = 0, stop = null, reason = "";
    while (made.length < want) {
      if (!RPG.invFree(save)) { stop = "full"; reason = "Інвентар повний — кування зупинено."; break; }
      const r = craftItem(save, itemId, { ...opts, blueprints: Math.min(BLUEPRINT_MAX, bpLeft) });
      if (!r.ok) { stop = r.full ? "full" : "mats"; reason = r.full ? "Інвентар повний — кування зупинено." : r.reason; break; }
      made.push(r);
      bpLeft -= r.blueprints; blueprints += r.blueprints; fee += r.fee || 0;
      if (r.spark) sparks++;
      know += r.know || 0; if (r.saved) saved++; if (r.twin) twins++;
      exp += r.exp;
      levelUps.push(...(r.levelUps || []));
      catUps.push(...(r.catUps || []));
    }
    if (!made.length) return { ok: false, reason: reason || "Не вдалося кувати.", stop };
    // «усі»: зупинка через матеріали — це звичайний кінець серії
    if (all && stop === "mats") { stop = null; reason = ""; }
    return { ok: true, made, stop, reason, exp, levelUps, catUps, cat: made[0].cat, blueprints, sparks, fee, know, saved, twins };
  }

  // ---------- Переплавка руди ----------
  function smeltInfo(save, ingotId) {
    const s = RPG.SMELT[ingotId];
    if (!s) return null;
    let ready = forgeReady(save, s.tools);
    // злитки тірів 4–7 — лише коли відкрито світ тіру (data/recipes.js → craftTierOpen)
    const open = RPG.craftTierOpen ? RPG.craftTierOpen(save, RPG.ITEMS[ingotId]?.craftTier || 1) : { ok: true };
    if (!open.ok) ready = { ok: false, reason: open.reason, closed: true };
    // скільки злитків можна зробити з руди кожної рідкості
    const byGrade = GRADE_ORDER.map(g => {
      const ore = RPG.materialOfGrade(s.ore, g);
      const can = ore === s.ore && g !== "common" ? 0 : Math.floor(countMat(save, ore) / s.oreQty);
      return { grade: g, ore, ingot: RPG.materialOfGrade(ingotId, g), can };
    });
    const coalHave = haveMaterial(save, "coal");
    const total = byGrade.reduce((n, b) => n + b.can, 0);
    const max = s.coal ? Math.min(total, Math.floor(coalHave / s.coal)) : total;
    return { s, ready, byGrade, max, coalHave };
  }
  // Переплавити до n злитків (спершу з руди нижчої рідкості). Злиток має рідкість руди.
  function smelt(save, ingotId, n = 1) {
    const info = smeltInfo(save, ingotId);
    if (!info) return { ok: false, reason: "Такого злитка немає." };
    if (!info.ready.ok) return { ok: false, reason: info.ready.reason };
    n = Math.max(1, Math.min(Math.floor(n), info.max));
    if (!info.max) return { ok: false, reason: info.s.coal ? "Бракує руди або вугілля." : "Бракує руди." };
    let left = n, made = 0;
    for (const b of info.byGrade) {
      const k = Math.min(left, b.can);
      if (!k) continue;
      if (matRoom(save, b.ingot, k) < k) return { ok: false, reason: "Інвентар і скрині для матеріалів повні." };
      takeMat(save, b.ore, k * info.s.oreQty);
      if (info.s.coal) {
        const pick = pickMaterials(save, [["coal", info.s.coal]], k, false);
        for (const [id, q] of pick.plan) takeMat(save, id, q);
      }
      putMat(save, b.ingot, k);
      made += k; left -= k;
      if (!left) break;
    }
    const levelUps = addCraftExp(save, made * SMELT_EXP);
    return { ok: true, made, exp: made * SMELT_EXP, levelUps };
  }

  // ---------- Розбір речей (етап 8) ----------
  // Будь-яку зброю, щит, броню чи прикрасу з ІНВЕНТАРЯ можна розібрати в кузні з 1 рівня майстерності —
  // рецепт для цього не потрібен. Речі в скринях не розбираються (скрині дають кузні лише матеріали для кування).
  // Склад речі: її рецепт, а якщо рецепта немає (напр. Слизове кільце) — рецепт схожої речі
  // того ж слота й тіру (salvageRecipe), інакше — того ж виду ремесла й найближчого тіру.
  // Повертається частка матеріалів рецепта (звичайної якості, з округленням униз, але не менше 1 шт)
  // + бонус за рідкість: магічна — 1 магічний матеріал, епічна — 1 епічний, легендарна — Небесна іскра.
  // Досвід — за кожен повернутий матеріал за його якістю: 1 / 3 / 8 / 25 (Небесна іскра — 25).
  const DISASSEMBLE_SHARE = { broken: 0.25, common: 0.40, magic: 0.50, epic: 0.60, legendary: 0.70 };
  const DISASSEMBLE_BONUS = { magic: "magic", epic: "epic", legendary: "spark" };
  const DISASSEMBLE_EXP = { common: 1, magic: 3, epic: 8, legendary: 25, spark: 25 };

  const SALVAGE_TYPES = ["weapon", "shield", "offhand", "armor", "accessory"];
  // Із чого складається річ для розбору: власний рецепт або рецепт найсхожішої речі
  function salvageRecipe(itemId) {
    const item = RPG.ITEMS[itemId];
    if (!item || item.quest || !SALVAGE_TYPES.includes(item.type)) return null;
    if (RPG.RECIPES[itemId]) return RPG.RECIPES[itemId];
    const tier = item.tier || 1;
    const all = Object.entries(RPG.RECIPES).map(([id, r]) => ({ id, r, it: RPG.ITEMS[id] })).filter(x => x.it);
    const score = x => (x.it.slot === item.slot ? 0 : 10) + (x.it.type === item.type ? 0 : 20) +
      (RPG.recipeGroupOf(x.id) === RPG.recipeGroupOf(itemId) ? 0 : 100) + Math.abs((x.r.tier || 1) - tier);
    const best = all.sort((a, b) => score(a) - score(b))[0];
    return best ? best.r : null;
  }

  // Що дасть розбір речі з інвентаря (index). Бонусний матеріал обирається випадково при розборі.
  function disassembleInfo(save, index) {
    const ref = save.inventory[index];
    const recipe = ref && !RPG.isUnid(ref) && salvageRecipe(ref.id);   // нерозпізнану — не розбирають
    if (!recipe) return null;
    const rarity = RPG.rarityOf(ref);
    const share = DISASSEMBLE_SHARE[rarity];
    const mats = recipe.mats.map(([id, q]) => [id, Math.floor(q * share)]).filter(m => m[1] > 0);
    if (!mats.length) {
      const [id] = recipe.mats.reduce((a, b) => (b[1] > a[1] ? b : a));
      mats.push([id, 1]);
    }
    const bonus = DISASSEMBLE_BONUS[rarity] || null;
    const exp = mats.reduce((n, m) => n + m[1], 0) * DISASSEMBLE_EXP.common + (bonus ? DISASSEMBLE_EXP[bonus] : 0);
    const ready = forgeReady(save);
    const locked = !!RPG.isItemLocked?.(ref);   // замок закрито — не розбирається
    const runes = RPG.crackedRunes ? RPG.crackedRunes(ref) : [];   // руни з гнізд: коваль виймає їх перед розбором — вони тріскаються
    const essId = essenceOf(ref.el);                                // річ зі стихією лишає есенції цієї стихії
    const essence = essId ? [essId, ESSENCE_SALVAGE[rarity] || 1] : null;
    return { ref, recipe, rarity, share, mats, bonus, exp, ready, locked, runes, essence, confirm: rarity === "epic" || rarity === "legendary" };
  }

  // Розібрати річ з інвентаря. Повертає { ok, reason } або { ok, got: [[id, qty]], exp, levelUps, name }
  function disassemble(save, index) {
    const info = disassembleInfo(save, index);
    if (!info) return { ok: false, reason: "Цю річ не можна розібрати." };
    if (!info.ready.ok) return { ok: false, reason: info.ready.reason };
    if (info.locked) return { ok: false, reason: RPG.LOCKED_REASON };
    const got = info.mats.map(m => [...m]);
    // руни з гнізд спершу виймаються: тріскаються й повертаються зламаними (у мішечок для рун, якщо він є)
    for (const id of info.runes) { const g = got.find(m => m[0] === id); if (g) g[1]++; else got.push([id, 1]); }
    if (info.bonus === "spark") got.push(["heavenly_spark", 1]);
    else if (info.bonus) {
      const [baseId] = info.recipe.mats[Math.floor(Math.random() * info.recipe.mats.length)];
      got.push([RPG.materialOfGrade(baseId, info.bonus), 1]);
    }
    if (info.essence) got.push([...info.essence]);
    // перевірка місця: річ звільняє клітинку, матеріали мають влізти
    const limit = save.inventory.length + RPG.invFree(save);
    const tmp = { inventory: JSON.parse(JSON.stringify(save.inventory)), runePouch: save.runePouch, runes: JSON.parse(JSON.stringify(save.runes || {})) };
    tmp.inventory.splice(index, 1);
    for (const [id, q] of got) RPG.addItem(tmp, id, q);
    if (tmp.inventory.length > limit) return { ok: false, reason: "Інвентар повний — нікуди скласти матеріали." };
    const name = RPG.itemFullName(info.ref);
    const ref = save.inventory[index];
    if ((ref.qty || 1) > 1) ref.qty--; else save.inventory.splice(index, 1);
    for (const [id, q] of got) RPG.addItem(save, id, q);
    const levelUps = addCraftExp(save, info.exp);
    const cat = RPG.recipeGroupOf(info.ref.id);
    const catUps = addCatExp(save, cat, info.exp);
    return { ok: true, got, exp: info.exp, levelUps, cat, catUps, name, rarity: info.rarity };
  }

  // «Розібрати все»: усі речі інвентаря з відкритим замком, які можна розібрати. Що не влізло (немає місця
  // для матеріалів) — лишається в інвентарі. Повертає { ok, done, left, got: {id: qty}, exp, levelUps: [рівні], catUps: {група: рівень} }
  // або { ok: false, reason }
  function disassembleAllCandidates(save) {
    const out = [];
    save.inventory.forEach((ref, index) => { const info = disassembleInfo(save, index); if (info && !info.locked) out.push(index); });
    return out;
  }
  function disassembleAll(save) {
    const ready = forgeReady(save);
    if (!ready.ok) return { ok: false, reason: ready.reason };
    const idx = disassembleAllCandidates(save);
    if (!idx.length) return { ok: false, reason: "Нічого розбирати: в інвентарі немає речей з відкритим замком, які можна розібрати." };
    const got = {}, names = [], levelUps = [], catUps = {};
    let done = 0, left = 0, exp = 0;
    for (const i of idx.sort((a, b) => b - a)) {      // з кінця — індекси попереду не зсуваються
      const r = disassemble(save, i);
      if (!r.ok) { left++; continue; }
      done++;
      exp += r.exp;
      levelUps.push(...(r.levelUps || []));
      if (r.catUps?.length) catUps[r.cat] = r.catUps.at(-1);
      names.push(r.name);
      for (const [id, q] of r.got) got[id] = (got[id] || 0) + q;
    }
    if (!done) return { ok: false, reason: "Інвентар повний — нікуди скласти матеріали. Нічого не розібрано." };
    return { ok: true, done, left, got, exp, levelUps, catUps, names };
  }

  Object.assign(RPG, {
    disassembleAll, disassembleAllCandidates,
    CRAFT_MAX_LEVEL: MAX_LEVEL, CRAFT_CAT_MAX_LEVEL: CAT_MAX_LEVEL, CRAFT_EXP, craftState, craftExpToNext: expToNext, baseCraftChance: baseChance,
    craftSuccessChance: successChance, craftRarityTable: rarityTable, craftApplyEye: applyEye, craftOdds, haveMaterial, recipeInfo,
    craftForgeReady: forgeReady, craftItem, craftBatch, craftMaxCount, blueprintSlot, CRAFT_BATCH, BLUEPRINT_LEGEND_BONUS, BLUEPRINT_MAX, CRAFT_GRADES: GRADE_ORDER, addCraftExp, smeltInfo, smelt,
    DISASSEMBLE_SHARE, DISASSEMBLE_EXP, disassembleInfo, disassemble, salvageRecipe,
    craftCountMat: countMat, craftHouse,
    GUILD_FORGE, atGuildForge, guildBans, guildFee, guildExtra, isBossMaterial, craftMats, craftFee,
    ENCHANT, ESSENCE_SALVAGE, essenceOf, enchantPlace, enchantCost, enchantTargets, enchantRef, enchantInfo, enchantItem,
    SVAROG, atSvarogForge, svarogLit, lightSvarog, TEMPER_CHANCE, TEMPER_GOLD, temperCost, temperInfo, temperItem,
    craftCat: catState, craftCatMaxLevel: catMaxLevel, craftCatOpenTier: catOpenTier, addCraftCatExp: addCatExp
  });
})(window.RPG);
