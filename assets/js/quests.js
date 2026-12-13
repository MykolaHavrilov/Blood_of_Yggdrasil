// ============================================================
// quests.js — ЗАВДАННЯ ГІЛЬДІЇ АВАНТЮРИСТІВ
//
// Адміністратор гільдії пропонує 3 завдання; взяти можна до 3 одночасно,
// а з професією 2 рангу (після «Шлях професії») — до 10. Однакових завдань
// (та сама ціль, кількість і нагорода) — не більше 3.
//   kill  — убити N щурів / вовків (рахується після кожної перемоги)
//   bring — принести N хвостів / шкурок / шкур / іклів (забираються при здачі)
// Нагорода: досвід, золото, а за складніші — великі зілля здоров'я/мани.
// Відкрито світ 2+ — завдання найвищого відкритого світу й попереднього будуються з даних (worldTemplates):
//   «убити N ворогів у локації», «принести» частий матеріал; нагорода й зілля — за світом (світ 2 — ще й шаблони світу 1).
// Стан у сейві: save.quests = { offers, active, done, nextId }
//
// ОСОБЛИВЕ ЗАВДАННЯ «Час дослідити» (з 10 рівня головного героя) — 3 частини по черзі:
//   1) принести 100 щурячих шкурок → 10 000 EXP
//   2) принести по 100 вовчих іклів і вовчих шкур → 10 000 EXP, 100 середніх зілль здоров'я, 100 малих зілль мани
//   3) убити 70 слаймів → відкривається Дошка оголошень біля Мерії (найм у групу)
// Сам Центральний район (Мерія, Розпорядник Захар) відкритий з CENTRAL_MIN_LEVEL (6) рівня.
// Стан: save.story.explore = { part: 0 (не взято) | 1..3 (поточна частина) | 4 (виконано), kills,
//        announced: true — повідомлення про відкриття Дошки оголошень уже показано (поле в Артеміди приховане) }
//
// КВЕСТ «ШЛЯХ ПРОФЕСІЇ» (з 12 рівня Селянина, видає Адміністратор гільдії) — 3 гілки
//   (воїн / чародій / дух) по 10 невеликих завдань, нагорода — досвід (до 14 рівня 80%).
//   Професія — на 15 рівні, нагорода за весь шлях. Докладно — див. розділ «Шлях професії» нижче.
//   Квест видається лише тому, хто підходить хоча б під одну професію (data/classes.js →
//   requires.attrs — мінімум вкладених очок атрибутів); інакше — відмова і порада йти до Захара.
//
// Підключається ПІСЛЯ items.js / enemies.js і ДО character.js.
// ============================================================

(function (RPG) {
  const MAX_ACTIVE = 3;          // Селянин
  const MAX_ACTIVE_PRO = 10;     // з професією (ранг 2+)
  const MAX_SAME = 3;            // однакових завдань одночасно
  const MAX_OFFERS = 3;

  function maxActive(save) {
    return RPG.getClass(save.character.classId).tier > 1 ? MAX_ACTIVE_PRO : MAX_ACTIVE;
  }
  // Однакові завдання: та сама дія, ціль/предмет, кількість і нагорода
  function questKey(quest) {
    return JSON.stringify([quest.kind, quest.target, quest.item, quest.need, quest.reward]);
  }
  function sameCount(save, quest) {
    const key = questKey(quest);
    return state(save).active.filter(a => questKey(a) === key).length;
  }

  // Групи ворогів для «вбити N»
  const TARGETS = {
    rat:  { name: "щурів",  match: id => id.startsWith("rat"),  minLevel: 1 },
    wolf: { name: "вовків", match: id => id.startsWith("wolf"), minLevel: 3 },
    slime: { name: "слаймів", match: id => id.startsWith("slime"), minLevel: 6 },
    slime_king: { name: "Королів слайм", match: id => id === "slime_king", minLevel: 99 },
    white_wolf: { name: "білих вовків", match: id => id === "wolf3", minLevel: 99 },
    undead: { name: "нежиті", match: id => !!RPG.ENEMIES?.[id]?.undead, minLevel: 99 },
    ghoul: { name: "гулів", match: id => id === "ghoul", minLevel: 99 },
    // Темний ліс — завдання Відреченого («Шлях відреченого»)
    dk_spider: { name: "павуків", match: id => ["forest_spider", "web_hunter", "web_weaver"].includes(id), minLevel: 99 },
    dk_beast:  { name: "тіньових звірів", match: id => ["shadow_wolf", "werewolf", "pack_leader", "shadow_beast"].includes(id), minLevel: 99 },
    dk_marsh:  { name: "болотяних тварюк", match: id => ["bog_leech", "drowner", "will_wisp"].includes(id), minLevel: 99 },
    dk_ruins:  { name: "слуг відьминої вежі", match: id => ["cultist", "witch", "stone_golem"].includes(id), minLevel: 99 },
    dk_heart:  { name: "вартових Серця лісу", match: id => ["ancient_treant", "black_rider"].includes(id), minLevel: 99 }
  };

  // Шаблони: amounts — варіанти кількості; exp/gold — за 1 одиницю
  const TEMPLATES = [
    { kind: "kill",  target: "rat",  amounts: [5, 8, 12], exp: 4,  gold: 3 },
    { kind: "kill",  target: "wolf", amounts: [3, 5, 8],  exp: 25, gold: 8 },
    { kind: "bring", item: "rat_tail",  amounts: [5, 10, 15], exp: 2,  gold: 2, minLevel: 1 },
    { kind: "bring", item: "rat_skin",  amounts: [3, 6],      exp: 5,  gold: 4, minLevel: 1 },
    { kind: "bring", item: "wolf_pelt", amounts: [3, 5],      exp: 18, gold: 7, minLevel: 3 },
    { kind: "bring", item: "wolf_fang", amounts: [3, 5],      exp: 15, gold: 6, minLevel: 3 },
    { kind: "kill",  target: "slime", amounts: [3, 5, 8], exp: 40, gold: 10 },
    { kind: "bring", item: "slime_gel", amounts: [3, 6],      exp: 20, gold: 6, minLevel: 6 }
  ];

  function state(save) {
    save.quests ??= {};
    const q = save.quests;
    q.offers ??= [];
    q.active ??= [];
    q.done ??= 0;
    q.nextId ??= 1;
    q.bounties ??= [];      // нагороди за переможених чемпіонів (забрати в Адміністратора)
    return q;
  }

  function templateLevel(t) {
    return t.kind === "kill" ? TARGETS[t.target].minLevel : (t.minLevel || 1);
  }

  // ---------- Завдання світів 2–9: будуються з даних (локації, вороги, їхні матеріали) ----------
  // Артеміда пропонує завдання найвищого відкритого світу й одного попереднього (світ 1 — шаблони TEMPLATES).
  //   kill  — «Убити N ворогів у локації «…»» (звичайні вороги бойової локації, без боса); target: "loc:<id>"
  //   bring — матеріал, що падає зі звичайних ворогів світу досить часто: N ≈ 5 / 8 / 12 перемог; from — де шукати
  // Нагорода за одиницю: досвід — 60% досвіду ворога, золото — як із ворога; за матеріал — ×0,8 від перемог на одну річ.
  // Складніші завдання (2-га і 3-тя кількість) — 1–2 зілля тіру світу (як в алхімії: alchemy.js → ALCH_TIER_WORLD).
  const KILL_AMOUNTS = [5, 8, 12];
  const WORLD_POTION = { 1: "large", 2: "large", 3: "t4", 4: "t4", 5: "t5", 6: "t5", 7: "t6", 8: "t7", 9: "t8" };
  const isBossFoe = id => !!RPG.ENEMIES?.[id]?.boss || id.includes("_boss_");
  const locFoes = loc => (RPG.LOCATIONS?.[loc]?.enemies || []).filter(id => RPG.ENEMIES?.[id] && !isBossFoe(id));
  function locLabel(loc) {
    const L = RPG.LOCATIONS?.[loc];
    if (!L) return loc;
    const r = RPG.MAP_REGIONS?.[L.region]?.name;
    return r ? `${L.name} (${r})` : L.name;
  }
  // Ціль «убити»: з TARGETS або «loc:<id>» — будь-який звичайний ворог локації
  function targetOf(key) {
    if (TARGETS[key]) return TARGETS[key];
    if (String(key).startsWith("loc:")) {
      const loc = key.slice(4), foes = new Set(locFoes(loc));
      return { name: `ворогів у локації «${RPG.LOCATIONS?.[loc]?.name || loc}»`, match: id => foes.has(id), loc };
    }
    return { name: String(key), match: () => false };
  }
  // Найвищий відкритий світ (data/worlds.js → isWorldOpen)
  function topWorld(save) {
    let w = 1;
    for (let n = 2; n <= 9; n++) { if (RPG.isWorldOpen?.(save, n)?.ok) w = n; else break; }
    return w;
  }
  function worldTemplates(save, w) {
    const lvl = save.character.level, out = [], mats = {};
    for (const [loc, L] of Object.entries(RPG.LOCATIONS || {})) {
      if (L.type !== "combat" || RPG.worldOfLoc(loc) !== w || (L.minLevel || 1) > lvl) continue;
      const foes = locFoes(loc);
      if (!foes.length) continue;
      const avg = f => foes.reduce((a, id) => a + f(RPG.ENEMIES[id]), 0) / foes.length;
      const exp = Math.round(avg(e => e.exp || 0) * 0.6);
      const gold = Math.round(avg(e => ((e.gold?.[0] || 0) + (e.gold?.[1] || 0)) / 2));
      out.push({ kind: "kill", target: "loc:" + loc, amounts: KILL_AMOUNTS, exp, gold, world: w });
      const per = {};   // скільки матеріалу в середньому за одну перемогу на цій локації
      for (const id of foes) for (const d of RPG.ENEMIES[id].loot || []) {
        if (RPG.ITEMS[d.id]?.type !== "material" || RPG.ITEMS[d.id].essence) continue;   // есенції стихій — для зачарування, не для завдань
        per[d.id] = (per[d.id] || 0) + (d.chance ?? 1) * (((d.qty?.[0] ?? 1) + (d.qty?.[1] ?? 1)) / 2) / foes.length;
      }
      for (const [id, p] of Object.entries(per)) if (!mats[id] || mats[id].p < p) mats[id] = { p, loc, exp, gold };
    }
    for (const [id, m] of Object.entries(mats)) {
      const amounts = [...new Set(KILL_AMOUNTS.map(k => Math.round(k * m.p)).filter(n => n >= 2))];
      if (amounts.length < 2) continue;   // надто рідкісний матеріал
      out.push({ kind: "bring", item: id, from: m.loc, amounts, exp: Math.round(m.exp / m.p * 0.8), gold: Math.round(m.gold / m.p * 0.8), world: w });
    }
    return out;
  }
  // Шаблони, з яких Артеміда зараз бере завдання
  function questPool(save) {
    const base = TEMPLATES.filter(t => templateLevel(t) <= save.character.level);
    const w = topWorld(save);
    if (w <= 1) return base;
    const pool = [...worldTemplates(save, w), ...(w > 2 ? worldTemplates(save, w - 1) : [])];
    if (w === 2) pool.push(...base);
    return pool.length ? pool : base;
  }
  // Де виконувати завдання (для Гільдії й журналу): "" — світ 1
  function questWhere(quest) {
    if (quest.kind === "kill") { const loc = targetOf(quest.target).loc; return loc ? locLabel(loc) : ""; }
    return quest.from ? `${locLabel(quest.from)}: ${locFoes(quest.from).map(id => RPG.ENEMIES[id].name).join(", ")}` : "";
  }

  function makeQuest(save) {
    const q = state(save);
    const pool = questPool(save);
    const t = pool[Math.floor(Math.random() * pool.length)];
    const ai = Math.floor(Math.random() * t.amounts.length);
    const n = t.amounts[ai];
    const quest = {
      id: "q" + q.nextId++,
      kind: t.kind, target: t.target || null, item: t.item || null,
      need: n, have: 0,
      reward: { exp: t.exp * n, gold: t.gold * n, items: [] }
    };
    if (t.world) quest.world = t.world;
    if (t.from) quest.from = t.from;
    // Соло-завдання (SOLO_QUEST): лише «убити» і лише коли вже відкрито найм — ціль удвічі менша, нагорода ×1,5
    if (quest.kind === "kill" && isHiringOpen(save) && Math.random() < SOLO_QUEST.chance) {
      quest.solo = true;
      quest.need = Math.max(1, Math.ceil(n * SOLO_QUEST.need));
      quest.reward.exp = Math.round(quest.reward.exp * SOLO_QUEST.reward);
      quest.reward.gold = Math.round(quest.reward.gold * SOLO_QUEST.reward);
    }
    // Складніші завдання — зілля тіру світу (світи 1–2 — великі)
    if (ai >= 1) {
      const tier = WORLD_POTION[t.world || 1];
      const potion = `potion_${Math.random() < 0.5 ? "hp" : "mp"}_${tier}`;
      quest.reward.items.push({ id: potion, qty: ai });   // 1 або 2
    }
    return quest;
  }

  // ---------- Зірки завдань Артеміди (пункт 12 плану бойових механік; рішення користувача 2026-12-12) ----------
  // Завдання беруть на 1, 2 або 3 зірки; змінити потім не можна — лише відмовитись. Узяті до v0.9.62 — 1 зірка.
  //   цілей (убити / принести) ×1 / ×1,5 / ×2; досвід і золото ×1 / ×2 / ×3; 3 зірки — ще зілля світу (WORLD_POTION);
  //   «убити» на 2–3 зірки: поки завдання взяте, усі проходи на локації завдання — «Важкий бій» (maze.js → ENCOUNTER.types.hard,
  //     там і досвід та шанс здобичі ×1,4); данжі й експедиції — без змін; «принести» — лише більше предметів;
  //   «убити» на 3 зірки: коли лічильник повний, у наступному бою на локації — ватажок-чемпіон; перемога над ним довершує завдання;
  //   3 зірки — лише з професією (Селянину — до 2).
  const QUEST_STARS = { need: [1, 1.5, 2], reward: [1, 2, 3], hardFrom: 2, leaderAt: 3, encounter: "hard" };
  // Соло-завдання Артеміди (етап 5 плану «Тактика і друга група»; рішення користувача 2026-12-13): «убити» з шансом chance
  //   буває «соло» — перемоги зараховуються, лише коли в групі один герой (party.js → isSolo; напарників можна лишити
  //   в гостьовій кімнаті дому); ціль ×need, досвід і золото ×reward (зірки — поверх цього)
  const SOLO_QUEST = { chance: 0.2, need: 0.5, reward: 1.5 };
  const SOLO_HINT = "Соло: зараховуються лише перемоги, коли в групі один герой. Напарників можна лишити в гостьовій кімнаті власного дому.";
  const starsOf = quest => Math.min(3, Math.max(1, Math.floor(quest?.stars || 1)));
  const maxStars = save => (save.character.classId === RPG.DEFAULT_CLASS ? 2 : 3);
  // Завдання на stars зірок з пропозиції (пропозиція — 1 зірка); нова копія, пропозиція не змінюється
  function starQuest(quest, stars) {
    const s = Math.min(3, Math.max(1, Math.floor(stars) || 1));
    const out = { ...quest, reward: { ...quest.reward, items: quest.reward.items.map(it => ({ ...it })) }, stars: s };
    if (s === 1) return out;
    out.need = Math.max(quest.need + 1, Math.round(quest.need * QUEST_STARS.need[s - 1]));
    if (out.reward.exp != null) out.reward.exp = Math.round(quest.reward.exp * QUEST_STARS.reward[s - 1]);
    out.reward.gold = Math.round(quest.reward.gold * QUEST_STARS.reward[s - 1]);
    if (s >= 3) {
      // здоров'я чи мана — за номером завдання (у підказці Гільдії те саме, що дадуть)
      const potion = `potion_${Number(String(quest.id).replace(/\D/g, "")) % 2 ? "mp" : "hp"}_${WORLD_POTION[quest.world || 1]}`;
      const same = out.reward.items.find(it => it.id === potion);
      if (same) same.qty++; else out.reward.items.push({ id: potion, qty: 1 });
    }
    return out;
  }
  // Бойові локації завдання «убити»: ціль «loc:<id>» — ця локація; ціль із TARGETS (світ 1) — усі, де такі вороги є
  function questLocs(quest) {
    if (quest.kind !== "kill") return [];
    const t = targetOf(quest.target);
    if (t.loc) return [t.loc];
    return Object.keys(RPG.LOCATIONS || {}).filter(loc => RPG.LOCATIONS[loc].type === "combat" && locFoes(loc).some(t.match));
  }
  const leaderPending = quest => quest.kind === "kill" && starsOf(quest) >= QUEST_STARS.leaderAt && quest.have >= quest.need && !quest.leader;
  // Тип бою проходу на локації loc (maze.js → locationFoes): "hard", поки взяте «убити» на 2–3 зірки тут; інакше null
  function questEncounter(save, loc) {
    return state(save).active.some(q => starsOf(q) >= QUEST_STARS.hardFrom && questLocs(q).includes(loc)) ? QUEST_STARS.encounter : null;
  }
  // Ватажок-чемпіон на панелі ворогів (maze.js → locationFoes): завдання на 3 зірки тут із повним лічильником —
  //   { match } (хто годиться у ватажки), інакше null
  function questLeaderAt(save, loc) {
    const q = state(save).active.find(x => leaderPending(x) && questLocs(x).includes(loc));
    return q ? { match: targetOf(q.target).match, title: questTitle(q) } : null;
  }

  function fillOffers(save) {
    const q = state(save);
    // Відкрито світ 3+: пропозиції зі старіших світів Артеміда замінює новими
    const w = topWorld(save);
    if (w >= 3) q.offers = q.offers.filter(o => (o.world || 1) >= w - 1);
    while (q.offers.length < MAX_OFFERS) q.offers.push(makeQuest(save));
    return q.offers;
  }

  function questTitle(quest) {
    if (quest.kind === "kill") return `Убити ${quest.need} ${targetOf(quest.target).name}`;
    return `Принести: ${RPG.ITEMS[quest.item].name} × ${quest.need}`;
  }

  function questProgress(save, quest) {
    if (quest.kind === "kill") return Math.min(quest.have, quest.need);
    // Кілька «принести» того самого предмета: речі в торбі ділять по черзі — спершу старшому завданню,
    // інакше обидва показували б «готово», а здати вдалося б лише одне
    let reserved = 0;
    for (const a of state(save).active) {
      if (a.id === quest.id) break;
      if (a.kind === "bring" && a.item === quest.item) reserved += a.need;
    }
    return Math.min(Math.max(0, RPG.countItem(save, quest.item) - reserved), quest.need);
  }

  // Дві групи (groups.js): завдання з позначкою grp — лише для своєї групи; без позначки — для будь-якої
  const ownGroup = (save, quest) => !quest.grp || !RPG.hasSecondGroup?.(save) || quest.grp === RPG.activeGroup(save);

  function isComplete(save, quest) {
    return questProgress(save, quest) >= quest.need && !leaderPending(quest);
  }

  function describeReward(r) {
    const parts = r.exp == null ? [`${r.gold} золота`] : [`${r.exp} EXP`, `${r.gold} золота`];
    for (const it of r.items) parts.push(`${RPG.ITEMS[it.id].name} × ${it.qty}`);
    return parts.join(", ");
  }

  // stars — 1…3 (QUEST_STARS); 3 — лише з професією
  function acceptQuest(save, questId, stars = 1) {
    const q = state(save);
    const s = Math.floor(Number(stars)) || 1;
    if (s < 1 || s > 3) return { ok: false, reason: "Складність — від 1 до 3 зірок." };
    if (s > maxStars(save)) return { ok: false, reason: "Завдання на 3 зірки Артеміда дає лише героям з професією." };
    const max = maxActive(save);
    if (q.active.length >= max) return { ok: false, reason: `Можна мати не більше ${max} завдань.` };
    const i = q.offers.findIndex(o => o.id === questId);
    if (i < 0) return { ok: false, reason: "Завдання вже немає." };
    if (sameCount(save, q.offers[i]) >= MAX_SAME) {
      return { ok: false, reason: `Дубль квестів обмежений ${MAX_SAME} шт. — таких завдань у вас уже ${MAX_SAME}.` };
    }
    const [offer] = q.offers.splice(i, 1);
    const quest = starQuest(offer, s);
    if (RPG.hasSecondGroup?.(save)) quest.grp = RPG.activeGroup(save);   // дві групи (groups.js): завдання зараховується лише групі, що взяла
    q.active.push(quest);
    fillOffers(save);
    return { ok: true, quest };
  }

  function abandonQuest(save, questId) {
    const q = state(save);
    const i = q.active.findIndex(o => o.id === questId);
    if (i < 0) return { ok: false, reason: "Завдання немає." };
    q.active.splice(i, 1);
    return { ok: true };
  }

  // Повертає { ok, quest, levelUps }
  function turnInQuest(save, questId) {
    const q = state(save);
    const i = q.active.findIndex(o => o.id === questId);
    if (i < 0) return { ok: false, reason: "Завдання немає." };
    const quest = q.active[i];
    if (!ownGroup(save, quest)) return { ok: false, reason: `Це завдання взяла група ${quest.grp} — здати його може лише вона.` };
    if (!isComplete(save, quest)) return { ok: false, reason: "Завдання ще не виконане." };
    if (quest.kind === "bring") RPG.removeItem(save, quest.item, quest.need);
    q.active.splice(i, 1);
    q.done++;
    save.character.gold += quest.reward.gold;
    for (const it of quest.reward.items) RPG.addItem(save, it.id, it.qty);
    const g = grantPartyExp(save, quest.reward.exp);
    return { ok: true, quest, levelUps: g.levelUps, heroes: g.heroes, expText: g.text };
  }

  // Після перемоги над ворогом. Повертає рядки прогресу для повідомлення.
  // members — хто бився (рішення користувача 2026-12-02: квести окремих героїв рахують вбивство лише учасникам бою).
  //   Експедиція передає свою групу (expedition.js); без members — герої вдома (ті, що в експедиції, тут не б'ються).
  //   Спільні квести сейву (Гільдія, доручення NPC, сюжетні) рахуються як раніше.
  function questOnKill(save, enemyId, members = null, opts = {}) {   // opts.champion — ворог був чемпіоном (квести другої професії: шанс предмета)
    const q = state(save);
    const lines = [];
    for (const quest of q.active) {
      if (quest.kind !== "kill" || !targetOf(quest.target).match(enemyId)) continue;
      if (quest.solo && !RPG.isSolo?.(save)) continue;   // соло-завдання — лише коли в групі один герой
      if (!ownGroup(save, quest)) continue;              // завдання іншої групи (groups.js)
      if (quest.have < quest.need) {
        quest.have++;
        lines.push(`${questTitle(quest)}: ${quest.have}/${quest.need}`);
      } else if (leaderPending(quest) && opts.champion && opts.loc && questLocs(quest).includes(opts.loc)) {
        // 3 зірки: чемпіон цілі на локації завдання після повного лічильника — ватажок
        quest.leader = true;
        lines.push(`${questTitle(quest)}: ватажка переможено`);
      }
    }
    // Квест професії: частина «убити» — кожному учасникові бою, у кого зараз таке завдання
    members ??= (RPG.partyMembers ? RPG.partyMembers(save) : [save]).filter(ms => !RPG.isAway?.(ms));
    for (const ms of members) {
      const ps = professionState(ms);
      const ppart = !ps.result && branchOf(ms)?.parts[ps.part - 1];
      if (ppart?.kill && TARGETS[ppart.kill.target].match(enemyId) && ps.kills < ppart.kill.need) {
        ps.kills++;
        const who = (RPG.partySize?.(save) || members.length) > 1 ? `${ms.character.name}, ` : "";
        lines.push(`«${who}${professionName(ms)}»: ${TARGETS[ppart.kill.target].name} ${ps.kills}/${ppart.kill.need}`);
      }
    }
    // Квести другої професії (prof2.js): вбивства й квестові предмети — учасникам, у кого таке завдання
    lines.push(...(RPG.p2OnKill?.(save, enemyId, members, opts) || []));
    lines.push(...(RPG.secondOnKill?.(save, enemyId) || []));   // «Друга дружина»: бос данжу Свартальвгейму (groups.js)
    // Квест капітана варти: частина «убити»
    const gs = gateState(save);
    const gpart = GATE.parts[gs.part - 1];
    if (gpart?.kill && TARGETS[gpart.kill.target].match(enemyId) && gs.kills < gpart.kill.need) {
      gs.kills++;
      lines.push(`«${GATE.name}»: ${TARGETS[gpart.kill.target].name} ${gs.kills}/${gpart.kill.need}`);
    }
    // «Шлях відреченого» (секретний квест Шамана потойбіччя): доручення «убити»
    const sh = shamanState(save);
    const stask = shamanTask(sh);
    if (stask?.kind === "kill" && TARGETS[stask.target].match(enemyId) && sh.kills < stask.need) {
      sh.kills++;
      lines.push(`«${SHAMAN.name}»: ${TARGETS[stask.target].name} ${sh.kills}/${stask.need}`);
    }
    // …і квестові предмети доручення (SHAMAN_RELIC): лише з указаних ворогів, не більше потрібного
    const relic = stask?.kind === "bring" && SHAMAN_RELIC[stask.item];
    if (relic && shamanDropFrom(relic.drop, enemyId)) {
      const have = RPG.countItem(save, stask.item);
      if (have < stask.need && Math.random() < (relic.drop.chance ?? 1)) {
        if (RPG.fitQty(save, stask.item, 1) >= 1) {
          RPG.addItem(save, stask.item, 1);
          lines.push(`«${SHAMAN.name}»: ${RPG.ITEMS[stask.item].name} ${have + 1}/${stask.need}`);
        } else lines.push(`«${SHAMAN.name}»: ${RPG.ITEMS[stask.item].name} пропав — інвентар повний`);
      }
    }
    // Особливе завдання: частина «убити»
    const st = storyState(save);
    const part = EXPLORE.parts[st.part - 1];
    if (part?.kill && TARGETS[part.kill.target].match(enemyId) && st.kills < part.kill.need) {
      st.kills++;
      lines.push(`«${EXPLORE.name}»: ${TARGETS[part.kill.target].name} ${st.kills}/${part.kill.need}`);
    }
    // Доручення Скруджа: з кожного Короля слайм — корона (100%), доки їх менше 10 і не минула година
    if (enemyId === SCROOGE.target && !scroogeTick(save) && scroogeState(save).stage === "hunt") {
      const have = scroogeCrowns(save);
      if (have < SCROOGE.kills) {
        if (RPG.fitQty(save, SCROOGE.crown, 1) >= 1) {
          RPG.addItem(save, SCROOGE.crown, 1);
          lines.push(`«${SCROOGE.name}»: ${RPG.ITEMS[SCROOGE.crown].name} ${have + 1}/${SCROOGE.kills}`);
        } else lines.push(`«${SCROOGE.name}»: ${RPG.ITEMS[SCROOGE.crown].name} пропала — інвентар повний`);
      }
    }
    // Особливі доручення NPC світів 1–9 (commissions.js) і Загорнутий молот
    lines.push(...(RPG.commOnKill?.(save, enemyId) || []));
    return lines;
  }

  // ---------- Особливе завдання «Час дослідити» ----------
  const EXPLORE = {
    name: "Час дослідити",
    minLevel: 10,
    parts: [
      { title: "Урожай на Фермі",
        text: "Фермерам треба зібрати врожай, але поля заполонили щури. Знищіть їх і принесіть як доказ 100 щурячих шкурок.",
        bring: [{ id: "rat_skin", qty: 100 }],
        reward: { exp: 10000, items: [] } },
      { title: "Вовча загроза",
        text: "Вовки з Лісової стежки нападають на мандрівників. Вполюйте їх і принесіть по 100 вовчих іклів і вовчих шкур.",
        bring: [{ id: "wolf_fang", qty: 100 }, { id: "wolf_pelt", qty: 100 }],
        reward: { exp: 10000, items: [{ id: "potion_hp_medium", qty: 100 }, { id: "potion_mp_small", qty: 100 }] } },
      { title: "Слизова печера",
        text: "У Печері в лісі розплодилися слайми. Знищіть 70 слаймів (будь-яких, і Короля теж).",
        kill: { target: "slime", need: 70 },
        reward: { exp: 0, items: [], unlock: "center" } }
    ],
    finale: "«Ви довели, що на вас можна покластися. Біля Мерії в Центральному районі є Дошка оголошень — " +
            "там інші авантюристи шукають собі напарників, щоб об'єднатися в групу. Тепер і вам там можна шукати товаришів.»"
  };

  function storyState(save) {
    save.story ??= {};
    save.story.explore ??= { part: 0, kills: 0 };
    return save.story.explore;
  }

  // Центральний район (Мерія, Розпорядник Захар) — з 6 рівня головного героя
  const CENTRAL_MIN_LEVEL = 6;
  // Дошка оголошень (найм у групу) — після завершення «Час дослідити»
  function isHiringOpen(save) {
    return storyState(save).part > EXPLORE.parts.length;
  }
  function isCentralOpen(save) {
    return save.character.level >= CENTRAL_MIN_LEVEL || isHiringOpen(save);
  }

  // Що показати в Адміністратора: null — ще зарано (рівень < 10)
  function exploreInfo(save) {
    const st = storyState(save);
    if (st.part === 0 && save.character.level < EXPLORE.minLevel) return null;
    const total = EXPLORE.parts.length;
    if (st.part > total) return { done: true, st, total };
    if (st.part === 0) return { canStart: true, st, total };
    const part = EXPLORE.parts[st.part - 1];
    const progress = part.bring
      ? part.bring.map(b => ({ label: RPG.ITEMS[b.id].name, have: Math.min(RPG.countItem(save, b.id), b.qty), need: b.qty }))
      : [{ label: "Убито " + TARGETS[part.kill.target].name, have: Math.min(st.kills, part.kill.need), need: part.kill.need }];
    return { st, total, part, index: st.part, progress, complete: progress.every(p => p.have >= p.need) };
  }

  function describeExploreReward(part, noExp = false) {
    const r = part.reward;
    const out = [];
    if (r.exp && !noExp) out.push(`${r.exp} EXP`);
    for (const it of r.items) out.push(`${RPG.ITEMS[it.id].name} × ${it.qty}`);
    if (r.unlock === "center") out.push("Дошка оголошень біля Мерії (найм у групу)");
    return out.join(", ");
  }

  function startExplore(save) {
    const info = exploreInfo(save);
    if (!info?.canStart) return { ok: false, reason: "Особливе завдання зараз не можна взяти." };
    info.st.part = 1;
    info.st.kills = 0;
    return { ok: true };
  }

  // Здати поточну частину. Повертає { ok, part, levelUps, finished }
  function turnInExplore(save) {
    const info = exploreInfo(save);
    if (!info || !info.part) return { ok: false, reason: "Немає активної частини завдання." };
    if (!info.complete) return { ok: false, reason: "Частина завдання ще не виконана." };
    const part = info.part;
    for (const b of part.bring || []) RPG.removeItem(save, b.id, b.qty);
    for (const it of part.reward.items) RPG.addItem(save, it.id, it.qty);
    const g = part.reward.exp ? grantPartyExp(save, part.reward.exp) : { levelUps: [], heroes: [], text: "" };
    info.st.part++;
    info.st.kills = 0;
    return { ok: true, part, levelUps: g.levelUps, heroes: g.heroes, expText: g.text, finished: info.st.part > EXPLORE.parts.length };
  }

  // ---------- Квест «Шлях професії» ----------
  // Три гілки з різними назвами й завданнями (branch):
  //   warrior — «Шлях воїна» (Воїн, Лицар, Берсерк, Розбійник, Мисливець, Паладин)
  //   mage    — «Шлях чародія» (маги вогню, води, вітру, землі)
  //   spirit  — «Шлях духу» (Жрець, Монах)
  // Квест береться з PROFESSION_QUEST_LEVEL (12) рівня Селянина; гілку визначають професії, під які герой
  // підходить (data/classes.js → requires.attrs); якщо підходить під кілька гілок — обирає сам.
  // 10 невеликих завдань по черзі. Нагорода за кожне — лише досвід, і рахується вона в момент здачі:
  //   після завдання i герой має опинитися в точці startExp + (END − startExp) × weight(i),
  //   де END — 14 рівень і 80% (PROFESSION_END), тож досвід з монстрів, убитих дорогою, уже врахований.
  //   Після 10-го завдання герой рівно на 14 рівні 80% (якщо не набив більше сам — тоді мінімум MIN_REWARD).
  // Нагороди НЕ показуються до здачі. Нагорода за весь шлях (11-й крок, з PROFESSION_LEVEL — 15 рівня):
  //   досвід до 15 рівня і нова професія (з професій гілки, під які герой підходить; вибір — за гравцем).
  // Стан: { part: 0 | 1..10 | 11 (усе виконано, лишилось завершити), kills,
  //        branch, startExp, rewards: [EXP за кожне], result: ID професії (квест завершено) }
  //   Головний герой — save.story.profession; напарник — його character.profQuest (party.js → memberSave).
  // КОЖЕН ГЕРОЙ ГРУПИ проходить шлях сам: усі функції нижче приймають «вигляд» героя (memberSave),
  //   умови й гілки — за його власними вкладеними атрибутами, професію обирає гравець для кожного окремо.
  //   Кілька героїв можуть іти шляхом одночасно: убиті групою вороги зараховуються кожному, у кого таке
  //   завдання (questOnKill); речі «принести» кожен здає окремо зі спільного інвентаря.
  const PROFESSION_QUEST_LEVEL = 12;
  const PROFESSION_END = { level: 14, pct: 0.8 };
  const PROFESSION_WEIGHTS = [6, 7, 8, 9, 10, 10, 11, 12, 13, 14];   // частки (%) шляху 12 → 14,80% для завдань 1–10
  const PROFESSION_MIN_REWARD = 1000;
  const k = (target, need) => ({ kill: { target, need } });
  const br = (id, qty) => ({ bring: [{ id, qty }] });
  const PROFESSION_BRANCHES = {
    warrior: {
      name: "Шлях воїна: Гарт Перуна",
      classes: ["warrior", "knight", "berserker", "rogue", "hunter", "paladin"],
      intro: "«Перун не дає меча тому, хто не тримав його в бурю. Пройди десять випробувань — і гільдія визнає тебе воїном.»",
      parts: [
        { title: "Перша кров", text: "«Вовки знову підходять до Лісової стежки. Убий 15 — подивимось, як ти тримаєш зброю.»", ...k("wolf", 15) },
        { title: "Шкури для щитів", text: "«Щитникам Застави бракує шкіри на обтяжку. Принеси 10 вовчих шкур.»", ...br("wolf_pelt", 10) },
        { title: "Вартовий льоху", text: "«Щури підточують комори з харчами для варти. Убий 20 — це теж служба.»", ...k("rat", 20) },
        { title: "Ікла на обереги", text: "«Воїни Перуна носять вовчі ікла на шиї — на удачу в бою. Принеси 10.»", ...br("wolf_fang", 10) },
        { title: "Слизька загроза", text: "«Із Печери в лісі лізуть слайми. Зачисти 15, поки не дісталися до стежки.»", ...k("slime", 15) },
        { title: "Біла зграя", text: "«Білі вовки — найсильніші в лісі. Убий 10, і про тебе заговорять у гільдії.»", ...k("white_wolf", 10) },
        { title: "Броня з білого хутра", text: "«Біле хутро тримає холод і удар. Принеси 6 білих вовчих шкур для зброярні.»", ...br("white_pelt", 6) },
        { title: "Печерний дозор", text: "«Стань у дозор у Печері в лісі й винищ 20 слаймів.»", ...k("slime", 20) },
        { title: "Слиз для гарту", text: "«Ковалі гартують клинки в слизу — так кажуть старі майстри. Принеси 15.»", ...br("slime_gel", 15) },
        { title: "Корона слизу", text: "«Останнє випробування: здолай Короля слайм. Хто переміг короля — той воїн.»", ...k("slime_king", 1) }
      ]
    },
    mage: {
      name: "Шлях чародія: Таємниці Велеса",
      classes: ["mage_fire", "mage_water", "mage_wind", "mage_earth"],
      intro: "«Велес відкриває таємниці лише терплячим. Десять доручень — і ти доторкнешся до стихій.»",
      parts: [
        { title: "Збір реагентів", text: "«Для першого обряду потрібен слиз — найчистіша волога печери. Принеси 10.»", ...br("slime_gel", 10) },
        { title: "Хвости для зілля", text: "«Щурячі хвости — основа зілля прозріння. Принеси 15.»", ...br("rat_tail", 15) },
        { title: "Нічні голоси", text: "«Вовче виття заважає слухати знаки. Убий 15 вовків на Лісовій стежці.»", ...k("wolf", 15) },
        { title: "Ікла місяця", text: "«Вовчі ікла вбирають місячне світло. Принеси 8 для амулетів-фокусів.»", ...br("wolf_fang", 8) },
        { title: "Слиз, що світиться", text: "«Слайми печери сповнені дикої сили. Розвій 15 — і відчуєш, як вона тече крізь тебе.»", ...k("slime", 15) },
        { title: "Шкурки для сувоїв", text: "«Писати закляття треба на шкурі, а не на папері. Принеси 8 щурячих шкурок.»", ...br("rat_skin", 8) },
        { title: "Холод білого вовка", text: "«У білих вовках живе зимова стихія. Убий 8 і запам'ятай той холод.»", ...k("white_wolf", 8) },
        { title: "Сувій на білому хутрі", text: "«Найсильніші сувої пишуть на білому хутрі. Принеси 5 білих вовчих шкур.»", ...br("white_pelt", 5) },
        { title: "Чиста печера", text: "«Очисти Печеру в лісі: розвій 20 слаймів.»", ...k("slime", 20) },
        { title: "Серце слизу", text: "«Король слайм носить у собі серце печери. Здолай його — і стихії відгукнуться на твій поклик.»", ...k("slime_king", 1) }
      ]
    },
    spirit: {
      name: "Шлях духу: Світло Даждьбога",
      classes: ["priest", "monk"],
      intro: "«Сила духу — у служінні. Допоможи людям Застави десять разів — і Даждьбог дасть тобі своє світло.»",
      parts: [
        { title: "Тиша ферми", text: "«Щури не дають спокою людям на Фермі. Прожени 20.»", ...k("rat", 20) },
        { title: "Дари для Храму", text: "«Храм збирає шкурки, щоб зігріти біженців. Принеси 10 щурячих шкурок.»", ...br("rat_skin", 10) },
        { title: "Захист пастухів", text: "«Вовки ріжуть худобу. Убий 15 — пастухи помоляться за тебе.»", ...k("wolf", 15) },
        { title: "Шкури для бідних", text: "«Наближається зима. Принеси 10 вовчих шкур для тих, хто втратив дім.»", ...br("wolf_pelt", 10) },
        { title: "Очищення печери", text: "«Печера в лісі гниє від слизу. Очисти її від 15 слаймів.»", ...k("slime", 15) },
        { title: "Ікла для оберегів", text: "«Жерці роблять з вовчих іклів обереги для дітей. Принеси 8.»", ...br("wolf_fang", 8) },
        { title: "Білий звір", text: "«Білі вовки нападають уже й на подорожніх. Зупини 8.»", ...k("white_wolf", 8) },
        { title: "Слиз для свічок", text: "«Зі слизу печери виходять свічки, що горять усю ніч. Принеси 12 для Храму.»", ...br("slime_gel", 12) },
        { title: "Біле хутро для вівтаря", text: "«Вівтар Даждьбога вкривають білим хутром. Принеси 5 білих вовчих шкур.»", ...br("white_pelt", 5) },
        { title: "Король у темряві", text: "«У глибині печери сидить Король слайм — від нього вся гниль. Здолай його.»", ...k("slime_king", 1) }
      ]
    }
  };
  const PROFESSION_TOTAL = 10;
  const PROFESSION = { name: "Шлях професії", branches: PROFESSION_BRANCHES, total: PROFESSION_TOTAL };

  function professionState(save) {
    let st;
    if (save.memberIndex) st = save.character.profQuest ??= { part: 0, kills: 0, result: null };   // напарник
    else { save.story ??= {}; st = save.story.profession ??= { part: 0, kills: 0, result: null }; }
    // Старі збереження: квест з 2 частин без гілки — починається заново (професію, якщо вже отримана, не чіпаємо)
    if (!st.result && st.part > 0 && !st.branch) { st.part = 0; st.kills = 0; }
    st.rewards ??= [];
    return st;
  }
  function branchOf(save) { return PROFESSION_BRANCHES[professionState(save).branch] || null; }
  // Назва квесту для героя (до вибору гілки — загальна)
  function professionName(save) { return branchOf(save)?.name || PROFESSION.name; }
  // Гілки, під які герой зараз підходить
  function professionBranches(save) {
    const ok = RPG.eligibleProfessions(save);
    return Object.keys(PROFESSION_BRANCHES).filter(b => PROFESSION_BRANCHES[b].classes.some(c => ok.includes(c)));
  }
  // Досвід, у якому має опинитися герой після завдання index (1..10)
  function professionCheckpoint(save, index) {
    const st = professionState(save);
    const table = RPG.getClass(save.character.classId).levelTable;
    const lo = RPG.expForLevel(table, PROFESSION_END.level), hi = RPG.expForLevel(table, PROFESSION_END.level + 1);
    const end = Math.round(lo + (hi - lo) * PROFESSION_END.pct);
    const start = Math.min(st.startExp ?? save.character.exp, end);
    const w = PROFESSION_WEIGHTS.slice(0, index).reduce((a, b) => a + b, 0) / 100;
    return Math.round(start + (end - start) * w);
  }

  // null — квест ще не доступний (не Селянин або рівень < 12)
  function professionInfo(save) {
    const st = professionState(save);
    const total = PROFESSION_TOTAL;
    const ch = save.character;
    if (st.result) return { done: true, st, total, result: st.result };
    if (st.part === 0) {
      if (ch.classId !== RPG.DEFAULT_CLASS || ch.level < PROFESSION_QUEST_LEVEL) return null;
      return { canStart: true, st, total, branches: professionBranches(save) };
    }
    const branch = branchOf(save);
    if (st.part > total) {
      // Усі 10 завдань виконано — лишилось завершити шлях (з 15 рівня — або досвід доллється нагородою)
      return { final: true, st, total, branch, complete: true };
    }
    const part = branch.parts[st.part - 1];
    const progress = part.bring
      ? part.bring.map(b => ({ label: RPG.ITEMS[b.id].name, have: Math.min(RPG.countItem(save, b.id), b.qty), need: b.qty }))
      : [{ label: "Убито " + TARGETS[part.kill.target].name, have: Math.min(st.kills, part.kill.need), need: part.kill.need }];
    return { st, total, branch, part, index: st.part, progress, complete: progress.every(p => p.have >= p.need) };
  }

  // Відмова, якщо герой не підходить під жодну професію (умови — data/classes.js → requires.attrs)
  const PROFESSION_REFUSE = "«Не бачу в тобі жодного шляху — сили розкидані навмання. Піди до Розпорядника Захара в Мерії " +
    "(Центральний район): він підкаже, як виправити твої характеристики, а тоді повертайся.»";

  // branch — обрана гілка; якщо гілок кілька, а вибору ще немає — { ok: false, choose: [ids] }
  function startProfession(save, branch = null) {
    const info = professionInfo(save);
    if (!info?.canStart) return { ok: false, reason: `Квест доступний Селянину з ${PROFESSION_QUEST_LEVEL} рівня.` };
    const can = professionBranches(save);
    if (!can.length) return { ok: false, refused: true, reason: PROFESSION_REFUSE };
    if (!branch && can.length === 1) branch = can[0];
    if (!branch || !can.includes(branch)) return { ok: false, choose: can };
    Object.assign(info.st, { part: 1, kills: 0, branch, startExp: save.character.exp, rewards: [] });
    return { ok: true, branch, name: PROFESSION_BRANCHES[branch].name };
  }

  // Здати завдання 1–10 → { ok, finished: false, exp, levelUps, allDone }
  // Завершити шлях (після 10-го) → потрібна професія classId з гілки; без неї — { ok: false, choose: [ids] }
  //   → { ok, finished: true, classId, change, exp }
  function turnInProfession(save, classId = null) {
    const info = professionInfo(save);
    if (!info || info.done || info.canStart) return { ok: false, reason: "Немає активного завдання." };
    const st = info.st;
    if (!info.final) {
      if (!info.complete) return { ok: false, reason: "Завдання ще не виконане." };
      for (const b of info.part.bring || []) RPG.removeItem(save, b.id, b.qty);
      const exp = Math.max(PROFESSION_MIN_REWARD, professionCheckpoint(save, st.part) - save.character.exp);
      const levelUps = RPG.addExp(save, exp);
      st.rewards.push(exp);
      st.part++;
      st.kills = 0;
      return { ok: true, finished: false, exp, levelUps, allDone: st.part > PROFESSION_TOTAL };
    }
    const choose = RPG.eligibleProfessions(save).filter(c => info.branch.classes.includes(c));
    if (!choose.length) return { ok: false, refused: true, reason: PROFESSION_REFUSE };
    if (!classId || !choose.includes(classId)) return { ok: false, choose };
    // Нагорода за весь шлях: досвід до 15 рівня і нова професія
    const ch = save.character;
    const need = RPG.expForLevel(RPG.getClass(ch.classId).levelTable, RPG.PROFESSION_LEVEL) - ch.exp;
    const exp = need > 0 ? need : 0;
    if (exp) RPG.addExp(save, exp);
    const change = RPG.changeClass(save, classId, { force: true });
    if (!change.ok) return change;
    st.result = classId;
    st.part = PROFESSION_TOTAL + 2;
    return { ok: true, finished: true, classId, change, exp };
  }

  // ---------- Квест капітана варти «Варта Центральної брами» ----------
  // Видає Капітан Северин Залізняк (Дубова Застава, Північний район — з професією або Селянину з 16 рівня).
  // Після здачі брама відчиняється: можна йти в Темний ліс.
  const GATE = {
    name: "Варта Центральної брами",
    reward: { exp: 15000 },
    parts: [
      { title: "Довести силу",
        text: "«За брамою — Темний ліс, і новачки звідти не вертаються. Доведи, що ти не з них: здолай трьох Королів слайм у Печері в лісі.»",
        kill: { target: "slime_king", need: 3 } },
      { title: "Припаси для варти",
        text: "«Варта мерзне й голодує. Принеси 40 вовчих шкур і 40 желе слизу — і брама для тебе відчиниться.»",
        bring: [{ id: "wolf_pelt", qty: 40 }, { id: "slime_gel", qty: 40 }] }
    ]
  };
  function gateState(save) {
    save.story ??= {};
    save.story.gate ??= { part: 0, kills: 0 };
    return save.story.gate;
  }
  // Хто може в Північний район і взяти квест капітана: з професією або Селянин з NORTH_PEASANT_LEVEL рівня
  // (щоб качатися в Темному лісі); «Знак відреченого» пропускає ще й без квесту капітана
  const NORTH_PEASANT_LEVEL = 16;
  function canPassNorth(save) {
    const ch = save.character;
    return RPG.getClass(ch.classId).tier > 1 || ch.level >= NORTH_PEASANT_LEVEL || shamanSign(save);
  }
  function isGateOpen(save) {
    // «Знак відреченого» (квест «Шлях відреченого»): варта пропускає Селянина й без свого квесту
    return gateState(save).part > GATE.parts.length || shamanSign(save);
  }
  function gateInfo(save) {
    const st = gateState(save);
    const total = GATE.parts.length;
    if (st.part > total) return { done: true, st, total };
    if (st.part === 0) return { canStart: canPassNorth(save), st, total };
    const part = GATE.parts[st.part - 1];
    const progress = part.bring
      ? part.bring.map(b => ({ label: RPG.ITEMS[b.id].name, have: Math.min(RPG.countItem(save, b.id), b.qty), need: b.qty }))
      : [{ label: "Убито " + TARGETS[part.kill.target].name, have: Math.min(st.kills, part.kill.need), need: part.kill.need }];
    return { st, total, part, index: st.part, progress, complete: progress.every(p => p.have >= p.need) };
  }
  function startGate(save) {
    const info = gateInfo(save);
    if (!info.canStart) return { ok: false, reason: `Капітан говорить лише з тими, хто має професію або досяг ${NORTH_PEASANT_LEVEL} рівня.` };
    info.st.part = 1; info.st.kills = 0;
    return { ok: true };
  }
  function turnInGate(save) {
    const info = gateInfo(save);
    if (!info.part) return { ok: false, reason: "Немає активної частини квесту." };
    if (!info.complete) return { ok: false, reason: "Частина квесту ще не виконана." };
    for (const b of info.part.bring || []) RPG.removeItem(save, b.id, b.qty);
    info.st.part++; info.st.kills = 0;
    const finished = info.st.part > GATE.parts.length;
    const g = finished ? grantPartyExp(save, GATE.reward.exp) : { levelUps: [], heroes: [], text: "" };
    return { ok: true, finished, levelUps: g.levelUps, heroes: g.heroes, expText: g.text };
  }

  // ---------- Квест Мерії «Збір вугілля» (план крафту, етап 3) ----------
  // Видає Розпорядник Захар (Мерія, Центральний район — з 6 рівня). Принести 1000 вугілля
  // (рахується вугілля будь-якої рідкості, спершу забирається звичайне) — тепло для Застави на зиму.
  // Нагорода: досвід головному герою + срібні злитки; відкривається Спальний район (дім, кузня, склад).
  // Стан: save.story.coal = { part: 0 (не взято) | 1 (взято) | 2 (виконано) }
  const COAL = {
    name: "Збір вугілля",
    need: 1000,
    reward: { exp: 50000, items: [{ id: "silver_ingot", qty: 50 }] },
    text: "«Зима цього року прийде рано, а біженців у Заставі вдвічі більше, ніж місця біля печей. " +
          "Принесіть Мерії тисячу вугілля — і Застава цього не забуде.»"
  };
  const coalGrades = () => ["coal", "coal_magic", "coal_epic", "coal_legendary"].filter(id => RPG.ITEMS[id]);
  function coalState(save) {
    save.story ??= {};
    save.story.coal ??= { part: 0 };
    return save.story.coal;
  }
  function coalHave(save) { return coalGrades().reduce((n, id) => n + RPG.countItem(save, id), 0); }
  function isCoalDone(save) { return coalState(save).part >= 2; }
  function coalInfo(save) {
    const st = coalState(save);
    const have = Math.min(coalHave(save), COAL.need);
    return { st, taken: st.part === 1, done: st.part >= 2, canStart: st.part === 0 && RPG.isCentralOpen(save),
             have, need: COAL.need, complete: st.part === 1 && have >= COAL.need };
  }
  function startCoal(save) {
    const info = coalInfo(save);
    if (!info.canStart) return { ok: false, reason: "Завдання зараз не можна взяти." };
    info.st.part = 1;
    return { ok: true };
  }
  function turnInCoal(save) {
    const info = coalInfo(save);
    if (!info.taken) return { ok: false, reason: "Завдання не взято." };
    if (!info.complete) return { ok: false, reason: `Потрібно ${COAL.need} вугілля (є ${info.have}).` };
    for (const it of COAL.reward.items) {
      if (RPG.fitQty(save, it.id, it.qty) < it.qty) return { ok: false, reason: "Звільніть місце в інвентарі для нагороди." };
    }
    let left = COAL.need;
    for (const id of coalGrades()) {                      // спершу звичайне, потім рідкісніше
      const take = Math.min(left, RPG.countItem(save, id));
      if (take) { RPG.removeItem(save, id, take); left -= take; }
      if (!left) break;
    }
    for (const it of COAL.reward.items) RPG.addItem(save, it.id, it.qty);
    info.st.part = 2;
    const g = grantPartyExp(save, COAL.reward.exp);
    return { ok: true, levelUps: g.levelUps, heroes: g.heroes, expText: g.text };
  }

  // ---------- Особливе доручення Скруджа (Торгова гільдія, Дубова Застава) ----------
  // 1) «buy»: після розмови про доручення рахується золото, витрачене на речі в Скруджа (з цієї миті) — SCROOGE.buyNeed.
  // 2) «offer»: Скрудж пропонує доручення — убити 10 Королів слайм за 1 годину реального часу й принести 10 корон.
  // 3) «hunt»: корона падає з кожного Короля слайм (100%), лише поки триває доручення і в інвентарі менше 10.
  //    Корони не продаються, не викидаються, не кладуться в скриню; зникають, коли доручення здано або провалено.
  // 4) «penalty» (провал): Скрудж не розмовляє, доки герой не витратить SCROOGE.penaltyNeed золота в торговців
  //    Торгової гільдії (Скрудж і колби в гільдії та її філіалі); весь цей час ціни в усіх крамницях усіх світів — ×1,2.
  //    Тоді — знову «offer» (ще один шанс).
  // 5) «sell» (успіх): 25 000 золота; рахується золото за речі, продані Скруджу, — SCROOGE.sellNeed.
  // 6) «rank»: глава Торгової гільдії присвоює 1 ранг «Новачок торговця» — усі торговці всіх світів купують за 55%.
  // Стан: save.story.scrooge = { stage, spent, until, fails, note }; note — що показати гравцеві одним вікном (scroogePopNote)
  const SCROOGE = {
    name: "Особливе доручення Скруджа",
    buyNeed: 100000, kills: 10, timeMs: 60 * 60 * 1000, gold: 25000,
    penaltyNeed: 250000, penaltyMult: 1.2,
    sellNeed: 1500000, rankName: "Новачок торговця", rankSellRate: 0.55,
    target: "slime_king", crown: "slime_king_crown"
  };
  function scroogeState(save) {
    save.story ??= {};
    save.story.scrooge ??= { stage: "none", spent: 0 };
    return save.story.scrooge;
  }
  const scroogeCrowns = save => RPG.countItem(save, SCROOGE.crown);
  function scroogeDropCrowns(save) {
    const n = scroogeCrowns(save);
    if (n) RPG.removeItem(save, SCROOGE.crown, n);
  }
  // Час доручення сплив — провал: корони зникають одразу, Скрудж ображається. true — щойно провалено
  function scroogeTick(save, now = Date.now()) {
    const st = scroogeState(save);
    if (st.stage !== "hunt" || now < st.until) return false;
    scroogeDropCrowns(save);
    Object.assign(st, { stage: "penalty", spent: 0, fails: (st.fails || 0) + 1, note: "fail" });
    delete st.until;
    return true;
  }
  function scroogeInfo(save, now = Date.now()) {
    scroogeTick(save, now);
    const st = scroogeState(save);
    const need = st.stage === "buy" ? SCROOGE.buyNeed : st.stage === "penalty" ? SCROOGE.penaltyNeed : st.stage === "sell" ? SCROOGE.sellNeed : 0;
    const info = { st, stage: st.stage, spent: st.spent || 0, need };
    if (st.stage === "hunt") Object.assign(info, { crowns: scroogeCrowns(save), left: Math.max(0, st.until - now),
      complete: scroogeCrowns(save) >= SCROOGE.kills });
    return info;
  }
  // Лічильник ліворуч від імені Скруджа: «спожито / потрібно» або корони й час доручення
  function scroogeCounter(save, now = Date.now()) {
    const i = scroogeInfo(save, now);
    const f = RPG.fmtNum;
    if (i.need) return `${f(Math.min(i.spent, i.need))}/${f(i.need)}`;
    if (i.stage === "hunt") {
      const m = Math.floor(i.left / 60000), s = Math.floor(i.left / 1000) % 60;
      return `${i.crowns}/${SCROOGE.kills} · ${m}:${String(s).padStart(2, "0")}`;
    }
    return "";
  }
  // Лише час доручення «10 Королів слайм» — ліворуч від імені Скруджа, поруч зі знаком (кількість — у підказці знака)
  function scroogeTimer(save, now = Date.now()) {
    const i = scroogeInfo(save, now);
    if (i.stage !== "hunt") return "";
    const m = Math.floor(i.left / 60000), s = Math.floor(i.left / 1000) % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }
  // Розмова «Ви згадували особливе доручення?» — з цієї миті рахуються покупки
  function scroogeAsk(save) {
    const st = scroogeState(save);
    if (st.stage === "none") Object.assign(st, { stage: "buy", spent: 0 });
    return { ok: true };
  }
  function scroogeAccept(save, now = Date.now()) {
    const st = scroogeState(save);
    if (st.stage !== "offer") return { ok: false, reason: "Скрудж зараз доручень не дає." };
    scroogeDropCrowns(save);
    Object.assign(st, { stage: "hunt", until: now + SCROOGE.timeMs, spent: 0 });
    return { ok: true, until: st.until };
  }
  function scroogeTurnIn(save, now = Date.now()) {
    if (scroogeTick(save, now)) return { ok: false, reason: "Година минула — доручення провалено.", failed: true };
    const st = scroogeState(save);
    if (st.stage !== "hunt") return { ok: false, reason: "Доручення не взято." };
    const have = scroogeCrowns(save);
    if (have < SCROOGE.kills) return { ok: false, reason: `Потрібно ${SCROOGE.kills} корон короля слайма (є ${have}).` };
    scroogeDropCrowns(save);
    save.character.gold += SCROOGE.gold;
    Object.assign(st, { stage: "sell", spent: 0 });
    delete st.until;
    return { ok: true, gold: SCROOGE.gold };
  }
  // Покупка: where — "scrooge" (речі Скруджа) або "guild" (колби в Торговій гільдії чи її філіалі)
  function scroogeOnBuy(save, gold, where) {
    const st = scroogeState(save);
    if (!(gold > 0)) return;
    if (st.stage === "buy" && where === "scrooge") {
      st.spent = (st.spent || 0) + gold;
      if (st.spent >= SCROOGE.buyNeed) Object.assign(st, { stage: "offer", spent: 0, note: "offer" });
    } else if (st.stage === "penalty") {
      st.spent = (st.spent || 0) + gold;
      if (st.spent >= SCROOGE.penaltyNeed) Object.assign(st, { stage: "offer", spent: 0, note: "forgiven" });
    }
  }
  // Продаж Скруджу (Торговий район Дубової Застави)
  function scroogeOnSell(save, gold) {
    const st = scroogeState(save);
    if (st.stage !== "sell" || !(gold > 0)) return;
    st.spent = (st.spent || 0) + gold;
    if (st.spent >= SCROOGE.sellNeed) Object.assign(st, { stage: "rank", spent: 0, rank: 1, note: "rank" });
  }
  // Ціни: провал доручення — усе в крамницях дорожче на 20%; 1 ранг торговця — продаж за 55% замість 50%
  const scroogePriceMult = save => (save && scroogeState(save).stage === "penalty" ? SCROOGE.penaltyMult : 1);
  const scroogeSellRate = save => (save && scroogeState(save).rank >= 1 ? SCROOGE.rankSellRate : null);
  // Що показати гравцеві одним вікном: "offer" | "fail" | "forgiven" | "rank" (і забути)
  function scroogePopNote(save) {
    const st = scroogeState(save), n = st.note;
    delete st.note;
    return n || null;
  }

  // ---------- Нагороди за чемпіонів ----------
  function addChampionBounty(save, enemyId) {
    const q = state(save);
    const b = RPG.championBounty(enemyId);
    const bounty = { id: "b" + q.nextId++, enemyId, name: RPG.ENEMIES[enemyId]?.name || enemyId, exp: b.exp, gold: b.gold };
    q.bounties.push(bounty);
    return bounty;
  }

  // ---------- Бонуси до досвіду нагород ----------
  // EXP героя = N + N × (k% + j% + r% + x%), де N — досвід за завдання:
  //   k — за групу героїв: +PARTY_EXP_BONUS% (25%) за кожного героя понад першого (як у боях, party.js);
  //   j — тимчасові ефекти: Джерело Велеса (+VELES.expBonusPct, поки діє);
  //   r — руни й вдягнені речі цього героя: стат expPct речей (rarity.js → itemStats) і руни в гніздах
  //       (ref.runes = [id рун] — гнізда з'являться в оновленні рун; руна «Вуньо» дає +4…12%);
  //   x — інші джерела: RPG.EXP_BONUS_EXTRA — масив функцій (save, ms) → [{ label, pct }] (поки порожній).
  // Повертає { k, j, r, x, total, parts: [{ label, pct }] } — total у відсотках.
  const EXP_BONUS_EXTRA = [];
  function runeExpPct(runeId) {
    const it = RPG.ITEMS[runeId];
    const R = it?.type === "rune" && RPG.RUNES?.[it.rune];
    if (!R || R.stat !== "expPct") return 0;
    const gi = RPG.RUNE_GRADES?.[it.grade]?.val ?? -1;
    return gi >= 0 ? parseFloat(String(R.vals[gi]).replace(/[^\d.,-]/g, "").replace(",", ".")) || 0 : 0;
  }
  function expBonusParts(save, ms = save) {
    const parts = [];
    const size = RPG.partySize ? RPG.partySize(save) : 1;
    const k = (RPG.PARTY_EXP_BONUS ?? 25) * Math.max(0, size - 1);
    if (k) parts.push({ label: `група з ${size} героїв`, pct: k });
    const j = springLeft(save) ? VELES.expBonusPct : 0;
    if (j) parts.push({ label: "Джерело Велеса", pct: j });
    let r = 0;
    for (const slot in ms.equipment || {}) {
      const ref = ms.equipment[slot];
      if (!ref) continue;
      r += (RPG.itemStats ? RPG.itemStats(ref).expPct : 0) || 0;
      for (const rid of (typeof ref === "object" && ref.runes) || []) r += runeExpPct(rid);
    }
    r = Math.round(r * 10) / 10;
    if (r) parts.push({ label: "руни й речі", pct: r });
    let x = 0;
    const orb = RPG.godsOrb ? RPG.godsOrb(save) : null;   // Сфера Богів в інвентарі групи
    if (orb) { x += orb.expPct; parts.push({ label: "Сфера Богів", pct: orb.expPct }); }
    for (const fn of EXP_BONUS_EXTRA) {
      for (const pt of fn(save, ms) || []) { if (pt?.pct) { x += pt.pct; parts.push(pt); } }
    }
    return { k, j, r, x, total: k + j + r + x, parts };
  }

  // Досвід квесту N — КОЖНОМУ герою групи: 100% + бонуси expBonusParts (у кожного свої руни й речі).
  // Так нараховують усі квести: завдання гільдії, «Час дослідити», «Варта Центральної брами», «Збір вугілля»,
  // нагороди за чемпіонів. Виняток — «Шлях професії»: він у кожного героя свій і веде рівно до 14 рівня 80%.
  // Повертає { heroes: [{ name, exp, bonusPct, parts, levelUps }], levelUps (головного), text — опис для повідомлення }
  function grantPartyExp(save, N) {
    const members = RPG.partyMembers ? RPG.partyMembers(save) : [save];
    const heroes = members.map(ms => {
      const bonus = expBonusParts(save, ms);
      const exp = Math.round(N * (1 + bonus.total / 100));
      const levelUps = RPG.addExp(ms, exp);
      return { name: ms.character.name, exp, bonusPct: bonus.total, parts: bonus.parts, levelUps };
    });
    return { heroes, levelUps: heroes[0].levelUps, text: partyExpText(heroes, N) };
  }
  // «640 EXP (200 + 220%: група з 3 героїв +20%, …)» — для одного героя без імені, для групи — з іменами
  function partyExpText(heroes, N) {
    const one = h => `${h.exp} EXP` + (h.bonusPct ? ` (${N} + ${h.bonusPct}%: ${h.parts.map(p => `${p.label} +${p.pct}%`).join(", ")})` : "") +
      (h.levelUps.length ? `, новий рівень ${h.levelUps[h.levelUps.length - 1]}!` : "");
    return heroes.length > 1 ? heroes.map(h => `${h.name}: ${one(h)}`).join("; ") : one(heroes[0]);
  }

  // Нагорода за чемпіона: золото — у спільний гаманець; досвід — КОЖНОМУ герою групи:
  //   100% досвіду завдання + бонуси (expBonusParts — у кожного свої руни й речі).
  // Повертає { ok, bounty, heroes: [{ name, exp, bonusPct, parts, levelUps }], levelUps (головного) }
  function claimBounty(save, bountyId) {
    const q = state(save);
    const i = q.bounties.findIndex(b => b.id === bountyId);
    if (i < 0) return { ok: false, reason: "Нагороди немає." };
    const [b] = q.bounties.splice(i, 1);
    save.character.gold += b.gold;
    const g = grantPartyExp(save, b.exp);
    return { ok: true, bounty: b, heroes: g.heroes, levelUps: g.levelUps, expText: g.text };
  }
  // Текст нагороди за чемпіона для повідомлення й журналу
  function bountyRewardText(res) {
    const txt = `Нагорода за чемпіона «${res.bounty.name}»: +${res.bounty.gold} золота; досвід — ${res.expText}`;
    return txt.endsWith("!") ? txt : txt + ".";
  }

  // ---------- Квест «Долоні Велеса» (з 12 рівня головного героя) ----------
  // 1) На 12 рівні до героя підходить незнайомець і підкидає «Дивну сферу» (orb_veles) — вікно на сторінці «Локація».
  // 2) Розпитати про сферу: Сестра Ївга (Храм) або Розпорядник Захар (Мерія) радять спитати шинкаря Остапа.
  // 3) Остап чув від мандрівників про Велесові долоні в Храмі — радить спитати Сестру Ївгу.
  // 4) Ївга пригадує і веде до вівтаря у внутрішньому дворі Храму: висохлий фонтан зі статуєю Велеса,
  //    на долонях — виступ у формі ромба. З'являється «Внутрішній двір» на сторінці Храму.
  // 5) Покласти сферу на долоні статуї: 5 секунд нічого, потім з глечика біля ніг статуї тече блакитна вода
  //    й наповнює фонтан. Сфера лишається на статуї.
  // Джерело Велеса: випити води — уся група отримує +200% досвіду за бої (до досвіду з бонусом групи)
  //   на 15 хвилин реального часу (і поки гра закрита теж). Після того як дія скінчилась — перерва 1 година
  //   (cooldownMs), лише тоді можна пити знову.
  // Стан: save.story.veles = { stage: 0..5 } (5 — джерело відкрите), save.spring = { until, next }
  //   until — до коли діє бонус, next — з якого часу можна пити знову
  const VELES = {
    name: "Долоні Велеса",
    minLevel: 12,
    expBonusPct: 200,
    durationMs: 15 * 60 * 1000,
    cooldownMs: 60 * 60 * 1000,   // перерва після закінчення дії
    waitMs: 5000,          // скільки «нічого не відбувається» після того, як сферу поклали
    stages: {
      1: "Дізнатися, що це за сфера: розпитати людей у Заставі чи в Храмі.",
      2: "Спитати шинкаря Остапа — до нього заходять мандрівники й путівниці з усіх земель.",
      3: "Остап радить спитати Сестру Ївгу в Храмі.",
      4: "Покласти сферу на долоні статуї Велеса у внутрішньому дворі Храму."
    }
  };
  function velesState(save) {
    save.story ??= {};
    return save.story.veles ??= { stage: 0 };
  }
  // Чи час незнайомцю підійти (герой досяг 12 рівня, сфери ще немає)
  function velesStrangerDue(save) {
    return velesState(save).stage === 0 && save.character.level >= VELES.minLevel;
  }
  // Незнайомець підкидає сферу. Квестовий предмет кладеться в інвентар навіть повний
  function velesGiveOrb(save) {
    const st = velesState(save);
    if (st.stage !== 0) return false;
    if (!RPG.addItem(save, "orb_veles", 1)) save.inventory.push({ id: "orb_veles", qty: 1 });
    st.stage = 1;
    return true;
  }
  // Перехід на наступний етап (з from на from+1), якщо герой саме на ньому
  function velesAdvance(save, from) {
    const st = velesState(save);
    if (st.stage !== from) return false;
    st.stage = from + 1;
    return true;
  }
  // Покласти сферу на статую → { ok } (сама вода з'являється на сторінці після VELES.waitMs)
  function velesPlaceOrb(save) {
    const st = velesState(save);
    if (st.stage !== 4) return { ok: false, reason: "Статуя мовчить." };
    if (RPG.countItem(save, "orb_veles") < 1) return { ok: false, reason: "Сфери немає в інвентарі." };
    RPG.removeItem(save, "orb_veles", 1);
    st.stage = 5;
    return { ok: true };
  }
  function springLeft(save, now = Date.now()) {
    const until = save.spring?.until || 0;
    return Math.max(0, until - now);
  }
  // Скільки мілісекунд до наступної можливості напитися (0 — можна зараз; поки діє бонус — теж > 0)
  function springCooldown(save, now = Date.now()) {
    const sp = save.spring;
    if (!sp) return 0;
    const next = sp.next ?? (sp.until + VELES.cooldownMs);   // старі збереження без next
    return Math.max(0, next - now);
  }
  // Випити з джерела → { ok, minutes } (для всієї групи; діє на досвід за бої)
  function drinkSpring(save, now = Date.now()) {
    if (velesState(save).stage < 5) return { ok: false, reason: "Фонтан сухий." };
    if (springLeft(save, now)) return { ok: false, reason: `Сила джерела ще з вами — близько ${Math.ceil(springLeft(save, now) / 60000)} хв.` };
    const wait = springCooldown(save, now);
    if (wait) return { ok: false, reason: `Вода в чаші ще не набрала сили. Спробуйте за ${Math.ceil(wait / 60000)} хв.` };
    save.spring = { until: now + VELES.durationMs, next: now + VELES.durationMs + VELES.cooldownMs };
    return { ok: true, minutes: VELES.durationMs / 60000 };
  }
  // Множник досвіду за бій (1 або 3)
  function springExpMult(save, now = Date.now()) {
    return springLeft(save, now) ? 1 + VELES.expBonusPct / 100 : 1;
  }

  // ---------- Секретний квест «Шлях відреченого» → професія «Шаман потойбіччя» ----------
  // Лише головний герой-Селянин без професії, з 16 рівня (SHAMAN.level).
  // 1) На 16 рівні з'являється незнайомець у запиленому плащі (вікно на сторінці «Локація») — Відречений; кличе до Храму.
  // 2) Храм, «Відречений»: «Знак відреченого» (варта пропускає Селянина через Північну браму — character.js → isDistrictOpen)
  //    і 15 доручень (SHAMAN.CHAIN, v0.9.44 — сталий ланцюжок за рівнем героя 16 → 20, рішення користувача 2026-12-06):
  //      I. Старе кладовище й болота (16–17 рів.): нежить, «Імена без могил» (квестовий предмет), мох, гулі, кістки, залізо;
  //     II. Ліс павутини (17): павуки, «Душі в коконах» (квестовий предмет), павутина, дуб;
  //    III. Вовкулачий яр (18): тіньові звірі, «Тінь, вирвана зі звіра» (квестовий предмет), ікла;
  //     IV. Руїни відьминої вежі (19): «Відьмині ляльки» (квестовий предмет), відьмин попіл.
  //    Серце лісу (вороги 23–25 рів.) — ні: для Селянина 16–20 рівня непосильне (симуляція 06.12.2026: ≤ 22% перемог 1 на 1).
  //    Квестові предмети (data/items.js, renouncer_*) падають лише з указаних ворогів і лише поки триває саме це доручення
  //    (questOnKill), не більше потрібного; не продаються, не викидаються, у скриню не кладуться; забираються при здачі.
  //    За кожне доручення — досвід: після 15-го герой рівно на 20 рівні (shamanCheckpoint, як у «Шляху професії»).
  // 3) Храм, «Відречений»: обряд — «Прийняти тавро мертвих» → професія shaman (назавжди, з 20 рівня — classes.js).
  //    У професію переходить лише здобуте Селянином до 15 рівня (classes.js → carryLevel), як і в «Шляху професії».
  // Поки квест не почався — його ніде не видно (секретний).
  // Стан: save.story.shaman = { stage: 0 | 1 (зустрів) | 2 (доручення) | 4 (обряд) | 5 (Шаман), v: 2,
  //                             task (1..15), kills, startExp, rewards }
  //   Старі збереження: 18 випадкових доручень (st.tasks) → номер доручення переводиться пропорційно в новий ланцюжок
  //   (shamanState); давні 2 завдання на 30 рівні (stage 2–3 без tasks) — з першого доручення.
  const SHAMAN_KILL = {
    undead:    { title: "Упокоїти неспокійних", text: "«Мертві не знають спокою, доки Хелла тримає їхні душі. Упокой нежить — потопельників, скелетів, привидів, гулів. Хай кожен відчує, що ти прийшов не вбити, а відпустити.»" },
    ghoul:     { title: "Голод, що не вгамовується", text: "«Гулі — ті, кого голод поглинув навіть після смерті. Упокой їх на Старому кладовищі. Їхня кров — найгірша, і саме вона навчить тебе, чого коштує тавро.»" },
    dk_spider: { title: "Нитки Хелли", text: "«Павуки обплутують ліс, а в їхніх коконах — ще живі. Винищ павуків на Похмурому узліссі й у Лісі павутини.»" },
    dk_beast:  { title: "Тіні у звірах", text: "«Тіні Хелли вселяються у звірів. Убий тіньових вовків і звірів, вовкулак і ватажків зграй — на узліссі та у Вовкулачому яру.»" }
  };
  const SHAMAN_MAT = {
    bog_moss:      { title: "Мох із трясовини", text: "«Болотяний мох пам'ятає кожного утопленого. Збери його на Туманних болотах — з нього я зварю настій для обряду.»" },
    grave_bone:    { title: "Кістки без імені", text: "«Кістки зі Старого кладовища ще кличуть своїх. Принеси їх — я поверну їм імена, а тобі — їхню силу.»" },
    spider_silk:   { title: "Павутинна нитка", text: "«Павутина з Лісу павутини міцніша за сухожилля. Нею я зшиватиму тавро.»" },
    werewolf_fang: { title: "Ікла вовкулак", text: "«Ікла з Вовкулачого яру тримають у собі лють звіра. Без неї кров не відгукнеться на твій поклик.»" },
    witch_ash:     { title: "Відьмин попіл", text: "«Попіл з Руїн відьминої вежі — те, що лишається від чужих прокльонів. Збери його: прокляття мають служити тобі.»" }
  };
  const SHAMAN_RES = {
    iron_ore: { title: "Залізо для ланцюгів", text: "«Мертвих тримають ланцюги, а ланцюги — залізо. Пошли групу в Шахту Темного лісу й принеси залізної руди.»" },
    oak_wood: { title: "Дуб для кургану", text: "«Мертвим треба де спочити. Принеси дубової деревини з Лісопилки — на зруби для курганів.»" }
  };
  // Квестові предмети доручень (data/items.js): падають лише з drop.loc (вороги локації без боса) або drop.ids, з шансом drop.chance
  const SHAMAN_RELIC = {
    renouncer_tablet: { title: "Імена без могил", drop: { loc: "dk_grave", chance: 0.25 },
      text: "«На Старому кладовищі мертві встають, бо забули власні імена. Збери стерті надгробні таблички — їх носять ті, хто блукає між могилами. Я прочитаю їх, і мертві згадають, ким були. А хто згадав — той лягає спати.»" },
    renouncer_cocoon: { title: "Душі в коконах", drop: { ids: ["web_hunter", "web_weaver"], chance: 0.2 },
      text: "«Павуки в Лісі павутини ловлять не лише тіла — вони обплутують душі, що не встигли піти. Розітни кокони мисливців і ткачів і принеси ті, в яких ще жевріє світло. Я їх відпущу.»" },
    renouncer_shadow: { title: "Тінь, вирвана зі звіра", drop: { ids: ["werewolf", "pack_leader", "shadow_beast"], chance: 0.2 },
      text: "«Звір не винен, що в нього вселилася тінь. Коли впаде вовкулака чи ватажок зграї, встигни вхопити згусток тіні, поки вона не втекла в іншого. З них я зроблю тобі першу печать.»" },
    renouncer_doll: { title: "Відьмині ляльки", drop: { ids: ["cultist", "witch"], chance: 0.2 },
      text: "«Відьми з Руїн ліплять ляльки з чорного воску й замикають у них чужі душі. Забери ляльки в культистів і відьом — і не роздивляйся облич. Це останнє, чого я тебе вчу: прокляття можна не лише накладати, а й знімати.»" }
  };
  const SHAMAN = {
    name: "Шлях відреченого",
    classId: "shaman",
    level: 16,                    // з якого рівня Селянина з'являється Відречений
    endLevel: 20,                 // після останнього доручення — рівно цей рівень (обряд — з цього рівня, classes.js → shaman)
    // Ланцюжок доручень по черзі (рівень героя — орієнтовно, за weights): kill — убити (TARGETS), bring — принести предмет
    CHAIN: [
      { kind: "kill", target: "undead", need: 100 },            // 16 — Старе кладовище, Туманні болота
      { kind: "bring", item: "renouncer_tablet", need: 12 },    // 16 — Старе кладовище
      { kind: "bring", item: "bog_moss", need: 30 },            // 16 — Туманні болота
      { kind: "kill", target: "ghoul", need: 40 },              // 16 — Старе кладовище
      { kind: "bring", item: "grave_bone", need: 30 },          // 16 — Старе кладовище
      { kind: "bring", item: "iron_ore", need: 150 },           // 16 — Шахта Темного лісу (експедиція)
      { kind: "kill", target: "dk_spider", need: 100 },         // 17 — Похмуре узлісся, Ліс павутини
      { kind: "bring", item: "renouncer_cocoon", need: 10 },    // 17 — Ліс павутини
      { kind: "bring", item: "spider_silk", need: 30 },         // 17 — Ліс павутини
      { kind: "bring", item: "oak_wood", need: 150 },           // 17 — Лісопилка Темного лісу (експедиція)
      { kind: "kill", target: "dk_beast", need: 100 },          // 18 — Похмуре узлісся, Вовкулачий яр
      { kind: "bring", item: "renouncer_shadow", need: 10 },    // 18 — Вовкулачий яр
      { kind: "bring", item: "werewolf_fang", need: 30 },       // 18 — Вовкулачий яр
      { kind: "bring", item: "renouncer_doll", need: 8 },       // 19 — Руїни відьминої вежі
      { kind: "bring", item: "witch_ash", need: 25 }            // 19 — Руїни відьминої вежі
    ],
    total: 15,                    // скільки доручень (= CHAIN.length)
    // частки досвіду 16 → 20 рівня для доручень 1–15 (разом 100%): 16 рів. — доручення 1–6, 17 — 7–10, 18 — 11–13, 19 — 14–15
    weights: [4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 9, 13],
    minReward: 5000,
    KILL: SHAMAN_KILL, MAT: SHAMAN_MAT, RES: SHAMAN_RES, RELIC: SHAMAN_RELIC
  };
  // Поточне доручення стану st (з ланцюжка) або null
  const shamanTask = st => (st?.stage === 2 && SHAMAN.CHAIN[(st.task || 1) - 1]) || null;
  function shamanState(save) {
    save.story ??= {};
    const st = save.story.shaman ??= { stage: 0, kills: 0, v: 2 };
    st.kills ??= 0;
    // Старі збереження: 18 випадкових доручень → той самий поступ у новому ланцюжку з 15; давній квест (stage 2–3 без доручень) — з 1-го
    if (st.v !== 2) {
      if (st.stage === 2 || st.stage === 3) {
        const old = Array.isArray(st.tasks) ? st.tasks.length || 18 : 0;
        const done = old ? Math.max(0, (st.task || 1) - 1) : 0;
        Object.assign(st, { stage: 2, task: Math.min(SHAMAN.total, Math.floor(done * SHAMAN.total / old || 0) + 1), kills: 0 });
        st.startExp ??= save.character.exp;
      }
      delete st.tasks;
      st.v = 2;
    }
    st.rewards ??= [];
    return st;
  }
  // Чи час Відреченому з'явитися: Селянин від 16 рівня (головний герой), квест ще не почався
  function shamanDue(save) {
    const ch = save.character;
    return shamanState(save).stage === 0 && ch.classId === RPG.DEFAULT_CLASS && ch.level >= SHAMAN.level;
  }
  function shamanMeet(save) {
    if (!shamanDue(save)) return false;
    shamanState(save).stage = 1;
    return true;
  }
  // Чи падає квестовий предмет доручення з ворога enemyId (drop: { loc | ids })
  function shamanDropFrom(drop, enemyId) {
    if (!drop) return false;
    if (drop.ids) return drop.ids.includes(enemyId);
    return (RPG.LOCATIONS?.[drop.loc]?.enemies || []).includes(enemyId) && !RPG.ENEMIES?.[enemyId]?.boss;
  }
  // Дані доручення: { title, text, label } (label — що рахується)
  function shamanTaskDef(t) {
    if (!t) return null;
    if (t.kind === "kill") return { ...SHAMAN_KILL[t.target], label: "Упокоєно " + TARGETS[t.target].name };
    const d = SHAMAN_MAT[t.item] || SHAMAN_RES[t.item] || SHAMAN_RELIC[t.item];
    return { ...d, label: RPG.ITEMS[t.item]?.name || t.item };
  }
  // Досвід, у якому має опинитися герой після доручення index (1..15)
  function shamanCheckpoint(save, index) {
    const st = shamanState(save);
    const table = RPG.getClass(save.character.classId).levelTable;
    const end = RPG.expForLevel(table, SHAMAN.endLevel);
    const start = Math.min(st.startExp ?? save.character.exp, end);
    if (index >= SHAMAN.total) return end;
    const w = SHAMAN.weights.slice(0, index).reduce((a, b) => a + b, 0) / 100;
    return Math.round(start + (end - start) * w);
  }
  // Що зараз: { stage, index, total, task, def, have, need, complete }
  function shamanInfo(save) {
    const st = shamanState(save);
    if (st.stage !== 2) return { stage: st.stage, task: null, complete: st.stage === 1 || st.stage === 4 };
    const task = shamanTask(st);
    const def = shamanTaskDef(task);
    const have = task.kind === "kill" ? Math.min(st.kills, task.need) : Math.min(RPG.countItem(save, task.item), task.need);
    return { stage: 2, index: st.task, total: SHAMAN.total, task, def, have, need: task.need, complete: have >= task.need };
  }
  // Поговорити з Відреченим у Храмі: узяти Знак і перше доручення / здати поточне → { ok, stage, exp, levelUps, index }
  function shamanAdvance(save) {
    const st = shamanState(save);
    if (save.character.classId !== RPG.DEFAULT_CLASS && st.stage < 5) return { ok: false, reason: "«Ти вже обрав інший шлях.»" };
    if (st.stage === 1) {
      Object.assign(st, { stage: 2, task: 1, kills: 0, startExp: save.character.exp, rewards: [], v: 2 });
      return { ok: true, stage: 2, index: 1 };
    }
    if (st.stage !== 2) return { ok: false, reason: "«Ще не час.»" };
    const info = shamanInfo(save);
    if (!info.complete) return { ok: false, reason: info.task.kind === "kill" ? "«Мертві ще не упокоєні.»" : "«Ще не все зібрано.»" };
    if (info.task.kind === "bring") RPG.removeItem(save, info.task.item, info.task.need);
    const done = st.task;
    const exp = Math.max(done >= SHAMAN.total ? 0 : SHAMAN.minReward, shamanCheckpoint(save, done) - save.character.exp);
    const levelUps = exp > 0 ? RPG.addExp(save, exp) : [];
    st.rewards.push(exp);
    st.kills = 0;
    if (done >= SHAMAN.total) st.stage = 4;
    else st.task++;
    return { ok: true, stage: st.stage, exp, levelUps, index: done };
  }
  // Обряд: стати Шаманом потойбіччя (назавжди) → { ok, change }
  function shamanRite(save) {
    const st = shamanState(save);
    if (st.stage !== 4) return { ok: false, reason: "«Ще не час.»" };
    if (save.character.classId !== RPG.DEFAULT_CLASS) return { ok: false, reason: "«Ти вже обрав інший шлях.»" };
    // Досвід до 20 рівня (якщо раптом бракує — доливається)
    const need = RPG.expForLevel(RPG.getClass(save.character.classId).levelTable, SHAMAN.endLevel) - save.character.exp;
    if (need > 0) RPG.addExp(save, need);
    const change = RPG.changeClass(save, SHAMAN.classId, { force: true });
    if (!change.ok) return change;
    st.stage = 5;
    // Квест «Шлях професії», якщо був розпочатий, — закрито: шлях уже обрано
    const ps = save.story.profession;
    if (ps && !ps.result) ps.result = SHAMAN.classId;
    return { ok: true, change };
  }
  // «Знак відреченого»: Селянин з ним проходить Північну браму
  const shamanSign = save => shamanState(save).stage >= 2;

  // ---------- Журнал квестів (сторінка «Персонаж») ----------
  // [{ key, title, lines: [рядки прогресу], where, ready, local? }]
  //   key — сталий ключ запису (позначка «📌» для трекера, сповіщення «виконано» — один раз);
  //   local(loc) — чи рахується завдання на цій бойовій локації (трекер без позначок показує місцеві)
  // Чи падає з ворогів локації будь-який із предметів ids
  const dropsAt = (loc, ids) => locFoes(loc).some(f => (RPG.ENEMIES[f].loot || []).some(d => ids.includes(d.id)));
  // Етап «убити» / «принести» (Розвідка, Шлях професії, Брама)
  const partLocal = part => part?.kill ? (loc => locFoes(loc).some(targetOf(part.kill.target).match))
    : part?.bring ? (loc => dropsAt(loc, part.bring.map(b => b.id))) : null;
  const guildLocal = quest => quest.kind === "kill" ? (loc => locFoes(loc).some(targetOf(quest.target).match))
    : (loc => quest.from === loc || dropsAt(loc, [quest.item]));
  const GUILD_PLACE = "Артеміда, адміністратор гільдії — Дубова Застава, Південний район";
  function questLog(save) {
    const out = [];
    const ex = exploreInfo(save);
    if (ex?.part) out.push({ key: `explore:${ex.index}`, local: partLocal(ex.part), title: `«${EXPLORE.name}» (${ex.index}/${ex.total}): ${ex.part.title}`, special: true,
      lines: ex.progress.map(p => `${p.label}: ${p.have}/${p.need}`), where: GUILD_PLACE, ready: ex.complete });
    // «Шлях професії» — окремо для кожного героя групи
    const members = RPG.partyMembers ? RPG.partyMembers(save) : [save];
    members.forEach((ms, mi) => {
      const pr = professionInfo(ms);
      const who = members.length > 1 ? `${ms.character.name}: ` : "";
      if (pr?.part) out.push({ key: `prof:${mi}:${pr.index}`, local: partLocal(pr.part), title: `${who}«${professionName(ms)}» (${pr.index}/${pr.total}): ${pr.part.title}`, special: true,
        lines: [...pr.progress.map(p => `${p.label}: ${p.have}/${p.need}`), "Нагорода: досвід (скільки — дізнаєтесь при здачі)"],
        where: GUILD_PLACE, ready: pr.complete });
      if (pr?.final) out.push({ key: `prof:${mi}:final`, title: `${who}«${professionName(ms)}»: завершення шляху`, special: true,
        lines: ["Усі 10 завдань виконано. Нагорода за шлях — ???"], where: GUILD_PLACE, ready: true });
    });
    const sq = shamanInfo(save);
    if (sq.stage >= 1 && sq.stage <= 4) out.push({ key: `shaman:${sq.stage}:${sq.index || 0}`, title: sq.task ? `«${SHAMAN.name}» (${sq.index}/${sq.total}): ${sq.def.title}` : `«${SHAMAN.name}»`, special: true,
      lines: sq.task ? [SHAMAN_RELIC[sq.task.item] && RPG.commDropHelp
          ? { text: `${sq.def.label}: ${sq.have}/${sq.need}`, tip: { title: `${sq.def.label} — де шукати`,
              lines: RPG.commDropHelp({ drops: [{ item: sq.task.item, ...SHAMAN_RELIC[sq.task.item].drop }] }, sq.task.item) } }
          : `${sq.def.label}: ${sq.have}/${sq.need}`, "Нагорода: досвід (скільки — дізнаєтесь при здачі)"]
        : [sq.stage === 1 ? "Знайти Відреченого в Храмі." : "Повернутися до Відреченого в Храмі — обряд."],
      where: "Храм", ready: sq.complete });
    const vs = velesState(save);
    if (vs.stage >= 1 && vs.stage <= 4) out.push({ key: `veles:${vs.stage}`, title: `«${VELES.name}»`, special: true,
      lines: [VELES.stages[vs.stage]], where: vs.stage >= 3 ? "Храм" : "Дубова Застава, Шинок біля млина, Храм", ready: false });
    const co = coalInfo(save);
    if (co.taken) out.push({ key: "coal", title: `«${COAL.name}»`, special: true,
      lines: [`Вугілля: ${co.have}/${co.need}`, `Нагорода: ${COAL.reward.exp} EXP, срібні злитки ×${COAL.reward.items[0].qty}, Спальний район`],
      where: "Розпорядник Захар — Дубова Застава, Центральний район (Мерія)", ready: co.complete });
    const sc = scroogeInfo(save);
    const SC_PLACE = "Скрудж — Дубова Застава, Торговий район (Торгова гільдія)";
    const scf = RPG.fmtNum;
    if (sc.stage === "buy") out.push({ key: "scrooge:buy", title: `«${SCROOGE.name}»`, special: true,
      lines: [`Придбати речей у Скруджа: ${scf(Math.min(sc.spent, sc.need))}/${scf(sc.need)} золота`], where: SC_PLACE, ready: false });
    if (sc.stage === "offer") out.push({ key: "scrooge:offer", title: `«${SCROOGE.name}»`, special: true,
      lines: ["Скрудж готовий дати особливе доручення."], where: SC_PLACE, ready: true });
    if (sc.stage === "hunt") out.push({ key: "scrooge:hunt", title: `«${SCROOGE.name}»: 10 Королів слайм за годину`, special: true,
      lines: [{ text: `${RPG.ITEMS[SCROOGE.crown].name}: ${sc.crowns}/${SCROOGE.kills}`, tip: { title: `${RPG.ITEMS[SCROOGE.crown].name} — де шукати`,
        lines: [`${RPG.ENEMIES[SCROOGE.target]?.name} — ${RPG.commEnemyWhere?.(SCROOGE.target) || "—"}: 100% за перемогу.`,
          `Падає лише поки триває доручення, не більше ${SCROOGE.kills}.`] } }, `Лишилось часу: ${Math.ceil(sc.left / 60000)} хв`,
        `Нагорода: ${scf(SCROOGE.gold)} золота`], where: SC_PLACE, ready: sc.complete });
    if (sc.stage === "penalty") out.push({ key: "scrooge:penalty", title: `«${SCROOGE.name}»: Скрудж ображений`, special: true,
      lines: [`Придбати речей у торговців Торгової гільдії: ${scf(Math.min(sc.spent, sc.need))}/${scf(sc.need)} золота`,
        `Доки умову не виконано, ціни в усіх крамницях усіх світів — +${Math.round((SCROOGE.penaltyMult - 1) * 100)}%.`], where: SC_PLACE, ready: false });
    if (sc.stage === "sell") out.push({ key: "scrooge:sell", title: `«${SCROOGE.name}»: ранг «${SCROOGE.rankName}»`, special: true,
      lines: [`Продати речей Скруджу: ${scf(Math.min(sc.spent, sc.need))}/${scf(sc.need)} золота`,
        `Нагорода: усі торговці купуватимуть за ${Math.round(SCROOGE.rankSellRate * 100)}% ціни замість ${Math.round(RPG.SHOP_BUY_RATE * 100)}%`], where: SC_PLACE, ready: false });
    out.push(...(RPG.secondQuestLog?.(save) || []));  // «Друга дружина» (groups.js)
    out.push(...(RPG.p2QuestLog?.(save) || []));     // квести другої професії (prof2.js) — окремо для кожного героя
    out.push(...(RPG.commQuestLog?.(save) || []));   // особливі доручення NPC (commissions.js)
    out.push(...(RPG.heartQuestLog?.(save) || []));  // серця локацій (hearts.js)
    const gt = gateInfo(save);
    if (gt.part) out.push({ key: `gate:${gt.index}`, local: partLocal(gt.part), title: `«${GATE.name}» (${gt.index}/${gt.total}): ${gt.part.title}`, special: true,
      lines: gt.progress.map(p => `${p.label}: ${p.have}/${p.need}`), where: "Капітан варти — Дубова Застава, Північний район (Центральна брама)", ready: gt.complete });
    for (const quest of state(save).active) {
      const have = questProgress(save, quest);
      const where = questWhere(quest);
      const st = starsOf(quest), lines = [`Виконано: ${have}/${quest.need}`];
      if (st >= QUEST_STARS.leaderAt && quest.kind === "kill") {
        lines.push(quest.leader ? "Ватажка-чемпіона переможено"
          : leaderPending(quest) ? "Ватажок-чемпіон: чекає в наступному бою на локації завдання"
          : "Ватажок-чемпіон — у бою на локації завдання, коли лічильник буде повний");
      }
      if (where) lines.push(`Де: ${where}`);
      if (st >= QUEST_STARS.hardFrom && quest.kind === "kill") lines.push("Бої на локації завдання — «Важкий бій», поки завдання взяте");
      if (quest.solo) lines.push(SOLO_HINT);
      lines.push(`Нагорода: ${describeReward(quest.reward)}`);
      out.push({ key: "guild:" + quest.id, local: guildLocal(quest), title: questTitle(quest), stars: st, solo: !!quest.solo, grp: quest.grp || 0, lines,
        where: GUILD_PLACE, ready: isComplete(save, quest) && ownGroup(save, quest) });
    }
    for (const b of state(save).bounties) {
      out.push({ key: "bounty:" + b.id, title: `Нагорода за чемпіона: ${b.name}`, lines: [`${b.exp} EXP кожному герою групи + бонуси (група, тимчасові ефекти, руни й речі), ${b.gold} золота`], where: GUILD_PLACE, ready: true });
    }
    return out;
  }


  // ---------- Знаки «!» і «?» над NPC, районами міста й мапою (пункт 11 плану бойових механік) ----------
  // Знак — { npc, kind, title }: kind ready — золотий «?» (можна здати), new — золотий «!» (є нове завдання),
  // taken — сірий «?» (взято, ще не виконано), soon — сріблястий «!» (відкриється за 1–3 рівні).
  // Джерела знаків — функції save → [знак] у QUEST_MARK_SOURCES: тут (Артеміда, сюжетні квести),
  // commissions.js (доручення NPC), prof2.js (друга професія). «Шлях відреченого» — без знака, доки його не розпочато;
  // у «Сфери Велеса» видавця немає — теж без знака. У Артеміди «!» — лише коли є вільне місце для завдання.
  const QUEST_MARK = {
    soonLevels: 3,
    order: ["ready", "new", "taken", "soon"],                  // сильніший знак перекриває слабший
    sign: { ready: "?", new: "!", taken: "?", soon: "!" },
    label: { ready: "Можна здати", new: "Нове завдання", taken: "Взято, ще не виконано", soon: "Скоро нове завдання" }
  };
  // Де стоїть NPC: { region, spot } — spot: район на мапі міста або локація на мапі світу; { loc } — локація
  const NPC_AT = {
    guild_admin: { region: "city", spot: "south" }, captain: { region: "city", spot: "north" }, steward: { region: "city", spot: "center" },
    kuzma: { region: "city", spot: "trade" }, scrooge: { region: "city", spot: "trade" },
    nun: { loc: "temple" }, ostap: { loc: "tavern" }, shaman: { loc: "temple" },
    brokk: { region: "svartgard", spot: "brokk" }, eitri: { region: "svartgard", spot: "brokk" }, p2_ulf: { region: "svartgard", spot: "palace" }
  };
  const QUEST_MARK_SOURCES = [];
  const soonBy = (lvl, need) => lvl < need && need - lvl <= QUEST_MARK.soonLevels;
  function npcPlace(npc) {
    const at = NPC_AT[npc] || RPG.p2NpcAt?.(npc);
    if (!at) return null;
    if (!at.loc) return at;
    const L = RPG.LOCATIONS?.[at.loc];
    return L ? { region: L.region || "start", spot: at.loc } : null;
  }
  // Чи можна дійти до місця: світ відкритий, район міста не зачинений (сріблястий «!» — і на зачиненому районі)
  function placeOpen(save, p, kind) {
    if (!p) return false;
    if (RPG.isRegionOpen && !RPG.isRegionOpen(save, p.region)) return false;
    if (kind === "soon") return true;
    const city = RPG.cityOf?.(p.region);
    const d = city && (RPG.LOCATIONS?.[city]?.districts || []).find(x => x.id === p.spot);
    return !d || !RPG.isDistrictOpen || RPG.isDistrictOpen(save, d);
  }
  // Усі знаки гри: [{ npc, kind, title, place }]
  function questMarks(save) {
    const out = [];
    for (const src of QUEST_MARK_SOURCES) for (const m of src(save) || []) out.push({ ...m, place: m.place || npcPlace(m.npc) });
    return out;
  }
  // Підсумок кількох знаків: найсильніший знак і рядки підказки — по рядку на завдання, від сильнішого знака
  function markView(list) {
    const kind = QUEST_MARK.order.find(k => list.some(m => m.kind === k));
    if (!kind) return null;
    const lines = [...new Set(QUEST_MARK.order.flatMap(k => list.filter(m => m.kind === k).map(m => `${QUEST_MARK.label[k]}: ${m.title}`)))];
    return { kind, sign: QUEST_MARK.sign[kind], label: QUEST_MARK.label[kind], lines };
  }
  // Знак NPC (картка, розмова, вкладка) — { kind, sign, label, lines } або null
  const npcMark = (save, npc, marks = questMarks(save)) => markView(marks.filter(m => m.npc === npc));
  // Знаки місць мапи одного світу (локації або райони міста): { [spot]: знак }
  function spotMarks(save, region, marks = questMarks(save)) {
    const by = {};
    for (const m of marks) if (m.place?.region === region && placeOpen(save, m.place, m.kind)) (by[m.place.spot] ??= []).push(m);
    return Object.fromEntries(Object.entries(by).map(([k, l]) => [k, markView(l)]));
  }
  // Знаки вкладок світів: лише «є що здати» і «є нове завдання»
  function regionMarks(save, marks = questMarks(save)) {
    const by = {};
    for (const m of marks) if ((m.kind === "ready" || m.kind === "new") && placeOpen(save, m.place, m.kind)) (by[m.place.region] ??= []).push(m);
    return Object.fromEntries(Object.entries(by).map(([k, l]) => [k, markView(l)]));
  }

  // Артеміда: дошка завдань (лише коли є вільне місце), нагороди за чемпіонів, «Час дослідити», «Шлях професії»
  QUEST_MARK_SOURCES.push(save => {
    const A = "guild_admin", out = [], lvl = save.character.level || 1, q = state(save), max = maxActive(save);
    for (const quest of q.active) out.push({ npc: A, kind: isComplete(save, quest) ? "ready" : "taken", title: questTitle(quest) });
    for (const b of q.bounties) out.push({ npc: A, kind: "ready", title: `Нагорода за чемпіона: ${b.name}` });
    if (q.active.length < max) out.push({ npc: A, kind: "new", title: `дошка завдань (взято ${q.active.length}/${max})` });
    const ex = exploreInfo(save);
    if (ex?.canStart) out.push({ npc: A, kind: "new", title: `«${EXPLORE.name}»` });
    else if (ex?.part) out.push({ npc: A, kind: ex.complete ? "ready" : "taken", title: `«${EXPLORE.name}» (${ex.index}/${ex.total})` });
    else if (!ex && soonBy(lvl, EXPLORE.minLevel)) out.push({ npc: A, kind: "soon", title: `«${EXPLORE.name}» — з ${EXPLORE.minLevel} рівня` });
    const members = RPG.partyMembers ? RPG.partyMembers(save) : [save];
    for (const ms of members) {
      const pr = professionInfo(ms), who = members.length > 1 ? `${ms.character.name}: ` : "";
      if (pr?.canStart) out.push({ npc: A, kind: "new", title: `${who}«${PROFESSION.name}»` });
      else if (pr?.part || pr?.final) out.push({ npc: A, kind: pr.complete ? "ready" : "taken",
        title: `${who}«${professionName(ms)}»${pr.part ? ` (${pr.index}/${pr.total})` : ""}` });
      else if (!pr && ms.character.classId === RPG.DEFAULT_CLASS && soonBy(ms.character.level || 1, PROFESSION_QUEST_LEVEL))
        out.push({ npc: A, kind: "soon", title: `${who}«${PROFESSION.name}» — з ${PROFESSION_QUEST_LEVEL} рівня` });
    }
    return out;
  });
  // Капітан варти — «Брама»; Розпорядник Захар — «Збір вугілля»; Скрудж; Відречений (лише розпочатий квест)
  QUEST_MARK_SOURCES.push(save => {
    const out = [], lvl = save.character.level || 1;
    const gt = gateInfo(save), gn = `«${GATE.name}»`;
    if (gt.part) out.push({ npc: "captain", kind: gt.complete ? "ready" : "taken", title: `${gn} (${gt.index}/${gt.total})` });
    else if (!gt.done && gt.canStart) out.push({ npc: "captain", kind: "new", title: gn });
    else if (!gt.done && save.character.classId === RPG.DEFAULT_CLASS && soonBy(lvl, NORTH_PEASANT_LEVEL))
      out.push({ npc: "captain", kind: "soon", title: `${gn} — з ${NORTH_PEASANT_LEVEL} рівня` });
    const co = coalInfo(save);
    if (co.taken) out.push({ npc: "steward", kind: co.complete ? "ready" : "taken", title: `«${COAL.name}»` });
    else if (co.canStart) out.push({ npc: "steward", kind: "new", title: `«${COAL.name}»` });
    const sc = scroogeInfo(save), sn = `«${SCROOGE.name}»`, tml = RPG.TRADE_MIN_LEVEL || 20;
    if (sc.stage === "none" && lvl >= tml) out.push({ npc: "scrooge", kind: "new", title: sn });
    else if (sc.stage === "none" && soonBy(lvl, tml)) out.push({ npc: "scrooge", kind: "soon", title: `${sn} — з ${tml} рівня` });
    else if (sc.stage === "offer") out.push({ npc: "scrooge", kind: "new", title: sn });
    else if (sc.stage === "hunt") out.push({ npc: "scrooge", kind: sc.complete ? "ready" : "taken", title: sn });
    else if (["buy", "penalty", "sell"].includes(sc.stage)) out.push({ npc: "scrooge", kind: "taken", title: sn });
    const sh = shamanState(save).stage, shn = `«${SHAMAN.name}»`;
    if (sh === 1) out.push({ npc: "shaman", kind: "new", title: shn });
    else if (sh === 2) out.push({ npc: "shaman", kind: shamanInfo(save).complete ? "ready" : "taken", title: shn });
    else if (sh === 3) out.push({ npc: "shaman", kind: "taken", title: shn });
    else if (sh === 4) out.push({ npc: "shaman", kind: "ready", title: shn });
    return out;
  });

  // ---------- Трекер завдань (екран «Локація») і сповіщення «виконано» ----------
  // Позначки «📌» з журналу: save.story.questPins = [key], до QUEST_TRACK.max; без позначок трекер показує місцеві завдання
  const QUEST_TRACK = { max: 3 };
  function questPins(save) {
    save.story ??= {};
    if (!Array.isArray(save.story.questPins)) save.story.questPins = [];
    return save.story.questPins;
  }
  const isQuestPinned = (save, key) => questPins(save).includes(key);
  // Позначити / зняти позначку → { ok, pinned, reason }
  function toggleQuestPin(save, key) {
    const pins = questPins(save), i = pins.indexOf(key);
    if (i >= 0) { pins.splice(i, 1); return { ok: true, pinned: false }; }
    if (pins.length >= QUEST_TRACK.max) return { ok: false, reason: `У трекері вже ${QUEST_TRACK.max} завдання — спершу зніміть позначку з іншого.` };
    pins.push(key);
    return { ok: true, pinned: true };
  }
  // Записи трекера для локації loc: { list: [запис журналу], pinned: чи це позначені }
  function questTracker(save, loc, log = questLog(save)) {
    const pins = questPins(save);
    const keys = new Set(log.map(q => q.key));
    for (let i = pins.length - 1; i >= 0; i--) if (!keys.has(pins[i])) pins.splice(i, 1);   // здане чи скасоване — позначка зникає
    // Серце поточної локації (hearts.js) — завжди окремим рядком, поза лічильником позначок
    const heart = loc ? log.find(q => q.key === "heart:" + loc) || null : null;
    const rest = log.filter(q => q !== heart);
    if (pins.length) return { list: rest.filter(q => pins.includes(q.key)), pinned: true, heart };
    return { list: loc ? rest.filter(q => !q.heart && q.local?.(loc) && (!q.grp || !RPG.hasSecondGroup?.(save) || q.grp === RPG.activeGroup(save))).slice(0, QUEST_TRACK.max) : [], pinned: false, heart };
  }
  // Щойно виконані завдання (готові здати), про які ще не повідомляли: [запис журналу]. Перший виклик у сейві — без сповіщень.
  function questsJustReady(save, log = questLog(save)) {
    save.story ??= {};
    const ready = log.filter(q => q.ready && q.key).map(q => q.key);
    const first = !Array.isArray(save.story.questReady);
    const seen = new Set(first ? ready : save.story.questReady);
    const fresh = first ? [] : log.filter(q => q.ready && q.key && !seen.has(q.key));
    save.story.questReady = ready;                 // лише ті, що зараз готові: здане й узяте знову — повідомить ще раз
    return fresh;
  }

  Object.assign(RPG, {
    QUEST_MARK, QUEST_MARK_SOURCES, NPC_AT, questMarks, npcMark, spotMarks, regionMarks, npcPlace,
    QUEST_TRACK, questPins, isQuestPinned, toggleQuestPin, questTracker, questsJustReady,
    locFoes, addChampionBounty, claimBounty, bountyRewardText, expBonusParts, EXP_BONUS_EXTRA, grantPartyExp, partyExpText, questLog,
    QUEST_MAX_ACTIVE: MAX_ACTIVE, QUEST_MAX_ACTIVE_PRO: MAX_ACTIVE_PRO, QUEST_MAX_SAME: MAX_SAME, questMaxActive: maxActive, questSameCount: sameCount,
    questState: state, fillOffers, questTitle, questProgress, isQuestComplete: isComplete,
    describeReward, acceptQuest, abandonQuest, turnInQuest, questOnKill, questWhere, questTopWorld: topWorld,
    QUEST_STARS, SOLO_QUEST, SOLO_HINT, questStars: starsOf, questMaxStars: maxStars, starQuest, questLocs, questEncounter, questLeaderAt,
    EXPLORE, storyState, isCentralOpen, isHiringOpen, CENTRAL_MIN_LEVEL, exploreInfo, describeExploreReward, startExplore, turnInExplore,
    NORTH_PEASANT_LEVEL, canPassNorth,
    SHAMAN, shamanState, shamanDue, shamanMeet, shamanInfo, shamanAdvance, shamanRite, shamanSign, shamanCheckpoint, shamanTaskDef,
    VELES, velesState, velesStrangerDue, velesGiveOrb, velesAdvance, velesPlaceOrb, springLeft, springCooldown, drinkSpring, springExpMult,
    PROFESSION, PROFESSION_BRANCHES, PROFESSION_QUEST_LEVEL, PROFESSION_END, PROFESSION_REFUSE,
    professionState, professionInfo, professionName, professionBranches, professionCheckpoint, startProfession, turnInProfession,
    GATE, gateState, isGateOpen, gateInfo, startGate, turnInGate,
    COAL, coalState, coalInfo, isCoalDone, startCoal, turnInCoal,
    SCROOGE, scroogeState, scroogeTick, scroogeInfo, scroogeCounter, scroogeTimer, scroogeAsk, scroogeAccept, scroogeTurnIn,
    scroogeOnBuy, scroogeOnSell, scroogePriceMult, scroogeSellRate, scroogePopNote
  });
})(window.RPG);
