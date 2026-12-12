// ============================================================
// hearts.js — серця локацій (етап 4, пункт 10; рішення користувача 2026-12-11).
//
// Кожна бойова локація світів 1–9 має «серце» — смугу 0–100%, одну на групу: save.story.hearts[locId] =
//   { p, until?, fills, rewarded?, pending? }.
// Заповнюють бої на самій локації: перемога — 100 / HEART.wins(світ) % (світ 1 — 30 перемог … світ 9 — 90),
//   чемпіон — ще +10%, пройдений данж цієї локації — ще +10%. Бої данжу — як перемоги на його локації. Експедиції — ні.
// Повне серце:
//   • щоразу — нагорода (рішення користувача 2026-12-12: повна за кожне заповнення): досвід і золото, як за 3 завдання Артеміди «убити N ворогів цієї локації», і магічна річ
//     зі здобичі локації; у світах «лише ремесла» (з 4-го, data/worlds.js → CRAFT_ONLY_FROM) замість речі —
//     невивчене креслення світу (набори data/profsets.js → TIER_BLUEPRINTS, що падають у цьому світі; спершу ті, яких
//     немає ні в кузні, ні в інвентарі), а коли всі вивчені — матеріали кузні цієї локації на вартість рецепта однієї речі
//     виду світу × рідкість «магічна» (вид — як у креслень, HEART.itemTier);
//   • щоразу — мандрівний торговець на 30 хв: матеріали локації й зілля світу; ціни — як у всіх лавках
//     (ранг торговця Скруджа, штраф тощо), а здобич він купує на 5 пунктів дорожче.
//   Коли торговець іде, серце порожніє: заповнити його знову — знову нагорода й торговець.
// Не вмістилась річ чи матеріал — чекають у pending і додаються, щойно звільниться місце.
// ============================================================

(function (RPG) {
  const HEART = {
    winsFirst: 30, winsLast: 90,     // перемог на повне серце: світ 1 … світ 9 (між ними — рівно)
    champion: 10,                    // % за чемпіона (понад перемогу)
    dungeon: 10,                     // % за пройдений данж цієї локації
    questMult: 3,                    // нагорода — як за 3 завдання Артеміди
    killAmounts: [5, 8, 12],         // скільки ворогів у завданнях Артеміди (quests.js → KILL_AMOUNTS)
    questExp: 0.6,                   // досвід завдання — 60% від досвіду ворога за кожного (quests.js → worldTemplates)
    merchantMs: 30 * 60 * 1000,
    sellBonus: 0.05,                 // торговець серця купує на 5 пунктів дорожче (50% → 55%)
    matKinds: 3,                     // скільки різних матеріалів у нагороді світів 4–9 (коли всі креслення світу вивчені)
    itemTier: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 4, 6: 5, 7: 5, 8: 6, 9: 7 },   // вид речей світу (як у креслень тірів)
    potion: { 1: "large", 2: "large", 3: "t4", 4: "t4", 5: "t5", 6: "t5", 7: "t6", 8: "t7", 9: "t8" }   // як quests.js → WORLD_POTION
  };

  const isBoss = id => !!RPG.ENEMIES?.[id]?.boss || id.includes("_boss_");
  const foesOf = loc => (RPG.LOCATIONS?.[loc]?.enemies || []).filter(id => RPG.ENEMIES?.[id] && !isBoss(id));
  const worldOf = loc => RPG.worldOfLoc?.(loc) || 1;
  const hasHeart = loc => !!RPG.LOCATIONS?.[loc] && RPG.isCombatLocation(loc);
  const avg = (list, f) => (list.length ? list.reduce((a, x) => a + f(x), 0) / list.length : 0);
  const heartWins = loc => Math.round(HEART.winsFirst + (worldOf(loc) - 1) * (HEART.winsLast - HEART.winsFirst) / 8);
  const rootOf = save => (RPG.rootSave ? RPG.rootSave(save) : save);

  function heartsOf(save) {
    save.story ??= {};
    if (!save.story.hearts || typeof save.story.hearts !== "object" || Array.isArray(save.story.hearts)) save.story.hearts = {};
    return save.story.hearts;
  }
  // Стан серця (порожній — новий об'єкт, у сейв не пишеться, доки серце не почне заповнюватись).
  // Торговець пішов — серце порожніє.
  function heartState(save, loc, now = Date.now()) {
    const all = heartsOf(save);
    const h = all[loc] && typeof all[loc] === "object" ? all[loc] : { p: 0, fills: 0 };
    if (!(h.p >= 0)) h.p = 0;
    if (!(h.fills >= 0)) h.fills = 0;
    if (h.until && now >= h.until) { h.p = 0; delete h.until; }
    return h;
  }
  const store = (save, loc, h) => { heartsOf(save)[loc] = h; return h; };

  // Матеріали кузні, що падають на локації (без есенцій стихій і квестових); немає — матеріали світу
  function heartMats(loc) {
    const fromLoc = l => {
      const out = new Set();
      for (const f of foesOf(l)) for (const d of RPG.ENEMIES[f].loot || []) {
        const it = RPG.ITEMS[d.id];
        if (it?.type === "material" && !it.essence && !it.quest && it.price > 0) out.add(d.id);
      }
      return [...out];
    };
    const own = fromLoc(loc);
    if (own.length) return own;
    const w = worldOf(loc), all = new Set();
    for (const l of Object.keys(RPG.LOCATIONS || {})) if (l !== loc && hasHeart(l) && worldOf(l) === w) fromLoc(l).forEach(id => all.add(id));
    return [...all];
  }
  // Вартість матеріалів на одну магічну річ виду світу: медіана вартості рецептів цього виду × рідкість «магічна»
  // (рецепти — data/recipes.js, лише на сторінці гри; без них — десята частина середньої ціни речі)
  function oneItemValue(world) {
    const tier = HEART.itemTier[world] || 1;
    const ids = Object.keys(RPG.ITEMS).filter(id => RPG.hasRarity(id) && RPG.ITEMS[id].tier === tier && !RPG.ITEMS[id].profSet);
    const cost = r => (r?.mats || []).reduce((s, [id, n]) => s + (RPG.ITEMS[id]?.price || 0) * n, 0);
    const vals = ids.map(id => cost(RPG.RECIPES?.[id])).filter(v => v > 0).sort((a, b) => a - b);
    const base = vals.length ? vals[vals.length >> 1] : avg(ids, id => RPG.ITEMS[id].price || 0) / 10;
    return Math.round(base * (RPG.RARITIES?.magic?.priceMult || 1));
  }
  // Креслення світу, які ще можна отримати: не вивчені й не в інвентарі (усі вивчені — [])
  function heartBlueprints(save, world) {
    const s = rootOf(save), inBag = new Set((s.inventory || []).map(x => x?.id));
    return Object.values(RPG.TIER_BLUEPRINTS || {}).filter(d => d.worlds.includes(world)).flatMap(d => d.ids || [])
      .filter(bp => RPG.ITEMS[bp] && !inBag.has(bp) && !RPG.knowsRecipe?.(s, RPG.ITEMS[bp].recipe));
  }
  // Магічна річ зі здобичі локації (зброя, броня, прикраси); немає — будь-яка річ виду світу
  function heartItemPool(loc) {
    let pool = [...new Set(foesOf(loc).flatMap(f => (RPG.ENEMIES[f].loot || []).map(d => d.id)).filter(id => RPG.hasRarity(id) && !RPG.ITEMS[id]?.profSet))];
    if (!pool.length) {
      const tier = HEART.itemTier[worldOf(loc)] || 1;
      pool = Object.keys(RPG.ITEMS).filter(id => RPG.hasRarity(id) && RPG.ITEMS[id].tier === tier && !RPG.ITEMS[id].profSet);
    }
    return pool;
  }

  // Нагорода за повне серце: { exp, gold, item: id | null, blueprints: [id] | null, mats: [{ id, qty }], extraGold }
  // (річ і креслення — лише пул; що саме, вирішує heartGrant: річ — випадкова магічна, креслення — випадкове з пулу)
  function heartReward(loc, save = null) {
    const foes = foesOf(loc).map(id => RPG.ENEMIES[id]);
    const n = avg(HEART.killAmounts, x => x) * HEART.questMult;
    const exp = Math.round(Math.round(avg(foes, e => e.exp || 0) * HEART.questExp) * n);
    const gold = Math.round(Math.round(avg(foes, e => ((e.gold?.[0] || 0) + (e.gold?.[1] || 0)) / 2)) * n);
    const w = worldOf(loc), out = { exp, gold, item: null, blueprints: null, mats: [], extraGold: 0 };
    if (w < (RPG.CRAFT_ONLY_FROM || 4)) {
      const pool = heartItemPool(loc);
      out.item = pool.length ? pool[0] : null;   // показ: перша з пулу; справжня — випадкова в heartGrant
      return out;
    }
    const bps = save ? heartBlueprints(save, w) : [];
    if (bps.length || !save) { out.blueprints = bps; return out; }
    const value = oneItemValue(w);
    const mats = heartMats(loc).sort((a, b) => (RPG.ITEMS[b].price || 0) - (RPG.ITEMS[a].price || 0)).slice(0, HEART.matKinds);
    if (!mats.length) { out.extraGold = value; return out; }
    for (const id of mats) {
      const it = RPG.ITEMS[id], cap = it.stackable ? (it.maxStack || 99) : 1;
      out.mats.push({ id, qty: Math.max(1, Math.min(cap, Math.round(value / mats.length / it.price))) });
    }
    return out;
  }
  function heartRewardText(loc, save = null) {
    const r = heartReward(loc, save);
    const parts = [`${r.exp} EXP`, `${r.gold + r.extraGold} золота`];
    if (r.item) parts.push("магічна річ зі здобичі локації");
    if (r.blueprints) parts.push("невивчене креслення світу");
    else if (r.mats.length) parts.push("матеріали кузні на одну річ (усі креслення світу вже вивчені)");
    return parts.join(", ");
  }

  // Видати те, що чекає місця: повертає рядки «отримано»
  function givePending(save, h) {
    const lines = [];
    if (!Array.isArray(h.pending) || !h.pending.length) { delete h.pending; return lines; }
    const left = [];
    for (const p of h.pending) {
      if (p.ref) {
        if (RPG.invFree(save) > 0) { save.inventory.push(p.ref); lines.push(RPG.itemFullName(p.ref)); } else left.push(p);
      } else {
        const fit = RPG.fitQty(save, p.id, p.qty);
        if (fit > 0) { RPG.addItem(save, p.id, fit); lines.push(`${RPG.ITEMS[p.id].name} × ${fit}`); }
        if (fit < p.qty) left.push({ id: p.id, qty: p.qty - fit });
      }
    }
    if (left.length) h.pending = left; else delete h.pending;
    return lines;
  }
  function heartGivePending(save) {
    const lines = [];
    for (const h of Object.values(heartsOf(save))) if (h && typeof h === "object") lines.push(...givePending(save, h));
    return lines;
  }

  // Нагорода в сейв: золото — у гаманець, досвід — кожному героєві групи (з бонусами, як за завдання), речі — в інвентар
  function heartGrant(save, loc, h, rng = Math.random) {
    const r = heartReward(loc, save);
    save.character.gold += r.gold + r.extraGold;
    const g = RPG.grantPartyExp ? RPG.grantPartyExp(save, r.exp) : { text: `${r.exp} EXP`, levelUps: [] };
    h.pending = Array.isArray(h.pending) ? h.pending : [];
    if (r.item) {
      const pool = heartItemPool(loc);
      let ref = RPG.makeItem(pool[Math.floor(rng() * pool.length)], "magic");
      if (RPG.rollDropElement) ref = RPG.rollDropElement(ref, loc, rng);
      h.pending.push({ ref });
    }
    if (r.blueprints?.length) h.pending.push({ id: r.blueprints[Math.floor(rng() * r.blueprints.length)], qty: 1 });
    for (const m of r.mats) h.pending.push({ id: m.id, qty: m.qty });
    const got = givePending(save, h);
    return { exp: r.exp, gold: r.gold + r.extraGold, expText: g.text, levelUps: g.levelUps || [], got, waiting: (h.pending || []).length };
  }

  // Після бою на локації: wins — перемог, champions — чемпіонів серед переможених, dungeon — данж пройдено до кінця.
  // Повертає { pct, gained, full, merchant, reward? } (reward — лише при першому повному серці)
  function heartAdd(save, loc, { wins = 0, champions = 0, dungeon = false } = {}, now = Date.now(), rng = Math.random) {
    if (!hasHeart(loc)) return null;
    const h = heartState(save, loc, now);
    const pending = givePending(save, h);
    if (h.until) return { pct: 100, gained: 0, full: false, merchant: true, pending };
    const add = wins * 100 / heartWins(loc) + champions * HEART.champion + (dungeon ? HEART.dungeon : 0);
    if (!(add > 0)) return { pct: Math.floor(h.p), gained: 0, full: false, merchant: false, pending };
    const before = h.p;
    h.p = Math.min(100, h.p + add);
    store(save, loc, h);
    if (h.p < 100 - 1e-9) return { pct: Math.floor(h.p), gained: h.p - before, full: false, merchant: false, pending };
    h.p = 100;
    h.until = now + HEART.merchantMs;
    h.fills++;
    const out = { pct: 100, gained: 100 - before, full: true, merchant: true, pending };
    h.rewarded = true;                       // хоч раз заповнене (для показу)
    out.reward = heartGrant(save, loc, h, rng);
    return out;
  }

  // Показ: { pct, wins, merchant, leftMs, rewarded, fills, reward (текст нагороди) }
  function heartView(save, loc, now = Date.now()) {
    if (!hasHeart(loc)) return null;
    const h = heartState(rootOf(save), loc, now);
    return { loc, pct: Math.floor(h.p), wins: heartWins(loc), merchant: !!h.until, leftMs: h.until ? h.until - now : 0,
      rewarded: !!h.rewarded, fills: h.fills || 0, waiting: (h.pending || []).length, reward: heartRewardText(loc, save) };
  }
  const heartTimer = ms => { const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60; return `${m}:${String(s).padStart(2, "0")}`; };

  // Торговець серця на поточній локації: список товарів або null
  function heartShopHere(save, now = Date.now()) {
    const s = rootOf(save), loc = s.location?.map;
    if (!hasHeart(loc) || !heartState(s, loc, now).until) return null;
    const pot = HEART.potion[worldOf(loc)];
    const list = /** @type {any} */ ([`potion_hp_${pot}`, `potion_mp_${pot}`].filter(id => RPG.ITEMS[id]).concat(heartMats(loc)));
    list.heart = true;   // продає й те, що інші торговці не продають (noShop): зілля світу й матеріали — затверджений виняток
    return list;
  }
  // Надбавка до ставки продажу (data/items.js → shopBuyRate): торговець серця купує дорожче
  const heartSellBonus = save => (save && heartShopHere(save) ? HEART.sellBonus : 0);

  // Записи для журналу квестів: серце поточної локації і всі, що заповнюються (0 < p < 100) або кличуть торговця
  function heartQuestLog(save, now = Date.now()) {
    const s = rootOf(save), here = s.location?.map, out = [];
    const locs = new Set(hasHeart(here) ? [here] : []);
    for (const [loc, h] of Object.entries(heartsOf(s))) if (hasHeart(loc) && h && (h.p > 0 || h.until || h.pending?.length)) locs.add(loc);
    for (const loc of locs) {
      const v = heartView(s, loc, now), L = RPG.LOCATIONS[loc];
      const region = RPG.MAP_REGIONS?.[L.region || "start"]?.name;
      const lines = v.merchant ? [`Серце заповнене: мандрівний торговець тут ще ${heartTimer(v.leftMs)}`]
        : [`Заповнено: ${v.pct}/100%`, `Перемог на повне серце: ${v.wins}; чемпіон +${HEART.champion}%, пройдений данж локації +${HEART.dungeon}%`];
      lines.push(`Нагорода: ${v.reward}`);
      if (v.waiting) lines.push("Частина нагороди чекає вільного місця в інвентарі");
      out.push({ key: "heart:" + loc, heart: true, title: `❤ Серце локації «${L.name}»`, lines,
        where: region ? `${L.name} (${region})` : L.name, ready: false, local: l => l === loc });
    }
    return out;
  }

  Object.assign(RPG, { HEART, heartWins, heartState, heartAdd, heartView, heartReward, heartRewardText, heartTimer, heartShopHere,
    heartSellBonus, heartQuestLog, heartGivePending, heartMats, heartBlueprints, hasHeart });
})(window.RPG);
