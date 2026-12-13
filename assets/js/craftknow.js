// ============================================================
// craftknow.js — ЗНАННЯ РЕМЕСЛА Й ЗАМОВЛЕННЯ РЕМІСНИКАМ (етап 7 плану бойових механік, пункт 17; рішення користувача 2026-12-13)
//
// Знання — лише в головного героя, як майстерність коваля: save.character.know = { forge: {…}, alch: {…} },
//   у кожному ремеслі { got — отримано очок, seen — рецепти, що вже дали очко, nodes — ранги вузлів «гілка.вузол», resets — скидань }.
//   • Очки: перший успішний виріб кожного рецепта +1 (кузня — річ не зламана; алхімія — коли зварене вперше забирають з казана)
//     і виконане замовлення +1 / +2 / +3 за тіром (KNOW.orderPts, KNOW.potionPts). Книг ремесла немає.
//   • Межа: кузня 60, алхімія 40. Гілка коштує 30 / 20 рангів — очок вистачає на 2 гілки з 3.
//   • Старі сейви (поля know ще не було): знання за вже набуту майстерність — кузня 2 × (рівень − 1), алхімія — рівень.
//     Нові герої починають з 0 (character.js → createNewSave кладе порожнє know).
//   • Дерево ремесла скидається повністю: перше скидання безплатне, далі — рівень героя × 2 000 золота (як зміна розвилки навички).
// Дерево кузні — гілки за видами ремесла (data/recipes.js → RECIPE_GROUPS): Зброяр, Бронник, Ювелір; вузол діє лише на свій вид.
//   Тверда рука (+шанс успіху, не вище 95%), Ощадливість (шанс, що матеріали не витратяться), Око майстра (частина звичайних
//   спроб — у магічні й епічні, разом до +10%; легендарних понад таблицю RARITY_ANCHORS не додає), Друга пара рук (подвійний виріб).
//   Діє в craft.js (successChance, craftOdds, craftItem).
// Дерево алхімії — зілля здоров'я, зілля мани (менше трав чи мінералів, більше зілль), майстер казана (швидша варка, більше досвіду).
//   Діє в alchemy.js (alchNeed, alchMaxCount, startBrew, collectBrew).
// Замовлення — 3 разом, нові раз на 6 годин (0:00, 6:00, 12:00, 18:00 за місцевим часом), як Замовлення Мерії (orders.js):
//   • коваль Кузьма (Гільдія ремісників): конкретна річ із вивчених рецептів відкритого тіру (без комплектів професій) і найменша
//     рідкість; годиться лише річ, викувана героєм (ref.mk ставить craft.js), не зламана, не замкнена. Третина замовлень — з
//     матеріалом замовника (магічна стопка головного матеріалу рецепта; забирають один раз).
//     Нагорода: золото = плата гільдії за кування цього тіру й виду (craft.js → GUILD_FORGE.fee) × рідкість (ORDERS.mult, +5% за
//     рівень гартування), знання +1…+3, досвід ремесла як за кування × рідкість (загальна майстерність і майстерність виду);
//   • сестра Ївга (Храм): зілля тіру 3–8, відкритого Алхімією (тіри 1–2 продає шинкар); годиться будь-яке зілля цього тіру з інвентаря.
//     Нагорода: золото — як у крамниці (ціна × 1,5), знання +1…+3, досвід Алхімії як за варку цих зілль.
// Стан замовлень — save.story.craftOrders і save.story.potionOrders = { slot, list, nextId, done }.
// Підключається ПІСЛЯ craft.js, alchemy.js, orders.js, rarity.js.
// ============================================================

(function (RPG) {
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const int = v => Math.floor(Number(v)) || 0;

  // ---------- Дерева знань ----------
  const FORGE_NODES = [
    { id: "sure",   name: "Тверда рука",    max: 10, per: 0.01, desc: "+1% до шансу успіху за ранг (не вище 95%)" },
    { id: "thrift", name: "Ощадливість",    max: 5,  per: 0.02, desc: "шанс 2% за ранг, що матеріали не витратяться" },
    { id: "eye",    name: "Око майстра",    max: 10, per: 0.01, desc: "1% спроб за ранг переходить зі звичайних у магічні й епічні (2 : 1)" },
    { id: "twin",   name: "Друга пара рук", max: 5,  per: 0.01, desc: "шанс 1% за ранг викувати дві речі замість однієї" }
  ];
  const KIND_NODES = [
    { id: "thrift", name: "Ощадливість",  max: 10, per: 0.02, desc: "−2% трав чи мінералів у варці за ранг" },
    { id: "plenty", name: "Щедрий казан", max: 10, per: 0.01, desc: "+1% зілль у варці за ранг" }
  ];
  const POT_NODES = [
    { id: "speed", name: "Швидкий вогонь", max: 10, per: 0.02, desc: "−2% часу варки за ранг" },
    { id: "learn", name: "Учена рука",     max: 10, per: 0.03, desc: "+3% досвіду Алхімії за ранг" }
  ];
  const KNOW = {
    resetGold: 2000,                                   // друге й наступні скидання: рівень героя × 2 000 золота
    orderPts: tier => (tier <= 2 ? 1 : tier <= 5 ? 2 : 3),    // замовлення Кузьми, тіри 1–7
    potionPts: tier => (tier <= 4 ? 1 : tier <= 6 ? 2 : 3),   // замовлення Ївги, тіри 3–8
    trees: {
      forge: { name: "Знання коваля", max: 60, branches: [
        { id: "weapon", name: "Зброяр", nodes: FORGE_NODES },
        { id: "armor", name: "Бронник", nodes: FORGE_NODES },
        { id: "jewel", name: "Ювелір", nodes: FORGE_NODES }
      ] },
      alch: { name: "Знання алхіміка", max: 40, branches: [
        { id: "hp", name: "Зілля здоров'я", nodes: KIND_NODES },
        { id: "mp", name: "Зілля мани", nodes: KIND_NODES },
        { id: "pot", name: "Майстер казана", nodes: POT_NODES }
      ] }
    }
  };
  const TREES = KNOW.trees;
  const branchMax = b => b.nodes.reduce((n, x) => n + x.max, 0);
  function nodeDef(tree, key) {
    const [bid, nid] = String(key).split(".");
    const b = TREES[tree]?.branches.find(x => x.id === bid);
    return b ? b.nodes.find(x => x.id === nid) || null : null;
  }
  const spentOf = k => Object.values(k.nodes).reduce((n, v) => n + v, 0);

  // Знання за вже набуту майстерність (лише старі сейви)
  function retroPoints(ch, tree) {
    if (tree === "forge") return Math.max(0, 2 * ((int(ch.craft?.level) || 1) - 1));
    return Math.max(0, int(ch.alchemy?.level));
  }
  // Стан знань головного героя; сам лагодить зіпсоване
  function knowState(save) {
    const ch = (RPG.rootSave ? RPG.rootSave(save) : save).character;
    const old = ch.know === undefined;
    if (!isObj(ch.know)) ch.know = {};
    for (const [t, T] of Object.entries(TREES)) {
      let k = ch.know[t];
      if (!isObj(k)) { k = ch.know[t] = { got: old ? retroPoints(ch, t) : 0, seen: {}, nodes: {}, resets: 0 }; }
      k.got = Math.min(T.max, Math.max(0, int(k.got)));
      if (!isObj(k.seen)) k.seen = {};
      if (!isObj(k.nodes)) k.nodes = {};
      k.resets = Math.max(0, int(k.resets));
      for (const key of Object.keys(k.nodes)) {
        const n = nodeDef(t, key), v = int(k.nodes[key]);
        if (!n || v <= 0) delete k.nodes[key]; else k.nodes[key] = Math.min(v, n.max);
      }
      if (spentOf(k) > k.got) k.nodes = {};            // ранги понад отримане — зіпсований сейв: ранги назад в очки
    }
    return ch.know;
  }
  const treeState = (save, tree) => knowState(save)[tree];
  const knowRank = (save, tree, branch, node) => treeState(save, tree)?.nodes[`${branch}.${node}`] || 0;
  // Сила вузла (частка): ранг × крок
  function knowBonus(save, tree, branch, node) {
    if (!TREES[tree] || !branch) return 0;
    const n = nodeDef(tree, `${branch}.${node}`);
    return n ? knowRank(save, tree, branch, node) * n.per : 0;
  }
  function knowFree(save, tree) { const k = treeState(save, tree); return k ? k.got - spentOf(k) : 0; }
  function knowSpent(save, tree, branch) {
    const k = treeState(save, tree);
    if (!k) return 0;
    return Object.entries(k.nodes).filter(([key]) => !branch || key.startsWith(branch + ".")).reduce((n, [, v]) => n + v, 0);
  }
  // Додати очки (не більше межі); повертає, скільки додано насправді
  function knowGain(save, tree, pts) {
    const k = treeState(save, tree);
    if (!k) return 0;
    const add = Math.max(0, Math.min(int(pts), TREES[tree].max - k.got));
    k.got += add;
    return add;
  }
  // Перший успішний виріб рецепта: +1 (раз на рецепт)
  function knowFirst(save, tree, recipeId) {
    const k = treeState(save, tree);
    if (!k || !recipeId || k.seen[recipeId]) return 0;
    k.seen[recipeId] = 1;
    return knowGain(save, tree, 1);
  }
  // Вкласти очко у вузол: { ok, rank } або { ok: false, reason }
  function knowSpend(save, tree, branch, node) {
    const n = nodeDef(tree, `${branch}.${node}`);
    if (!n) return { ok: false, reason: "Такого вузла немає." };
    const k = treeState(save, tree), key = `${branch}.${node}`, rank = k.nodes[key] || 0;
    if (rank >= n.max) return { ok: false, reason: `«${n.name}» — уже найвищий ранг.` };
    if (knowFree(save, tree) < 1) return { ok: false, reason: "Немає вільних очок знань." };
    k.nodes[key] = rank + 1;
    return { ok: true, rank: rank + 1, name: n.name };
  }
  // Ціна скидання дерева: { gold, free }
  function knowResetCost(save, tree) {
    const k = treeState(save, tree), root = RPG.rootSave ? RPG.rootSave(save) : save;
    if (!k || !k.resets) return { gold: 0, free: true };
    return { gold: Math.max(1, int(root.character.level)) * KNOW.resetGold, free: false };
  }
  // Скинути дерево: усі ранги — назад в очки. { ok, pts, gold } або { ok: false, reason }
  function knowReset(save, tree) {
    const k = treeState(save, tree);
    if (!k) return { ok: false, reason: "Такого ремесла немає." };
    const pts = spentOf(k);
    if (!pts) return { ok: false, reason: "Знання ще не розподілені — скидати нічого." };
    const cost = knowResetCost(save, tree), root = RPG.rootSave ? RPG.rootSave(save) : save;
    if (root.character.gold < cost.gold) return { ok: false, reason: `Не вистачає золота: скидання коштує ${cost.gold}.` };
    root.character.gold -= cost.gold;
    k.nodes = {};
    k.resets++;
    return { ok: true, pts, gold: cost.gold };
  }

  // ---------- Час замовлень: шестигодинні проміжки за місцевим часом (як orders.js) ----------
  const SLOT_MS = 6 * 3600 * 1000;
  const slotOf = now => Math.floor((now - new Date(now).getTimezoneOffset() * 60000) / SLOT_MS);
  const nextAt = (now = Date.now()) => (slotOf(now) + 1) * SLOT_MS + new Date(now).getTimezoneOffset() * 60000;
  const ORDER_COUNT = 3;
  const pick = (list, rng) => list[Math.floor(rng() * list.length)];
  function storyObj(save, key) {
    const story = (RPG.rootSave ? RPG.rootSave(save) : save).story ??= {};
    const st = isObj(story[key]) ? story[key] : (story[key] = {});
    st.nextId = Math.max(1, int(st.nextId) || 1);
    st.done = Math.max(0, int(st.done));
    if (!Array.isArray(st.list)) st.list = [];
    return st;
  }
  // Оновити список на початку проміжку. Порожній список (нема чого замовити) — пробує знову, щойно з'явиться що.
  function refresh(st, now, make) {
    const slot = slotOf(now);
    if (st.slot === slot) return;
    const list = make();
    st.list = list;
    st.slot = list.length ? slot : null;
  }

  // ---------- Замовлення Кузьми: речі ----------
  // найменша рідкість замовлення: вага й з якого рівня загальної майстерності коваля
  const CRAFT_RARITY = [{ r: "common", w: 60, lvl: 1 }, { r: "magic", w: 30, lvl: 5 }, { r: "epic", w: 10, lvl: 15 }];
  const MAT_CHANCE = 1 / 3;
  // Рецепти, які герой може кувати: вивчені, тір відкрито світом і рівнем виду; без комплектів професій
  function craftOrderPool(save) {
    const out = [];
    for (const [id, r] of Object.entries(RPG.RECIPES || {})) {
      const it = RPG.ITEMS[id];
      if (!it || it.profSet) continue;
      if (RPG.knowsRecipe && !RPG.knowsRecipe(save, id)) continue;
      if (RPG.craftTierOpen && !RPG.craftTierOpen(save, r.tier).ok) continue;
      const cat = RPG.recipeGroupOf(id), need = r.catLevel || RPG.CRAFT_TIER_LEVEL[r.tier] || 1;
      if ((RPG.craftCat?.(save, cat)?.level || 1) < need) continue;
      out.push(id);
    }
    return out;
  }
  function makeCraftOrders(save, st, rng = Math.random) {
    const pool = craftOrderPool(save), byTier = {};
    for (const id of pool) (byTier[RPG.RECIPES[id].tier] ??= []).push(id);
    const tiers = Object.keys(byTier).map(Number), lvl = RPG.craftState ? RPG.craftState(save).level : 1;
    const rar = CRAFT_RARITY.filter(x => lvl >= x.lvl), out = [], seen = new Set();
    for (let guard = 0; out.length < ORDER_COUNT && guard < 60 && tiers.length; guard++) {
      const id = pick(byTier[pick(tiers, rng)], rng);
      if (seen.has(id)) continue;
      seen.add(id);
      let w = rng() * rar.reduce((a, x) => a + x.w, 0), rarity = "common";
      for (const x of rar) { w -= x.w; if (w < 0) { rarity = x.r; break; } }
      const o = { id: "c" + st.nextId++, item: id, tier: RPG.RECIPES[id].tier, rarity };
      // матеріал замовника: магічна стопка головного (найбільшого) матеріалу рецепта
      if (rng() < MAT_CHANCE) {
        const [base, qty] = RPG.RECIPES[id].mats.reduce((a, b) => (b[1] > a[1] ? b : a));
        const mid = RPG.materialOfGrade ? RPG.materialOfGrade(base, "magic") : base;
        if (mid !== base) o.mat = { id: mid, qty, taken: false };
      }
      out.push(o);
    }
    return out;
  }
  function craftOrdersState(save, now = Date.now()) {
    const st = storyObj(save, "craftOrders");
    st.list = st.list.filter(o => isObj(o) && RPG.RECIPES?.[o.item] && ["common", "magic", "epic"].includes(o.rarity));
    refresh(st, now, () => makeCraftOrders(save, st));
    return st;
  }
  const groupName = cat => RPG.RECIPE_GROUPS?.find(g => g.id === cat)?.name || cat;
  const rarityName = r => RPG.RARITIES?.[r]?.name || r;
  // Причина, чому річ не годиться ("" — годиться)
  function craftOrderRefuse(save, o, ref) {
    const id = RPG.refId ? RPG.refId(ref) : ref?.id;
    if (!ref || id !== o.item) return "Кузьма замовляв іншу річ.";
    if (!ref.mk) return "Кузьма приймає лише речі, викувані вашими руками.";
    if (RPG.isUnid?.(ref)) return "Річ не розпізнана.";
    const r = RPG.rarityOf(ref);
    if (r === "broken") return "Зламаних речей Кузьма не приймає.";
    if (RPG.isItemLocked?.(ref)) return RPG.LOCKED_REASON || "Річ під замком.";
    if (RPG.RARITY_ORDER.indexOf(r) < RPG.RARITY_ORDER.indexOf(o.rarity)) return `Потрібна річ рідкості «${rarityName(o.rarity)}» або вищої.`;
    return "";
  }
  // Нагорода: { gold, exp, know, mult }
  function craftOrderReward(save, o, ref) {
    const r = RPG.rarityOf(ref), up = RPG.temperLevel ? RPG.temperLevel(ref) : 0;
    const O = RPG.ORDERS || { mult: {}, temperPct: 5 };
    const mult = (O.mult[r] || 1) * (1 + up * O.temperPct / 100);
    const cat = RPG.recipeGroupOf(o.item);
    return { gold: Math.round(RPG.guildFee(o.tier, cat) * mult), exp: Math.round((RPG.CRAFT_EXP[o.tier] || 0) * mult),
      know: KNOW.orderPts(o.tier), mult: Math.round(mult * 100) / 100 };
  }
  function craftOrderCandidates(save, orderId, now = Date.now()) {
    const o = craftOrdersState(save, now).list.find(x => x.id === orderId);
    if (!o) return [];
    const out = [];
    ((RPG.rootSave ? RPG.rootSave(save) : save).inventory || []).forEach((ref, index) => {
      if (ref && typeof ref === "object" && !craftOrderRefuse(save, o, ref)) out.push({ index, ref, reward: craftOrderReward(save, o, ref) });
    });
    return out.sort((a, b) => b.reward.gold - a.reward.gold);
  }
  // Забрати матеріал замовника
  function takeOrderMat(save, orderId, now = Date.now()) {
    const root = RPG.rootSave ? RPG.rootSave(save) : save;
    const o = craftOrdersState(save, now).list.find(x => x.id === orderId);
    if (!o?.mat) return { ok: false, reason: "До цього замовлення матеріалу немає." };
    if (o.mat.taken) return { ok: false, reason: "Матеріал уже забрали." };
    if (RPG.fitQty(root, o.mat.id, o.mat.qty) < o.mat.qty) return { ok: false, reason: "Інвентар повний — звільніть місце." };
    RPG.addItem(root, o.mat.id, o.mat.qty);
    o.mat.taken = true;
    return { ok: true, id: o.mat.id, qty: o.mat.qty };
  }
  // Руни з гнізд — цілими назад (як у Замовленнях Мерії); не вміщуються — річ лишається
  function returnRunes(root, inv, invIndex, ref) {
    const runes = (Array.isArray(ref.runes) ? ref.runes : []).filter(id => id && RPG.ITEMS?.[id]), need = {};
    for (const id of runes) need[id] = (need[id] || 0) + 1;
    for (const [id, n] of Object.entries(need)) {
      if (RPG.fitQty(root, id, n) < n) { inv.splice(invIndex, 0, ref); return { ok: false, reason: `Руни з гнізд нікуди покласти: «${RPG.ITEMS[id].name}» не вміщується.` }; }
    }
    for (const id of runes) RPG.addItem(root, id, 1);
    return { ok: true, runes };
  }
  // Здати річ: { ok, order, name, gold, exp, know, levelUps, catUps, cat, runes } або { ok: false, reason }
  function turnInCraftOrder(save, orderId, invIndex, now = Date.now()) {
    const root = RPG.rootSave ? RPG.rootSave(save) : save, st = craftOrdersState(save, now);
    const o = st.list.find(x => x.id === orderId);
    if (!o) return { ok: false, reason: "Цього замовлення вже немає." };
    const inv = root.inventory || [], ref = inv[invIndex];
    if (!ref) return { ok: false, reason: "Порожня клітинка." };
    const why = craftOrderRefuse(save, o, ref);
    if (why) return { ok: false, reason: why };
    const reward = craftOrderReward(save, o, ref), name = RPG.itemFullName ? RPG.itemFullName(ref) : ref.id;
    inv.splice(invIndex, 1);
    const back = returnRunes(root, inv, invIndex, ref);
    if (!back.ok) return back;
    st.list = st.list.filter(x => x.id !== orderId);
    st.done++;
    root.character.gold += reward.gold;
    const cat = RPG.recipeGroupOf(o.item);
    const know = knowGain(save, "forge", reward.know);
    const levelUps = RPG.addCraftExp(save, reward.exp), catUps = RPG.addCraftCatExp(save, cat, reward.exp);
    return { ok: true, order: o, name, gold: reward.gold, exp: reward.exp, know, levelUps, catUps, cat, runes: back.runes };
  }
  const craftOrderName = o => `${RPG.ITEMS[o.item]?.name || o.item} (тір ${o.tier}, ${groupName(RPG.recipeGroupOf(o.item))})`;

  // ---------- Замовлення Ївги: зілля ----------
  const POTION_MIN_TIER = 3;
  const POTION_QTY = { 3: 30, 4: 30, 5: 20, 6: 20, 7: 10, 8: 10 };
  function makePotionOrders(save, st, rng = Math.random) {
    const tiers = (RPG.ALCH_TIERS || []).filter(t => t.tier >= POTION_MIN_TIER && RPG.alchTierOpen(save, t.tier).ok);
    const out = [], seen = new Set();
    for (let guard = 0; out.length < ORDER_COUNT && guard < 40 && tiers.length; guard++) {
      const t = pick(tiers, rng), potion = t[rng() < 0.5 ? "hp" : "mp"];
      if (seen.has(potion)) continue;
      seen.add(potion);
      out.push({ id: "p" + st.nextId++, potion, tier: t.tier, qty: POTION_QTY[t.tier] || 10 });
    }
    return out;
  }
  function potionOrdersState(save, now = Date.now()) {
    const st = storyObj(save, "potionOrders");
    st.list = st.list.filter(o => isObj(o) && RPG.ITEMS?.[o.potion] && o.tier >= POTION_MIN_TIER && int(o.qty) > 0);
    refresh(st, now, () => makePotionOrders(save, st));
    return st;
  }
  function potionOrderReward(o) {
    return { gold: Math.ceil((RPG.ITEMS[o.potion]?.price || 0) * 1.5) * o.qty, exp: (RPG.ALCH_EXP?.[o.tier] || 0) * o.qty, know: KNOW.potionPts(o.tier) };
  }
  function turnInPotionOrder(save, orderId, now = Date.now()) {
    const root = RPG.rootSave ? RPG.rootSave(save) : save, st = potionOrdersState(save, now);
    const o = st.list.find(x => x.id === orderId);
    if (!o) return { ok: false, reason: "Цього замовлення вже немає." };
    const have = RPG.countItem(root, o.potion);
    if (have < o.qty) return { ok: false, reason: `Бракує зілля: треба ${o.qty}, в інвентарі ${have}.` };
    const reward = potionOrderReward(o);
    RPG.removeItem(root, o.potion, o.qty);
    st.list = st.list.filter(x => x.id !== orderId);
    st.done++;
    root.character.gold += reward.gold;
    const know = knowGain(save, "alch", reward.know);
    const levelUps = RPG.addAlchExp(save, reward.exp);
    return { ok: true, order: o, gold: reward.gold, exp: reward.exp, know, levelUps };
  }

  Object.assign(RPG, {
    KNOW, knowState, knowRank, knowBonus, knowFree, knowSpent, knowGain, knowFirst, knowSpend, knowResetCost, knowReset, knowBranchMax: branchMax,
    craftOrdersState, craftOrderPool, craftOrderRefuse, craftOrderReward, craftOrderCandidates, takeOrderMat, turnInCraftOrder, craftOrderName,
    potionOrdersState, potionOrderReward, turnInPotionOrder, craftOrdersNextAt: nextAt, POTION_MIN_TIER
  });
})(window.RPG);
