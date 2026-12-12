// ============================================================
// orders.js — Замовлення Мерії (етап 5 плану бойових механік, пункт 14; рішення користувача 2026-12-12).
//
// Розпорядник Захар (Мерія, Центральний район) замовляє зброю, щити й броню: вид і тір, наприклад «Меч, тір 2».
//   • Тіри — будь-які від 1 до тіру найвищого відкритого світу (ORDERS.worldTier — як у сердець локацій),
//     щоб і давнім речам було куди піти.
//   • 3 замовлення; нові — раз на 6 годин (0:00, 6:00, 12:00, 18:00 за місцевим часом, як Дошка оголошень).
//     Виконане замовлення зникає до наступного оновлення.
//   • Раз на день — «зірковий» запит на певну рідкість (магічну чи епічну; тір — один із двох найвищих відкритих):
//     за річ точної рідкості — досвід ×2; вищу рідкість теж приймають, але без ×2; нижчу — ні.
// Нагорода за здану річ:
//   • досвід — як за завдання Артеміди «убити 8 ворогів» у світі тіру (ORDERS.tierWorld), × рідкість
//     (звичайна ×1, магічна ×1,25, епічна ×1,5, легендарна ×2), +5% за кожен рівень гартування; ділиться на групу,
//     як досвід завдань Гільдії (quests.js → grantPartyExp);
//   • золото — рівно стільки, скільки за річ дав би скупник (rarity.js → refSellPrice без рун): золотом
//     замовлення не переб'є продаж, головна нагорода — досвід.
// Не приймаються: зламані, нерозпізнані, замкнені речі, комплекти професій, прикраси; вдягнене — лише з інвентаря.
// Руни з гнізд зданої речі цілими повертаються в мішечок для рун (або в інвентар, якщо мішечка немає).
// Стан — save.story.orders = { slot, list: [{ id, kind, tier }], day, star: { kind, tier, rarity, done }, nextId, done }.
// Множники за рідкість (ORDERS.mult) — спільне правило якості; ним скористаються й замовлення ремесла (пункт 17).
// ============================================================

(function (RPG) {
  const ORDERS = {
    count: 3,                                    // скільки звичайних замовлень висить разом
    hours: 6,                                    // як часто нові
    mult: { common: 1, magic: 1.25, epic: 1.5, legendary: 2 },
    temperPct: 5,                                // +% досвіду за кожен рівень гартування
    starMult: 2,                                 // «зірковий» запит: досвід ×2 за точну рідкість
    starRarity: [["magic", 65], ["epic", 35]],   // яку рідкість просить «зірковий» запит (вага)
    killAmount: 8,                               // досвід — як за «убити 8 ворогів» (quests.js → KILL_AMOUNTS, середнє)
    questExp: 0.6,                               // досвід завдання Артеміди — 60% досвіду ворога (quests.js → worldTemplates)
    worldTier: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 4, 6: 5, 7: 5, 8: 6, 9: 7 },   // найвищий тір замовлень світу (hearts.js → HEART.itemTier)
    tierWorld: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 6, 6: 8, 7: 9 }                  // за досвід якого світу рахувати тір
  };
  // Види речей: зброя за видом, щит, броня за місцем
  const ORDER_KINDS = {
    sword:  { name: "Меч",            match: it => it.type === "weapon" && it.weaponType === "sword" },
    dagger: { name: "Кинджал",        match: it => it.type === "weapon" && it.weaponType === "dagger" },
    axe:    { name: "Сокира",         match: it => it.type === "weapon" && it.weaponType === "axe" },
    bow:    { name: "Лук",            match: it => it.type === "weapon" && it.weaponType === "bow" },
    staff:  { name: "Посох",          match: it => it.type === "weapon" && it.weaponType === "staff" },
    shield: { name: "Щит",            match: it => it.type === "shield" },
    head:   { name: "Головний убір",  match: it => it.type === "armor" && it.slot === "head" },
    chest:  { name: "Нагрудник",      match: it => it.type === "armor" && it.slot === "chest" },
    legs:   { name: "Штани",          match: it => it.type === "armor" && it.slot === "legs" },
    hands:  { name: "Рукавиці",       match: it => it.type === "armor" && it.slot === "hands" },
    feet:   { name: "Взуття",         match: it => it.type === "armor" && it.slot === "feet" }
  };
  const KIND_IDS = Object.keys(ORDER_KINDS);

  // ---------- Час: шестигодинні проміжки й доби за місцевим часом ----------
  const SLOT_MS = ORDERS.hours * 3600 * 1000, DAY_MS = 24 * 3600 * 1000;
  const localMs = now => now - new Date(now).getTimezoneOffset() * 60000;
  const slotOf = now => Math.floor(localMs(now) / SLOT_MS);
  const dayOf = now => Math.floor(localMs(now) / DAY_MS);
  // Коли з'являться нові замовлення (мітка часу)
  function ordersNextAt(now = Date.now()) {
    return (slotOf(now) + 1) * SLOT_MS + new Date(now).getTimezoneOffset() * 60000;
  }
  function starNextAt(now = Date.now()) {
    return (dayOf(now) + 1) * DAY_MS + new Date(now).getTimezoneOffset() * 60000;
  }

  // ---------- Які тіри можна замовити ----------
  function topWorld(save) {
    if (RPG.questTopWorld) return RPG.questTopWorld(save);
    let w = 1;
    for (let n = 2; n <= 9; n++) { if (RPG.isWorldOpen?.(save, n)?.ok) w = n; else break; }
    return w;
  }
  const maxOrderTier = save => ORDERS.worldTier[topWorld(save)] || 1;

  // Базовий досвід тіру: середнє за бойовими локаціями світу тіру — як завдання Артеміди «убити 8 ворогів»
  const baseCache = {};
  function orderBaseExp(tier) {
    if (baseCache[tier] != null) return baseCache[tier];
    const w = ORDERS.tierWorld[tier] || 1, per = [];
    for (const [loc, L] of Object.entries(RPG.LOCATIONS || {})) {
      if (L.type !== "combat" || RPG.worldOfLoc?.(loc) !== w) continue;
      const foes = (L.enemies || []).filter(id => RPG.ENEMIES?.[id] && !RPG.ENEMIES[id].boss && !id.includes("_boss_"));
      if (!foes.length) continue;
      per.push(foes.reduce((a, id) => a + (RPG.ENEMIES[id].exp || 0), 0) / foes.length * ORDERS.questExp);
    }
    const mean = per.length ? per.reduce((a, x) => a + x, 0) / per.length : 0;
    return (baseCache[tier] = Math.max(1, Math.round(mean * ORDERS.killAmount)));
  }

  // ---------- Стан і оновлення ----------
  const pick = list => list[Math.floor(Math.random() * list.length)];
  function pickWeighted(pairs) {
    let r = Math.random() * pairs.reduce((a, p) => a + p[1], 0);
    for (const [v, w] of pairs) { r -= w; if (r < 0) return v; }
    return pairs[pairs.length - 1][0];
  }
  function makeOrders(save, st) {
    const top = maxOrderTier(save), seen = new Set(), out = [];
    for (let guard = 0; out.length < ORDERS.count && guard < 50; guard++) {
      const kind = pick(KIND_IDS), tier = 1 + Math.floor(Math.random() * top), key = kind + tier;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: "o" + st.nextId++, kind, tier });
    }
    return out;
  }
  function makeStar(save) {
    const top = maxOrderTier(save);
    return { kind: pick(KIND_IDS), tier: Math.max(1, top - Math.floor(Math.random() * 2)), rarity: pickWeighted(ORDERS.starRarity), done: false };
  }
  // Стан замовлень; сам оновлює список на початку проміжку й «зірковий» запит на початку доби
  function ordersState(save, now = Date.now()) {
    const story = (RPG.rootSave ? RPG.rootSave(save) : save).story ??= {};
    const st = story.orders && typeof story.orders === "object" ? story.orders : (story.orders = {});
    st.nextId = Math.max(1, Math.floor(Number(st.nextId)) || 1);
    st.done = Math.max(0, Math.floor(Number(st.done)) || 0);
    if (!Array.isArray(st.list)) st.list = [];
    st.list = st.list.filter(o => o && ORDER_KINDS[o.kind] && o.tier >= 1 && o.tier <= 7);
    const slot = slotOf(now), day = dayOf(now);
    if (st.slot !== slot) { st.slot = slot; st.list = makeOrders(save, st); }
    if (st.day !== day || !st.star || !ORDER_KINDS[st.star.kind]) { st.day = day; st.star = makeStar(save); }
    return st;
  }

  // ---------- Назви ----------
  const orderName = o => `${ORDER_KINDS[o.kind]?.name || o.kind}, тір ${o.tier}`;
  const rarityLabel = r => RPG.RARITIES?.[r]?.name || r;

  // ---------- Чи підходить річ і що за неї дадуть ----------
  // Причина, чому річ ref не годиться для замовлення o ("" — годиться)
  function orderRefuse(save, o, ref) {
    const id = RPG.refId ? RPG.refId(ref) : ref?.id, it = RPG.ITEMS?.[id];
    if (!it || !ORDER_KINDS[o.kind]?.match(it) || it.tier !== o.tier) return "Мерія замовляла іншу річ.";
    if (it.profSet || it.locked || it.quest) return "Комплекти професій і особливі речі Мерія не приймає.";
    if (!RPG.hasRarity?.(id)) return "Мерія приймає лише зброю й броню з рідкістю.";
    if (RPG.isUnid?.(ref)) return "Річ не розпізнана — спершу покажіть її оцінювачу Торгової гільдії.";
    const r = RPG.rarityOf(ref);
    if (r === "broken") return "Зламаних речей Мерія не приймає.";
    if (RPG.isItemLocked?.(ref)) return RPG.LOCKED_REASON || "Річ під замком.";
    if (o.rarity && RPG.RARITY_ORDER.indexOf(r) < RPG.RARITY_ORDER.indexOf(o.rarity)) return `Потрібна річ рідкості «${rarityLabel(o.rarity)}» або вищої.`;
    return "";
  }
  // Нагорода за річ ref: { exp, gold, mult, temper, exact }
  function orderReward(save, o, ref) {
    const r = RPG.rarityOf(ref), up = RPG.temperLevel ? RPG.temperLevel(ref) : 0;
    const exact = !!o.rarity && r === o.rarity;
    const mult = (ORDERS.mult[r] || 1) * (1 + up * ORDERS.temperPct / 100) * (exact ? ORDERS.starMult : 1);
    const exp = Math.round(orderBaseExp(o.tier) * mult);
    const gold = Math.max(1, RPG.refSellPrice(ref, save) - (RPG.runesSellPrice ? RPG.runesSellPrice(ref, save) : 0));
    return { exp, gold, mult: Math.round(mult * 100) / 100, temper: up, exact };
  }
  // Замовлення за id ("star" — «зірковий» запит)
  function findOrder(st, orderId) {
    if (orderId === "star") return st.star && !st.star.done ? { ...st.star, id: "star" } : null;
    return st.list.find(o => o.id === orderId) || null;
  }
  // Речі з інвентаря, які можна здати в замовлення: [{ index, ref, reward }] — найвигідніші спершу
  function orderCandidates(save, orderId, now = Date.now()) {
    const st = ordersState(save, now), o = findOrder(st, orderId);
    if (!o) return [];
    const inv = (RPG.rootSave ? RPG.rootSave(save) : save).inventory || [];
    const out = [];
    inv.forEach((ref, index) => { if (ref && !orderRefuse(save, o, ref)) out.push({ index, ref, reward: orderReward(save, o, ref) }); });
    return out.sort((a, b) => b.reward.exp - a.reward.exp || a.reward.gold - b.reward.gold);
  }
  // Скільки речей з інвентаря підходить хоч до одного замовлення
  function ordersReadyCount(save, now = Date.now()) {
    const st = ordersState(save, now);
    return [...st.list.map(o => o.id), ...(st.star && !st.star.done ? ["star"] : [])].filter(id => orderCandidates(save, id, now).length).length;
  }

  // ---------- Здати річ ----------
  // → { ok, order, name, exp, gold, runes: [id], heroes, levelUps, expText } або { ok: false, reason }
  function turnInOrder(save, orderId, invIndex, now = Date.now()) {
    const root = RPG.rootSave ? RPG.rootSave(save) : save;
    const st = ordersState(save, now), o = findOrder(st, orderId);
    if (!o) return { ok: false, reason: "Цього замовлення вже немає." };
    const inv = root.inventory || [], ref = inv[invIndex];
    if (!ref) return { ok: false, reason: "Порожня клітинка." };
    const why = orderRefuse(save, o, ref);
    if (why) return { ok: false, reason: why };
    const reward = orderReward(save, o, ref), name = RPG.itemFullName ? RPG.itemFullName(ref) : ref.id;
    const runes = (Array.isArray(ref.runes) ? ref.runes : []).filter(id => id && RPG.ITEMS?.[id]);
    inv.splice(invIndex, 1);
    // руни з гнізд — цілими назад; не вміщуються — річ лишається, замовлення теж
    const need = {};
    for (const id of runes) need[id] = (need[id] || 0) + 1;
    for (const [id, n] of Object.entries(need)) {
      if (RPG.fitQty(root, id, n) < n) {
        inv.splice(invIndex, 0, ref);
        return { ok: false, reason: `Руни з гнізд нікуди покласти: «${RPG.ITEMS[id].name}» не вміщується.` };
      }
    }
    for (const id of runes) RPG.addItem(root, id, 1);
    if (orderId === "star") st.star.done = true;
    else st.list = st.list.filter(x => x.id !== orderId);
    st.done++;
    root.character.gold += reward.gold;
    const g = RPG.grantPartyExp ? RPG.grantPartyExp(root, reward.exp) : { heroes: [], levelUps: RPG.addExp(root, reward.exp), text: `${reward.exp} EXP` };
    return { ok: true, order: o, name, exp: reward.exp, gold: reward.gold, exact: reward.exact, runes, heroes: g.heroes, levelUps: g.levelUps, expText: g.text };
  }

  Object.assign(RPG, {
    ORDERS, ORDER_KINDS, ordersState, ordersNextAt, starNextAt, maxOrderTier, orderBaseExp, orderName, orderRefuse, orderReward,
    orderCandidates, ordersReadyCount, turnInOrder
  });
})(window.RPG);
