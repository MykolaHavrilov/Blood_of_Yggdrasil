// ============================================================
// groups.js — ДРУГА ГРУПА (етап 6 плану «Тактика і друга група», v0.9.73; рішення користувача 2026-12-14)
//
// Дві групи героїв. Поля АКТИВНОЇ групи лежать там, де й були (save.character, save.party, save.inventory, save.location…),
// тож бій, дорога, інвентар і завдання працюють як раніше. Неактивна група — у save.groups.other (ті самі поля,
// save.js → GROUP_KEYS); switchGroup міняє їх місцями (save.js → swapGroupFields).
// Спільне для обох груп: золото, знання й майстерність ремесла, алхімія (save.js → GROUP_SHARED_CHAR), скрині й доми,
// сюжет, завдання й доручення (зараховуються лише групі, що взяла: quest.grp), Замовлення Мерії, серця, налаштування.
//   save.groups = { active: 1|2, other: { no, character, … } | null, waiting: [напарник…], notice?: текст }
//   waiting — напарники розпущеної групи 2 (смертельний режим), яким не знайшлось місця в гостьових кімнатах:
//   чекають у гільдії авантюристів Свартгарда, звідки їх може забрати будь-яка група (takeWaiting).
// Неактивна група стоїть, де стояла; її дорога чи експедиція йде далі в реальному часі (рахується, коли група знову активна).
// Перемикатися — поза боєм, данжем і лабіринтом (canSwitch; бій на сторінці — RPG.battleBusy, page-game.js).
//
// Відкриття — завдання «Друга дружина» Радсвіда, управителя гільдії авантюристів Свартгарда (район «Кузні «Свартгарда»»):
//   save.story.second = { stage } — 1: потрібен лист від Артеміди; 2: зачистити данж Свартальвгейму (бос данжу в save.dungeon);
//   3: внесок SECOND.fee і новий лідер (createLeader); 4: група 2 є чи була (після розпуску — новий лідер за той самий внесок).
// Лідер — герой SECOND.leaderLevel рівня з професією тіру 2 на вибір, набір найманця за рідкістю (party.js → makeRecruit).
// Смертельний режим: лідер без життів — група 2 розпускається (dissolveSecond): напарники — у гостьові кімнати домів
// (немає місця — у гільдію Свартгарда), речі лідера й торба групи — у «мішок загиблого» (party.js → DEATH_BAG_MS).
//
// Підключається ПІСЛЯ party.js.
// ============================================================

(function (RPG) {
  const SECOND = { fee: 50000, leaderLevel: 30, city: "svartgard", district: "forges", npc: "svart_guild", dungeonRegion: "svart",
    name: "Друга дружина" };
  const STAGE = { asked: 1, letter: 2, dungeon: 3, done: 4 };
  const NAME_MAX = 20;
  const GUILD_PLACE = "Радсвід — Свартгард, Кузні «Свартгарда» (гільдія авантюристів)";

  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const root = save => { let r = save; while (r && r.memberIndex) r = Object.getPrototypeOf(r); return r; };

  // ---------- Стан ----------
  const activeGroup = save => (root(save)?.groups?.active === 2 ? 2 : 1);
  const otherGroup = save => (isObj(root(save)?.groups?.other) ? root(save).groups.other : null);
  const hasSecondGroup = save => !!otherGroup(save);
  function waitingList(save) {
    const r = root(save);
    if (!isObj(r.groups)) return [];
    if (!Array.isArray(r.groups.waiting)) r.groups.waiting = [];
    return r.groups.waiting;
  }
  function groupsState(save) {
    const r = root(save);
    if (!isObj(r.groups)) r.groups = { active: 1, other: null, waiting: [] };
    return r.groups;
  }
  function secondState(save) {
    const r = root(save);
    r.story ??= {};
    const s = isObj(r.story.second) ? r.story.second : (r.story.second = {});
    s.stage = Number.isInteger(s.stage) && s.stage >= 0 && s.stage <= STAGE.done ? s.stage : 0;
    return s;
  }
  // Група no (1 чи 2) як сейв ЛИШЕ ДЛЯ ЧИТАННЯ (імена, підсумок гри, рахунок): активна — сам сейв, неактивна — «вигляд»; немає — null
  function groupView(save, no) {
    const r = root(save);
    if (no === activeGroup(r)) return r;
    const o = otherGroup(r);
    if (!o) return null;
    const view = Object.create(r);
    for (const k of RPG.GROUP_KEYS || []) view[k] = o[k];
    // спільне героя (золото, ремесло) зараз у героя активної групи — для читання беремо звідти
    view.character = Object.assign({}, o.character);
    for (const k of RPG.GROUP_SHARED_CHAR || []) if (k in r.character) view.character[k] = r.character[k];
    return view;
  }
  // Герої неактивної групи: [лідер / головний, напарник…]
  function otherMembers(save) {
    const view = groupView(save, activeGroup(save) === 2 ? 1 : 2);
    return !view ? [] : RPG.partyMembers ? RPG.partyMembers(view) : [view];
  }
  // Імена всіх героїв поза активною групою (неактивна група й ті, що чекають у гільдії) — щоб імена не повторювались
  function otherGroupNames(save) {
    return [...otherMembers(save).map(ms => ms.character.name), ...waitingList(save).map(m => m.character.name)];
  }
  // Де стоїть неактивна група — для кнопки перемикання
  function otherWhere(save) {
    const o = otherGroup(save);
    if (!o) return "";
    if (o.travel) return "у дорозі";
    const map = o.location?.map;
    const loc = RPG.LOCATIONS?.[map];
    if (!loc) return map || "";
    const d = o.location?.district && (loc.districts || []).find(x => x.id === o.location.district);
    return d ? `${loc.name}, ${d.name}` : loc.name;
  }

  // ---------- Перемикання ----------
  function canSwitch(save) {
    const r = root(save);
    if (!hasSecondGroup(r)) return { ok: false, reason: "Другої групи ще немає." };
    if (r.gameOver) return { ok: false, reason: "Гру завершено." };
    if (RPG.battleBusy) return { ok: false, reason: "Посеред бою групу не змінити." };
    if (r.dungeon) return { ok: false, reason: "Спершу завершіть або покиньте данж." };
    if (r.groups?.dissolve) return { ok: false, reason: "Друга група розпускається — оновіть сторінку." };
    return { ok: true, to: activeGroup(r) === 2 ? 1 : 2 };
  }
  function switchGroup(save) {
    const r = root(save);
    const can = canSwitch(r);
    if (!can.ok) return can;
    if (!RPG.swapGroupFields(r)) return { ok: false, reason: "Другої групи ще немає." };
    return { ok: true, to: activeGroup(r) };
  }

  // ---------- Завдання «Друга дружина» ----------
  const atGuild = save => { const w = RPG.whereIs?.(save); return !!w && w.region === SECOND.city && w.spot === SECOND.district; };
  function secondAsk(save) {
    const r = root(save), s = secondState(r);
    if (s.stage) return { ok: false, reason: "Завдання вже взято." };
    if (!RPG.isHiringOpen?.(r)) return { ok: false, reason: `Радсвід говорить про дружини лише з тими, кому вже відкрито найм (особливе завдання «${RPG.EXPLORE?.name || "Час дослідити"}» Артеміди).` };
    s.stage = STAGE.asked;
    return { ok: true };
  }
  // Артеміда пише лист-рекомендацію (Гільдія авантюристів Дубової Застави)
  function secondLetter(save) {
    const s = secondState(save);
    if (s.stage !== STAGE.asked) return { ok: false, reason: "Листа зараз не потрібно." };
    s.stage = STAGE.letter;
    return { ok: true };
  }
  // Після кожної перемоги над ворогом (quests.js → questOnKill): бос данжу Свартальвгейму, коли група в цьому данжі
  function secondOnKill(save, enemyId) {
    const r = root(save), s = secondState(r);
    if (s.stage !== STAGE.letter || !r.dungeon) return [];
    const d = RPG.DUNGEONS?.[r.dungeon.id];
    const loc = d && RPG.LOCATIONS?.[d.location];
    if (!d || loc?.region !== SECOND.dungeonRegion) return [];
    if (enemyId !== d.boss && enemyId !== `dark_soul_${r.dungeon.id}`) return [];
    s.stage = STAGE.dungeon;
    return [`«${SECOND.name}»: данж «${d.name}» зачищено — Радсвід чекає з внеском`];
  }
  const LEADER_CLASSES = () => Object.keys(RPG.CLASSES).filter(id => RPG.CLASSES[id].tier === 2 && RPG.CLASSES[id].requires?.quest === "profession");
  function canCreateLeader(save) {
    const r = root(save), s = secondState(r);
    if (s.stage < STAGE.dungeon) return { ok: false, reason: "Спершу виконайте завдання Радсвіда «Друга дружина»." };
    if (hasSecondGroup(r)) return { ok: false, reason: "Друга група вже є." };
    if (!atGuild(r)) return { ok: false, reason: "Лідера приймають у гільдії авантюристів Свартгарда (Кузні «Свартгарда»)." };
    if ((r.character.gold || 0) < SECOND.fee) return { ok: false, gold: true, reason: `Внесок гільдії — ${RPG.fmtNum?.(SECOND.fee) || SECOND.fee} золота (у вас ${RPG.fmtNum?.(r.character.gold || 0) || r.character.gold}).` };
    return { ok: true };
  }
  // Новий лідер групи 2: { name, gender: "m"|"f", classId } → { ok, name }
  function createLeader(save, opts = {}) {
    const r = root(save);
    const can = canCreateLeader(r);
    if (!can.ok) return can;
    const name = String(opts.name || "").trim().replace(/\s+/g, " ");
    if (!name) return { ok: false, reason: "Вкажіть ім'я лідера." };
    if (name.length > NAME_MAX) return { ok: false, reason: `Ім'я — до ${NAME_MAX} літер.` };
    const taken = new Set([...RPG.partyMembers(r).map(ms => ms.character.name), ...(RPG.allGuests?.(r) || []).map(g => g.character.name), ...otherGroupNames(r)]);
    if (taken.has(name)) return { ok: false, reason: `Герой на ім'я ${name} уже є.` };
    if (!LEADER_CLASSES().includes(opts.classId)) return { ok: false, reason: "Оберіть професію." };
    const gender = opts.gender === "f" ? "f" : "m";
    const fresh = RPG.makeRecruit(r, { name, gender, classId: opts.classId, level: SECOND.leaderLevel });
    const ch = fresh.character;
    // Навички своєї професії — уже вивчені на 1 рівень (ті, до яких дозволяє володіння зброєю)
    ch.skills ??= {};
    for (const [id, sk] of Object.entries(RPG.SKILLS || {})) {
      if (sk.cls !== opts.classId || ch.skills[id]) continue;
      if (!sk.weapon || (RPG.skillMastery ? RPG.skillMastery(fresh, sk) : 0) >= (sk.req || 0)) ch.skills[id] = 1;
    }
    if (r.hardcore) ch.lives = RPG.HC_LIVES;
    ch.hireLevels = RPG.heroLevels(ch);                        // рахунок гри: рівні, прокачані після створення
    ch.regenAt = Date.now();
    r.character.gold -= SECOND.fee;
    const g = groupsState(r);
    g.other = {
      no: g.active === 2 ? 1 : 2,
      character: ch, equipment: fresh.equipment, battleQueue: ["attack"], party: [], inventory: [],
      location: { map: SECOND.city, page: "game", district: SECOND.district },
      belt: Array(RPG.BELT_SLOTS || 5).fill(null), keys: {}
    };
    secondState(r).stage = STAGE.done;
    return { ok: true, name };
  }

  // ---------- Напарники, що чекають у гільдії Свартгарда ----------
  function takeWaiting(save, id) {
    const r = root(save);
    if (!atGuild(r)) return { ok: false, reason: "Вони чекають у гільдії авантюристів Свартгарда." };
    const list = waitingList(r), i = list.findIndex(m => m.id === id);
    if (i < 0) return { ok: false, reason: "Цього героя в гільдії немає." };
    if (RPG.partySize(r) >= RPG.MAX_PARTY) return { ok: false, reason: `Група вже повна (${RPG.MAX_PARTY} героїв).` };
    const [m] = list.splice(i, 1);
    m.character.regenAt ??= Date.now();
    RPG.partyState(r).push(m);
    return { ok: true, name: m.character.name };
  }

  // ---------- Смертельний режим: лідер групи 2 без життів ----------
  // party.js → hardcoreResolve ставить позначку groups.dissolve; groupPending (requireSave кожної сторінки) розпускає групу.
  // Після цього активна — група 1, друга група — порожня.
  function dissolveSecond(save, now = Date.now()) {
    const r = root(save);
    if (!hasSecondGroup(r)) return null;
    if (activeGroup(r) !== 2) RPG.swapGroupFields(r);         // група 2 — у корінь сейву на час розпуску
    delete r.groups.dissolve;
    const leader = r.character;
    const from = leader.name;
    const bagMs = RPG.DEATH_BAG_MS || 30 * 60 * 1000;
    const toBag = ref => { if (ref && RPG.ITEMS[RPG.refId(ref)]) { (r.deathBag ??= []).push({ ref, from, until: now + bagMs }); return 1; } return 0; };
    let bag = 0;
    for (const slot in r.equipment || {}) bag += toBag(r.equipment[slot]);
    for (const ref of r.inventory || []) bag += toBag(ref);
    for (const id of r.belt || []) if (id) bag += toBag({ id, qty: 1 });
    for (const [id, n] of Object.entries(r.runes || {})) if (n > 0) bag += toBag({ id, qty: n });   // мішечок для рун групи
    for (const e of r.expeditions || []) for (const ref of e.bag?.items || []) bag += toBag(ref);   // здобич експедиції групи 2
    const keys = Object.entries(isObj(r.keys) ? r.keys : {});
    // Напарники — у гостьові кімнати (спершу дім у Свартгарді), решта — чекає в гільдії Свартгарда
    const team = (r.party || []).splice(0);
    const houses = [...(r.houses || [])].filter(h => h?.guest).sort((a, b) => Number(b.key === "svart") - Number(a.key === "svart"));
    let rooms = 0;
    for (const h of houses) {
      h.guests ??= [];
      while (team.length && h.guests.length < (RPG.GUEST_ROOM_SIZE || 10)) { h.guests.push(team.shift()); rooms++; }
    }
    const waiting = team.length;
    waitingList(r).push(...team);
    const gained = Math.max(0, RPG.heroLevels(leader) - (leader.hireLevels ?? RPG.heroLevels(leader)));
    (r.hcFallen ??= []).push({ name: from, f: RPG.heroGender({ character: leader }) === "f", cls: RPG.getClass(leader.classId).name,
      level: leader.level, kills: leader.kills || 0, gained, at: now });
    RPG.swapGroupFields(r);                                    // група 1 — знову активна
    r.groups.other = null;
    for (const [id, n] of keys) if (n > 0) RPG.addKeys ? RPG.addKeys(r, id, n) : ((r.keys ??= {})[id] = (r.keys[id] || 0) + n);   // ключі від данжів — групі 1
    const f = RPG.heroGender({ character: leader }) === "f";
    r.groups.notice = `☠ ${from} ${f ? "загинула" : "загинув"} утретє — друга група розпущена. ` +
      (rooms ? `Напарники в гостьових кімнатах домів: ${rooms}. ` : "") +
      (waiting ? `Чекають у гільдії авантюристів Свартгарда: ${waiting}. ` : "") +
      (bag ? `Речі лідера й торба групи — у «мішку загиблого» (${bag}). ` : "") +
      `Нового лідера можна прийняти в Радсвіда за ${RPG.fmtNum?.(SECOND.fee) || SECOND.fee} золота.`;
    return { leader: from, rooms, waiting, bag };
  }
  // Під час завантаження сторінки: позначений розпуск групи 2 → { dissolved } або null
  function groupPending(save, now = Date.now()) {
    const r = root(save), g = r?.groups;
    if (!isObj(g) || !g.dissolve) return null;
    if (!hasSecondGroup(r)) { delete g.dissolve; return null; }
    return { dissolved: dissolveSecond(r, now) };
  }
  // Відкладене повідомлення (розпуск групи 2) — забрати один раз
  function groupNoticePop(save) {
    const g = root(save)?.groups;
    if (!isObj(g) || !g.notice) return null;
    const t = g.notice;
    delete g.notice;
    return t;
  }

  // ---------- Журнал завдань ----------
  function secondQuestLog(save) {
    const s = secondState(save);
    if (!s.stage || s.stage >= STAGE.done) return [];
    const line = {
      [STAGE.asked]: "Отримати лист-рекомендацію від Артеміди (Дубова Застава, Гільдія авантюристів).",
      [STAGE.letter]: "Зачистити будь-який данж Свартальвгейму (перемогти його боса).",
      [STAGE.dungeon]: `Повернутися до Радсвіда з внеском ${RPG.fmtNum?.(SECOND.fee) || SECOND.fee} золота й обрати лідера другої групи.`
    }[s.stage];
    return [{ key: `second:${s.stage}`, title: `«${SECOND.name}» (${s.stage}/3)`, special: true, lines: [line, "Нагорода: друга група героїв"],
      where: s.stage === STAGE.asked ? "Артеміда — Дубова Застава, Південний район (Гільдія авантюристів)" : GUILD_PLACE,
      ready: s.stage === STAGE.dungeon }];
  }

  Object.assign(RPG, {
    SECOND, SECOND_STAGE: STAGE, activeGroup, otherGroup, hasSecondGroup, groupView, otherMembers, otherGroupNames, otherWhere, waitingList,
    canSwitch, switchGroup, secondState, secondAsk, secondLetter, secondOnKill, LEADER_CLASSES, canCreateLeader, createLeader,
    takeWaiting, dissolveSecond, groupPending, groupNoticePop, secondQuestLog
  });
})(window.RPG);
