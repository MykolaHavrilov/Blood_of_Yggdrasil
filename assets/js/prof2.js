// ============================================================
// prof2.js — квести другої професії, 45–49 рівень (дані — data/prof2.js, задум — H:\Game_NEW\Друга професія — квести 45–49 рівня.md).
//
// Ланцюжок у кожного героя свій (ms.character.prof2), за першою професією (classBase):
//   1) з 45 рівня Ульф Сто Клинків (Палац королів, Свартгард) дає «Лист Ульфа»; без листа майстри говорять лише загальні фрази;
//   2) 3 квести по 5 завдань (I — з 45, II — з 47, III — з 49 рівня); завдання береться по одному, по черзі;
//      нагорода за завдання — 4% досвіду поточного рівня і золото за рівнем, за квест — знак і ще 10%;
//   3) на 50 рівні Ульф забирає 3 знаки (і лист) і дає обрати гілку другої професії (character.js → promoteClass).
//      Досвід на 50 рівні до обміну набирається лише до шкали 51-го без 1000 (character.js → expHold).
// Вбивства й квестові предмети — кожному учаснику бою, у кого таке завдання взяте (quests.js → questOnKill → prof2OnKill):
//   «здобути» — 25% за перемогу (з чемпіона 50%); «бос» — 100%, один предмет на героя.
// Майстри — RPG.NPCS["p2_<id>"] (стоять на своїх бойових локаціях і в районах Свартгарда; page-game.js, page-game-city.js),
// Ульф — RPG.NPCS.p2_ulf; вікно вибору гілки — page-game-places.js (дія «prof2_choose»).
// ============================================================

(function (RPG) {
  const MASTERS = RPG.PROF2_MASTERS || {}, CHAINS = RPG.PROF2_CHAINS || {}, LETTER = RPG.PROF2_LETTER;
  const LETTER_LEVEL = 45;               // з цього рівня — лист Ульфа і Палац королів
  const EXCHANGE_LEVEL = 50;             // обмін знаків
  const DROP_CHANCE = 0.25, DROP_CHANCE_CHAMPION = 0.5;
  const TASK_EXP_PCT = 4, QUEST_EXP_PCT = 10;   // % досвіду поточного рівня
  const GOLD_PER_LEVEL = 150;            // золото за завдання = рівень × 150 (≈ здобич з 50 ворогів 45 рівня)
  const TASKS = 5, QUESTS = 3;
  // Підказка Ульфа перед вибором гілки: атрибут, що пасує гілці (рішення 2026-12-02: вибір вільний, Ульф лише підказує)
  const BRANCH_HINT = { patriarch: "int", bishop: "spi", assassin: "str", poisoner: "agi" };
  const ULF = { name: "Ульф Сто Клинків", portrait: "npc_svart_mentor", where: "Свартгард, Палац королів",
    story: "Старий дверг-воїн, Наставник другої професії. Кажуть, за життя зламав сто клинків — і кожен навчив його чогось, чого не вчив жоден майстер." };
  // Назви всередині складених рядків перекладаються окремо: шаблони словника «Знак …», «Тір …» (руни, тіри) зачепили б «Знак вартового», «Тір Однорукий»
  const T = x => (RPG.t ? RPG.t(x) : x);
  const GENERIC = "Майстер довго дивиться на вас і хитає головою: «Я не вчу тих, кого ніхто не прислав». " +
    "Кажуть, у Палаці королів Свартгарда старий Ульф Сто Клинків дає листи героям від 45 рівня.";

  // ---------- Стан героя ----------
  function p2State(ms) {
    const ch = ms.character;
    const st = ch.prof2 && typeof ch.prof2 === "object" && !Array.isArray(ch.prof2) ? ch.prof2 : (ch.prof2 = {});
    st.letter = !!st.letter;
    st.done = Math.max(0, Math.min(QUESTS, Math.floor(+st.done || 0)));
    st.task = Math.max(0, Math.min(TASKS, Math.floor(+st.task || 0)));
    st.kills = Math.max(0, Math.floor(+st.kills || 0));
    if (st.done >= QUESTS) st.task = 0;
    return st;
  }
  // Ланцюжок героя: лише з першою професією (tier 2), для якої він є
  function p2Chain(ms) {
    const id = ms.character.classId;
    if ((RPG.getClass(id).tier || 1) !== 2) return null;
    const cls = RPG.classBase ? RPG.classBase(id) : id;
    return CHAINS[cls] ? { cls, chain: CHAINS[cls] } : null;
  }
  const levelOf = ms => ms.character.level || 1;
  // Досвід «до наступного рівня» (смужка поточного рівня) — від нього рахуються нагороди
  function levelGap(ms) {
    const table = RPG.getClass(ms.character.classId).levelTable;
    const lvl = levelOf(ms);
    const gap = RPG.expForLevel(table, lvl + 1) - RPG.expForLevel(table, lvl);
    return gap > 0 ? gap : RPG.expForLevel(table, lvl) - RPG.expForLevel(table, lvl - 1);
  }
  const taskExp = ms => Math.round(levelGap(ms) * TASK_EXP_PCT / 100);
  const questExp = ms => Math.round(levelGap(ms) * QUEST_EXP_PCT / 100);
  const taskGold = ms => levelOf(ms) * GOLD_PER_LEVEL;

  // Де стоїть майстер: «Ім'я — Місце»
  function placeName(at) {
    if (at.loc) return RPG.LOCATIONS[at.loc]?.name || at.loc;
    const d = (RPG.LOCATIONS.svartgard?.districts || []).find(x => x.id === at.district);
    return `${T("Свартгард")}, ${d?.name || at.district}`;
  }
  const masterWhere = key => `${T(MASTERS[key].name)} — ${placeName(MASTERS[key].at)}`;

  // Вороги, що рахуються для «вбити»: звичайні вороги локації і пул її данжу
  const killSets = {};
  function killSet(loc) {
    if (killSets[loc]) return killSets[loc];
    const ids = new Set(RPG.locFoes ? RPG.locFoes(loc) : RPG.LOCATIONS[loc]?.enemies || []);
    const d = RPG.DUNGEONS?.[RPG.LOCATIONS[loc]?.dungeon];
    for (const id of d?.pool || []) if (RPG.ENEMIES[id] && !RPG.ENEMIES[id].boss) ids.add(id);
    return (killSets[loc] = ids);
  }
  const bossOf = dungeon => RPG.DUNGEONS?.[dungeon]?.boss;
  const enemyName = id => RPG.ENEMIES[id]?.name || id;
  const itemName = id => RPG.ITEMS[id]?.name || id;
  const countAny = (save, ids) => ids.reduce((s, id) => s + RPG.countItem(save, id), 0);

  // Опис завдання й поступ: [{ label, have, need, tip? }]
  function taskLabel(t) {
    if (t.kill) return `Перемогти ворогів у локації «${RPG.LOCATIONS[t.kill]?.name || t.kill}»`;
    if (t.drop) return `Здобути: ${t.drop}`;
    if (t.boss) return `Перемогти ${enemyName(bossOf(t.boss))} (данж «${RPG.DUNGEONS[t.boss]?.name || t.boss}») і забрати: ${t.item}`;
    return "Принести: " + t.bring.map(b => `${b.name || itemName(b.ids[0])} ×${b.need}`).join(", ");
  }
  function dropTip(t) {
    const lines = t.from.map(id => `${enemyName(id)} — ${RPG.commEnemyWhere?.(id) || RPG.LOCATIONS[RPG.ENEMIES[id]?.location]?.name || "—"}: ` +
      `${Math.round(DROP_CHANCE * 100)}% за перемогу, з чемпіона ${Math.round(DROP_CHANCE_CHAMPION * 100)}%.`);
    lines.push("Падає лише поки завдання взяте — кожному герою групи, у кого воно є.");
    return lines;
  }
  function taskProgress(save, ms, t) {
    const st = p2State(ms);
    if (t.kill) return [{ label: `Вороги в локації «${RPG.LOCATIONS[t.kill]?.name || t.kill}»`, have: Math.min(st.kills, t.need), need: t.need }];
    if (t.drop) return [{ label: T(t.drop), have: Math.min(RPG.countItem(save, t.itemId), t.need), need: t.need,
      tip: { title: `${t.drop} — де шукати`, lines: dropTip(t) } }];
    if (t.boss) return [{ label: T(t.item), have: Math.min(RPG.countItem(save, t.itemId), 1), need: 1,
      tip: { title: `${t.item} — де шукати`, lines: [`${enemyName(bossOf(t.boss))} — бос данжу «${RPG.DUNGEONS[t.boss]?.name}» ` +
        `(${RPG.LOCATIONS[RPG.DUNGEONS[t.boss]?.location]?.name || "—"}): 100%, один на героя з цим завданням.`] } }];
    return t.bring.map(b => ({ label: T(b.name || itemName(b.ids[0])), have: Math.min(countAny(save, b.ids), b.need), need: b.need }));
  }

  // Повний стан ланцюжка героя
  function p2Info(save, ms) {
    const c = p2Chain(ms);
    if (!c) return null;
    const st = p2State(ms);
    const qi = Math.min(st.done, QUESTS - 1);
    const quest = st.done < QUESTS ? c.chain.quests[st.done] : null;
    const task = quest && st.task ? quest.tasks[st.task - 1] : null;
    const progress = task ? taskProgress(save, ms, task) : [];
    return {
      cls: c.cls, chain: c.chain, st, qi, quest, task, progress,
      letter: st.letter, level: levelOf(ms),
      canLetter: !st.letter && levelOf(ms) >= LETTER_LEVEL,
      canStart: !!quest && st.letter && !st.task && levelOf(ms) >= quest.level,
      complete: !!task && progress.every(p => p.have >= p.need),
      allDone: st.done >= QUESTS,
      canExchange: st.done >= QUESTS && levelOf(ms) >= EXCHANGE_LEVEL,
      branches: RPG.childClasses ? RPG.childClasses(ms.character.classId) : []
    };
  }

  // ---------- Лист Ульфа ----------
  function p2GiveLetter(save, ms) {
    const info = p2Info(save, ms);
    if (!info) return { ok: false, reason: "«Тобі до мене ще рано: спершу стань майстром хоч якоїсь справи.»" };
    if (info.letter) return { ok: false, reason: "«Лист у тебе вже є. Іди.»" };
    if (!info.canLetter) return { ok: false, reason: `«Прийди, коли дійдеш до ${LETTER_LEVEL} рівня.»` };
    if (RPG.fitQty(save, LETTER, 1) < 1) return { ok: false, reason: "Інвентар повний — звільніть місце для листа." };
    RPG.addItem(save, LETTER, 1);
    info.st.letter = true;
    const first = info.chain.quests[0];
    return { ok: true, master: first.master, where: masterWhere(first.master) };
  }

  // ---------- Квест і завдання ----------
  function p2Start(save, ms) {
    const info = p2Info(save, ms);
    if (!info?.canStart) return { ok: false, reason: "Зараз немає квесту, який можна взяти." };
    info.st.task = 1;
    info.st.kills = 0;
    return { ok: true, task: info.quest.tasks[0] };
  }
  function removeAny(save, ids, need) {
    let left = need;
    for (const id of ids) {
      const take = Math.min(left, RPG.countItem(save, id));
      if (take > 0) { RPG.removeItem(save, id, take); left -= take; }
      if (!left) break;
    }
  }
  function p2TurnIn(save, ms) {
    const info = p2Info(save, ms);
    if (!info?.task) return { ok: false, reason: "Немає взятого завдання." };
    if (!info.complete) return { ok: false, reason: "Завдання ще не виконане." };
    const t = info.task, st = info.st;
    const last = st.task >= TASKS;
    if (last && RPG.fitQty(save, info.quest.sign, 1) < 1) return { ok: false, reason: "Інвентар повний — звільніть місце для знака." };
    if (t.drop) RPG.removeItem(save, t.itemId, t.need);
    else if (t.boss) RPG.removeItem(save, t.itemId, 1);
    else if (t.bring) for (const b of t.bring) removeAny(save, b.ids, b.need);
    let exp = taskExp(ms);
    const gold = taskGold(ms);
    ms.character.gold = (ms.character.gold || 0) + gold;
    const out = { ok: true, exp, gold, finished: last, quest: info.quest };
    if (last) {
      RPG.addItem(save, info.quest.sign, 1);
      out.sign = info.quest.sign;
      out.questExp = questExp(ms);
      exp += out.questExp;
      st.done++;
      st.task = 0;
      out.next = st.done < QUESTS ? info.chain.quests[st.done] : null;
    } else {
      st.task++;
      out.task = info.quest.tasks[st.task - 1];
    }
    st.kills = 0;
    out.levelUps = RPG.addExp(ms, exp);
    return out;
  }

  // Бій: вбивства й квестові предмети — учасникам (members), у кого таке завдання взяте. Повертає рядки підсумку бою.
  function p2OnKill(save, enemyId, members, opts = {}) {
    const lines = [];
    const all = RPG.partyMembers ? RPG.partyMembers(save) : [save];
    const multi = all.length > 1;
    // скільки героїв групи (усіх, не лише учасників) зараз на цьому самому завданні — межа предметів у спільному інвентарі
    const onTask = itemId => all.reduce((n, ms) => { const i = p2Info(save, ms); return n + (i?.task?.itemId === itemId ? 1 : 0); }, 0);
    for (const ms of members) {
      const info = p2Info(save, ms);
      const t = info?.task;
      if (!t) continue;
      const head = `«${info.quest.title}»` + (multi ? ` (${ms.character.name})` : "");
      if (t.kill && killSet(t.kill).has(enemyId) && info.st.kills < t.need) {
        info.st.kills++;
        lines.push(`${head}: ${RPG.LOCATIONS[t.kill]?.name} — ${info.st.kills}/${t.need}`);
      } else if (t.drop && t.from.includes(enemyId)) {
        const have = RPG.countItem(save, t.itemId);
        if (have >= t.need * onTask(t.itemId)) continue;
        if (Math.random() >= (opts.champion ? DROP_CHANCE_CHAMPION : DROP_CHANCE)) continue;
        if (RPG.fitQty(save, t.itemId, 1) >= 1) {
          RPG.addItem(save, t.itemId, 1);
          lines.push(`${head}: ${t.drop} — ${Math.min(have + 1, t.need)}/${t.need}`);
        } else lines.push(`${head}: ${t.drop} пропав — інвентар повний`);
      } else if (t.boss && bossOf(t.boss) === enemyId) {
        const have = RPG.countItem(save, t.itemId);
        if (have >= onTask(t.itemId)) continue;
        if (RPG.fitQty(save, t.itemId, 1) >= 1) {
          RPG.addItem(save, t.itemId, 1);
          lines.push(`${head}: ${t.item} — здобуто`);
        } else lines.push(`${head}: ${t.item} пропав — інвентар повний`);
      }
    }
    return lines;
  }

  // ---------- Обмін знаків на другу професію ----------
  function p2Exchange(save, ms, classId) {
    const info = p2Info(save, ms);
    if (!info) return { ok: false, reason: "«У тебе немає чого класти на мій стіл.»" };
    if (!info.allDone) return { ok: false, reason: "Бракує знаків наставників." };
    if (info.level < EXCHANGE_LEVEL) return { ok: false, reason: `Обмін — з ${EXCHANGE_LEVEL} рівня.` };
    if (!info.branches.includes(classId)) return { ok: false, reason: "Такої гілки в цієї професії немає." };
    const r = RPG.promoteClass(ms, classId);
    if (!r.ok) return r;
    for (const q of info.chain.quests) if (RPG.countItem(save, q.sign) > 0) RPG.removeItem(save, q.sign, 1);
    if (RPG.countItem(save, LETTER) > 0) RPG.removeItem(save, LETTER, 1);
    info.st.exchanged = classId;
    info.st.exchangedAt = Date.now();
    return Object.assign(r, { classId, name: RPG.getClass(classId).name });
  }
  // Підказка Ульфа: атрибут, у який герой уклав найбільше, серед атрибутів гілок
  function p2Hint(ms, branches) {
    const base = RPG.investedAttrs ? RPG.investedAttrs(ms).base : {};
    const put = k => Math.max(0, (ms.character.attrs?.[k] || 0) - (base[k] || 0));
    const scored = branches.filter(c => BRANCH_HINT[c]).map(c => ({ c, v: put(BRANCH_HINT[c]) })).sort((a, b) => b.v - a.v);
    if (scored.length < 2 || scored[0].v === scored[1].v) return null;
    return { classId: scored[0].c, attr: BRANCH_HINT[scored[0].c] };
  }

  // ---------- Палац королів ----------
  const homeMembers = save => (RPG.partyMembers ? RPG.partyMembers(save) : [save]).filter(ms => !RPG.isAway?.(ms));
  const p2PalaceOpen = save => homeMembers(save).some(ms => levelOf(ms) >= LETTER_LEVEL);

  // ---------- Журнал квестів ----------
  function p2QuestLog(save) {
    const out = [];
    const all = RPG.partyMembers ? RPG.partyMembers(save) : [save];
    all.forEach((ms, mi) => {
      const info = p2Info(save, ms);
      if (!info || (!info.letter && !info.canLetter)) return;
      const who = all.length > 1 ? ` (${ms.character.name})` : "";
      const ulf = `${ULF.name} — ${ULF.where}`;
      const key = `p2:${mi}:${info.letter ? info.allDone ? "exchange" : `${info.st.done}.${info.st.task || 0}` : "letter"}`;
      if (!info.letter) {
        out.push({ key, title: `«Друга професія»: лист Ульфа${who}`, special: true,
          lines: [`${ULF.name} дає лист героям від ${LETTER_LEVEL} рівня.`], where: ulf, ready: true });
        return;
      }
      if (info.allDone) {
        out.push({ key, title: `«Друга професія»: обмін знаків${who}`, special: true,
          lines: [`Знаки наставників: ${QUESTS}/${QUESTS}`, info.canExchange ? "Ульф чекає зі знаками." : `Обмін — з ${EXCHANGE_LEVEL} рівня.`],
          where: ulf, ready: info.canExchange });
        return;
      }
      const q = info.quest, n = `${info.st.done + 1}/${QUESTS}`;
      if (!info.task) {
        out.push({ key, title: `«${q.title}», квест ${n}${who}`, special: true,
          lines: [levelOf(ms) >= q.level ? "Квест можна взяти." : `З ${q.level} рівня.`, `Знак: ${info.chain.signs[info.st.done]}`],
          where: masterWhere(q.master), ready: levelOf(ms) >= q.level });
        return;
      }
      out.push({ key, title: `«${q.title}», квест ${n}, завдання ${info.st.task}/${TASKS}${who}`, special: true,
        lines: [taskLabel(info.task) + ".",
          ...info.progress.map(p => p.tip ? { text: `${p.label}: ${p.have}/${p.need}`, tip: p.tip } : `${p.label}: ${p.have}/${p.need}`),
          `Нагорода: ${TASK_EXP_PCT}% досвіду рівня і ${RPG.fmtNum ? RPG.fmtNum(taskGold(ms)) : taskGold(ms)} золота`],
        where: masterWhere(q.master), ready: info.complete });
    });
    return out;
  }
  // Де стоїть майстер другої професії (quests.js → npcPlace): { loc } або { region: "svartgard", spot: район }
  function p2NpcAt(npc) {
    const m = MASTERS[String(npc).replace(/^p2_/, "")];
    return !m ? null : m.at.loc ? { loc: m.at.loc } : { region: "svartgard", spot: m.at.district };
  }
  // Знаки «!» / «?» другої професії (quests.js → QUEST_MARK_SOURCES): лист і обмін — в Ульфа, квести — у майстрів
  RPG.QUEST_MARK_SOURCES?.push(save => {
    const out = [], all = RPG.partyMembers ? RPG.partyMembers(save) : [save];
    for (const ms of all) {
      const info = p2Info(save, ms);
      if (!info || (!info.letter && !info.canLetter)) continue;
      const who = all.length > 1 ? ` (${ms.character.name})` : "";
      if (!info.letter) { out.push({ npc: "p2_ulf", kind: "new", title: `«Друга професія»: лист Ульфа${who}` }); continue; }
      if (info.allDone) { out.push({ npc: "p2_ulf", kind: info.canExchange ? "ready" : "taken", title: `«Друга професія»: обмін знаків${who}` }); continue; }
      const q = info.quest, npc = "p2_" + q.master, title = `«${q.title}»${who}`, lv = levelOf(ms);
      if (info.task) out.push({ npc, kind: info.complete ? "ready" : "taken", title });
      else if (lv >= q.level) out.push({ npc, kind: "new", title });
      else if (q.level - lv <= (RPG.QUEST_MARK?.soonLevels ?? 3)) out.push({ npc, kind: "soon", title: `${title} — з ${q.level} рівня` });
    }
    return out;
  });

  // ---------- Розмови ----------
  // Хто з групи (вдома) розмовляє з майстром key: герої, у чиєму ланцюжку є квест цього майстра. ctx.p2m[key] — обраний.
  function clientsOf(save, key) {
    const all = RPG.partyMembers ? RPG.partyMembers(save) : [save];
    const out = [];
    all.forEach((ms, i) => {
      if (RPG.isAway?.(ms)) return;
      const c = p2Chain(ms);
      if (key === "ulf" ? (c || p2State(ms).exchanged) : c?.chain.quests.some(q => q.master === key)) out.push(i);
    });
    return out;
  }
  function client(save, key, ctx) {
    const list = clientsOf(save, key);
    if (!list.length) return null;
    ctx.p2m ??= {};
    if (!list.includes(ctx.p2m[key])) ctx.p2m[key] = list[0];
    const ms = RPG.memberSave ? RPG.memberSave(save, ctx.p2m[key]) : save;
    return { ms, index: ctx.p2m[key], list };
  }
  // Майстри, що стоять тут (at: { loc } або { district }) і мають до кого говорити
  function p2MastersAt(save, at) {
    return Object.keys(MASTERS).filter(k => {
      const m = MASTERS[k].at;
      return (at.loc ? m.loc === at.loc : m.district === at.district) && clientsOf(save, k).length;
    }).map(k => "p2_" + k);
  }
  // Квест цього майстра в ланцюжку героя і стан розмови: { kind, info, q, qi, prev }
  /** @returns {any} */
  function masterView(save, ms, key) {
    const info = p2Info(save, ms);
    if (!info) return { kind: "none" };
    const qi = info.chain.quests.findIndex(q => q.master === key);
    const q = info.chain.quests[qi];
    if (!info.letter) return { kind: "noletter", info, q, qi };
    if (qi < info.st.done) return { kind: "done", info, q, qi };
    if (qi > info.st.done) return { kind: "later", info, q, qi, prev: info.chain.quests[info.st.done] };
    if (!info.task) return { kind: levelOf(ms) >= q.level ? "intro" : "level", info, q, qi };
    return { kind: "task", info, q, qi };
  }
  const progressText = info => info.progress.map(p => `${p.label}: ${p.have}/${p.need}`).join(", ");
  function taskLine(info) {
    return `${info.task.say} Завдання ${info.st.task}/${TASKS}: ${taskLabel(info.task)}. Поступ: ${progressText(info)}.`;
  }
  // Репліки «Говорити від імені …» — для групи, де до майстра можуть звернутися кілька героїв
  const switchReplies = key => Array.from({ length: 6 }, (_, j) => ({
    text: (save, ctx) => { const c = client(save, key, ctx); const ms = RPG.memberSave(save, c.list.filter(i => i !== c.index)[j]); return `Говорити від імені: ${ms.character.name}`; },
    show: (save, ctx) => { const c = client(save, key, ctx); return !!c && c.list.length > 1 && c.list.filter(i => i !== c.index)[j] != null; },
    action: (save, ctx) => { const c = client(save, key, ctx); ctx.p2m[key] = c.list.filter(i => i !== c.index)[j]; ctx.p2page = 0; return { to: "start" }; }
  }));
  const bye = { text: "Майстер киває вам на прощання.", replies: [{ text: "Піти.", to: "start" }] };

  // Коротке ім'я для кнопки «Поговорити: …»
  const SHORT = { ingrid: "Інгрід", raven_mother: "Мати Ворона", magni: "Магні" };
  const shortName = key => SHORT[key] || MASTERS[key].name.split(/[ ,]/)[0];
  function masterNpc(key) {
    const m = MASTERS[key];
    const view = (save, ctx) => { const c = client(save, key, ctx); return c ? { c, ...masterView(save, c.ms, key) } : { kind: "none" }; };
    const whoTalks = (save, ctx) => { const c = client(save, key, ctx); return c && c.list.length > 1 ? `(Говорить ${c.ms.character.name}.) ` : ""; };
    return {
      name: m.name, portrait: `npc_prof_${key}`, talk: `Поговорити: ${shortName(key)}`,
      nodes: {
        start: {
          text: (save, ctx) => {
            const v = view(save, ctx);
            const lead = whoTalks(save, ctx);
            if (v.kind === "none") return GENERIC;
            if (v.kind === "noletter") return lead + GENERIC;
            if (v.kind === "done") return lead + v.q.end;
            if (v.kind === "later") return lead + `«Мені вже казали про тебе. Та спершу заверши те, що почав: ${masterWhere(v.prev.master)}.»`;
            if (v.kind === "level") return lead + `«Лист Ульфа бачу. Але ти ще не готовий — приходь на ${v.q.level} рівні.»`;
            if (v.kind === "intro") { ctx.p2page = Math.min(ctx.p2page || 0, v.q.intro.length - 1); return lead + v.q.intro[ctx.p2page]; }
            return lead + taskLine(v.info);
          },
          replies: [
            { text: "Далі…", show: (save, ctx) => { const v = view(save, ctx); return v.kind === "intro" && (ctx.p2page || 0) < v.q.intro.length - 1; },
              action: (save, ctx) => { ctx.p2page = (ctx.p2page || 0) + 1; return { to: "start" }; } },
            { text: "Я берусь за це.", show: (save, ctx) => { const v = view(save, ctx); return v.kind === "intro" && (ctx.p2page || 0) >= v.q.intro.length - 1; },
              action: (save, ctx) => {
                const c = client(save, key, ctx);
                const r = p2Start(save, c.ms);
                ctx.p2page = 0;
                if (!r.ok) return { text: r.reason, error: true };
                return { text: `Квест «${p2Info(save, c.ms).quest.title}» узято. Знак за нього — ${p2Info(save, c.ms).chain.signs[p2Info(save, c.ms).st.done]}.` };
              } },
            { text: "Здати завдання.", show: (save, ctx) => { const v = view(save, ctx); return v.kind === "task" && v.info.complete; },
              action: (save, ctx) => {
                const c = client(save, key, ctx);
                const r = p2TurnIn(save, c.ms);
                if (!r.ok) return { text: r.reason, error: true };
                const fmt = RPG.fmtNum || String;
                const reward = `+${fmt(r.exp + (r.questExp || 0))} досвіду, +${fmt(r.gold)} золота` +
                  (r.levelUps?.length ? `, новий рівень ${r.levelUps.at(-1)}` : "") + ".";
                if (!r.finished) return { text: `Завдання здано. ${reward}` };
                const nextWhere = r.next ? ` Наступний квест — «${r.next.title}», з ${r.next.level} рівня: ${masterWhere(r.next.master)}.` :
                  ` Усі три знаки зібрано — на ${EXCHANGE_LEVEL} рівні їх чекає ${ULF.name} (${ULF.where}).`;
                return { text: `Квест «${r.quest.title}» виконано! Отримано знак: ${itemName(r.sign)}. ${reward}${nextWhere}` };
              } },
            ...switchReplies(key),
            { text: "Хто ти?", to: "story" },
            { text: "До зустрічі.", to: "bye", action: (save, ctx) => { ctx.p2page = 0; return { to: "bye" }; } }
          ]
        },
        story: { text: m.story, replies: [{ text: "Зрозуміло.", to: "start" }] },
        bye
      }
    };
  }

  // Ульф Сто Клинків: лист на 45 рівні, обмін знаків на 50-му
  function ulfView(save, ctx) {
    const c = client(save, "ulf", ctx);
    if (!c) return { kind: "none" };
    const st = p2State(c.ms);
    if (st.exchanged && (RPG.getClass(c.ms.character.classId).tier || 1) >= 3) return { kind: "exchanged", c };
    const info = p2Info(save, c.ms);
    if (!info) return { kind: "none", c };
    if (!info.letter) return { kind: info.canLetter ? "letter" : "young", c, info };
    if (!info.allDone) return { kind: "signs", c, info };
    if (info.level < EXCHANGE_LEVEL) return { kind: "cool", c, info };
    if (!info.branches.length) return { kind: "forging", c, info };
    return { kind: "ready", c, info };
  }
  function missingSigns(info) {
    // кожен знак перекладається окремо: у списку через кому трапляються імена з комою («Магні, син Тора»)
    return info.chain.quests.map((q, i) => i < info.st.done ? null : `${T(info.chain.signs[i])} (${T(MASTERS[q.master].name)})`).filter(Boolean).join(", ");
  }
  const ULF_NPC = {
    name: ULF.name, portrait: ULF.portrait, talk: "Поговорити з Ульфом",
    nodes: {
      start: {
        text: (save, ctx) => {
          const v = ulfView(save, ctx);
          const lead = v.c && v.c.list.length > 1 ? `(Говорить ${v.c.ms.character.name}.) ` : "";
          if (v.kind === "none") return "Старий дверг не підводить очей від точильного каменя: «Я вчу лише тих, хто вже став майстром своєї справи. Іди».";
          if (v.kind === "young") return lead + `Ульф пробує лезо нігтем і хитає головою: «Ще м'який клинок. Прийди, коли дійдеш до ${LETTER_LEVEL} рівня».`;
          if (v.kind === "letter") return lead + "Ульф уперше підводить очі: «Сорок п'ятий… Добре. Майстри твоєї справи ховаються по світах від Хелли — " +
            "без мого слова вони й говорити з тобою не стануть. Візьми лист».";
          if (v.kind === "signs") return lead + "«Сто клинків я зламав за життя — і жоден не витримав без гартування. Принеси три знаки своїх наставників. " +
            `Тоді поговоримо». Бракує: ${missingSigns(v.info)}.`;
          if (v.kind === "cool") return lead + `«Клинок гартований, та ще гарячий. Хай вихолоне — приходь на п'ятдесятому».`;
          if (v.kind === "forging") return lead + "«Три знаки, три наставники, три світи… А клинка для тебе ще не викувано. Друга професія твоєї справи ще в горні. " +
            "Збережи знаки — я покличу, щойно буде готова».";
          if (v.kind === "exchanged") return lead + `Ульф кивком показує на точильний камінь: «Своє лезо ти вже обрав. Тепер ти — ${RPG.getClass(v.c.ms.character.classId).name}, гартуй його сам».` +
            (RPG.levelCap(v.c.ms) > RPG.LEVEL_CAP_PROFESSION ? "" : " «Межа шістдесят відкриється, щойно Сурта буде повалено».");
          return lead + "«Так. Три знаки, три наставники, три світи. Поклади їх на стіл».";
        },
        replies: [
          { text: "Взяти лист.", show: (save, ctx) => ulfView(save, ctx).kind === "letter",
            action: (save, ctx) => {
              const c = client(save, "ulf", ctx);
              const r = p2GiveLetter(save, c.ms);
              if (!r.ok) return { text: r.reason, error: true };
              return { text: `${c.ms.character.name} отримує «Лист Ульфа». «Почни з того, хто тебе вже чекає: ${r.where}».` };
            } },
          { text: "Покласти знаки на стіл.", to: "table", show: (save, ctx) => ulfView(save, ctx).kind === "ready" },
          ...switchReplies("ulf"),
          { text: "Хто ти?", to: "story" },
          { text: "До зустрічі.", to: "bye" }
        ]
      },
      table: {
        text: (save, ctx) => {
          const v = ulfView(save, ctx);
          if (v.kind !== "ready") return "«Стіл порожній. Нема про що говорити».";
          const names = v.info.chain.quests.map(q => MASTERS[q.master].name);
          const hint = p2Hint(v.c.ms, v.info.branches);
          return `Ульф бере кожен знак і коротко називає: «Цей дав тобі ${names[0]}… цей — ${names[1]}… а цей — ${names[2]}. ` +
            "Нечасто бачу таке на своєму столі. У кожної зброї два леза. Одне йде глибше в те, чим ти вже є. Друге дивиться на ту саму зброю інакше. " +
            "Обирай — і не озирайся»." + (hint ? ` «Твої руки звикли до атрибута «${RPG.ATTRS[hint.attr]}» — ${RPG.getClass(hint.classId).name} ляже в них легше. Та вирішувати тобі».` : "");
        },
        replies: [
          { text: "Обрати гілку.", action: "prof2_choose", show: (save, ctx) => ulfView(save, ctx).kind === "ready" },
          { text: "Ще подумаю.", to: "start" }
        ]
      },
      story: { text: ULF.story, replies: [{ text: "Зрозуміло.", to: "start" }] },
      bye: { text: "Ульф повертається до точильного каменя.", replies: [{ text: "Піти.", to: "start" }] }
    }
  };

  if (RPG.NPCS) {
    for (const key of Object.keys(MASTERS)) RPG.NPCS["p2_" + key] = masterNpc(key);
    RPG.NPCS.p2_ulf = ULF_NPC;
  }

  Object.assign(RPG, {
    PROF2_LETTER_LEVEL: LETTER_LEVEL, PROF2_EXCHANGE_LEVEL: EXCHANGE_LEVEL, PROF2_DROP_CHANCE: DROP_CHANCE, PROF2_DROP_CHANCE_CHAMPION: DROP_CHANCE_CHAMPION,
    PROF2_TASK_EXP_PCT: TASK_EXP_PCT, PROF2_QUEST_EXP_PCT: QUEST_EXP_PCT, PROF2_GOLD_PER_LEVEL: GOLD_PER_LEVEL, PROF2_ULF: ULF,
    p2State, p2Chain, p2Info, p2GiveLetter, p2Start, p2TurnIn, p2OnKill, p2Exchange, p2Hint, p2PalaceOpen, p2QuestLog, p2NpcAt,
    p2MastersAt, p2Client: client, p2UlfView: ulfView, p2TaskLabel: taskLabel, p2MasterWhere: masterWhere
  });
})(window.RPG);
