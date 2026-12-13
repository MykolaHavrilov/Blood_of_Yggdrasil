// ============================================================
// data/skills.js — ВОЛОДІННЯ ЗБРОЄЮ та АКТИВНІ НАВИЧКИ
//
// Володіння (save.character.mastery, досвід — masteryExp): меч, кинджал, сокира, лук, посох. Росте за виграні бої (крива 5·n²).
//   Рівень 0–50. Росте в боях; Тренер гільдії (Брут) прискорює.
//   Персонаж 1–9 рівня — максимум 10; з 10 рівня — максимум 20; з професією (ранг 2+) — максимум 50 (MASTERY_PRO_MAX).
//   Бонуси ростуть рівномірно: на 20 — MASTERY_BONUS, на 50 — у 2,5 раза більше (той самий приріст за рівень).
//   Володіння 10 потрібне для зброї 2 виду (кам'яної), 20 — для 3 виду (залізної).
//   Бонуси діють лише для ВДЯГНЕНОЇ зброї цього типу і ростуть з рівнем.
//
// Активні навички (save.character.skills = { skillId: рівень }):
//   рівні 1–10, вивчаються й покращуються у Тренера.
//   Рівень навички не може бути вищим за рівень володіння цією зброєю.
//   У бою їх ставлять у чергу дій. Якщо не та зброя або бракує мани —
//   герой просто б'є звичайним ударом.
//
// Навички професій (cls — ID професії, data/classes.js): вивчаються лише в цій професії.
// Школи магії (school): fire — вогонь, water — вода, wind — вітер, earth — земля
//   (для магів відповідної школи; потрібен посох).
// kind: "attack" — удар/заклинання, "buff" — посилення, "heal" — лікування (healPct, % від макс. HP цілі),
//       area (для heal): "self" (за замовчуванням) — себе; "near" — себе й союзників на відстані ≤ 1 клітини;
//       "group" — усю групу, будь-яка відстань; "wounded" — найпораненішого героя групи.
//       Для всіх лікувань: якщо жодна ціль не поранена — лікує себе, якщо поранений сам;
//       якщо й сам здоровий — чекає, поки походять інші герої раунду, і після кожної дії перевіряє знову;
//       коли всі інші вже походили, а поранених так і немає, — лікування пропускається (наступна дія з черги).
//       Див. battle.js → heroHeal.
//       Лікування на кілька ходів (якщо з'явиться): кожна частка — у хід цілі, на якій воно висить (правило в battle.js).
//       "passive" — постійний бонус, поки навичку вивчено (effects у %, crit/dodge — у пунктах).
// weapon — тип зброї або масив типів; для пасивних — null.
// Додаткові поля (battle.js):
//   turns: [n, n10]   — бaф діє рівно n ходів, а на 10 рівні навички — n10 (замість 3 + рівень/4)
//   kind: "curse"     — прокляття без прямої шкоди (Шаман потойбіччя): потрібна ціль у межах range
//   range: n          — дальність навички (замість звичайної для зброї)
//   cooldown: n       — після використання навичка недоступна n наступних ходів героя (у черзі — звичайний удар)
//   area: n (curse)   — діє на всіх ворогів у радіусі n клітинок від цілі
//   root: n           — ціль n своїх ходів не може рухатися (бити може)
//   bleed: { pct, turns } — кровотеча: pct% макс. здоров'я ворога щоходу, turns ходів (окремо від отрути / вогню)
//   magDown: { pct, turns, count } — −pct% маг. захисту цілі й ще count−1 випадковим ворогам на turns ходів
//   magicResist: [%, +за рівень] (passive) — на стільки % менша магічна шкода по герою
//   bloodPower: cap (passive) — шкода по герою менша на % втраченого здоров'я, але не більше cap%
//   area: "near" (для buff) — посилення отримують і союзники на відстані ≤ 1 клітини
//   area: "guard" (для buff) — на себе або на союзника, якого б'ють 2+ ворогів
//   spread: "adjacent" — удари hits по черзі між усіма ворогами в сусідніх клітинах (≤ 1) від героя
//   spread: "target"   — удари hits по черзі між ціллю та ворогами в радіусі 1 від неї
//   splash: 1          — та сама шкода ще й ворогам у радіусі 1 від цілі
//   vsDefDown: k       — множник шкоди, якщо в цілі вже знижений захист (Залп мисливця)
//   vsUndead: pct      — +pct% шкоди нежиті (data/enemies.js → undead: true)
//   freeze: [шанс%, +за рівень] — шанс заморозити ворога на 2 ходи (не ходить і невразливий)
//   shadow: { pct, turns } — перехід за спину найслабшого ворога (до 3 кл.) і отруйний удар
//            100% атаки + отрута pct% макс. HP ворога на turns ходів
//   extra: [15, 12, 9] (для heal) — ще 3 випадкові союзники отримують ці % (+ ріст рівня навички)
//   group: true (для passive) — бонус діє на всю групу в бою
//   icon: "id"        — чий значок навички показувати, доки свого немає (assets/images/skills/<icon>.webp)
//   taunt: true (buff) — «Провокація» (план бойових механік, пункт 4): поки діє, вороги ближнього бою й танки,
//            що дістають до героя, б'ють лише його (battle.js → pickTarget); у черзі — лише коли такі вороги поруч
//   ДРУГА ПРОФЕСІЯ ЖРЕЦЯ (Патріарх, Єпископ; battle.js). Час — у РАУНДАХ бою, не в ходах героя:
//   cdRounds: [n, +за рівень] — перезарядка в раундах від застосування (Відродження 10 → 5, Піднесення 4)
//   area: "group" (для buff) — посилення на всю групу (у лабіринті — на тих, з ким є ланцюжок обзору)
//   area: "revive" (для buff) — оберіг на одного союзника (battle.js → reviveTarget); revive: [%, +за рівень] —
//            якщо він гине, поки оберіг висить, одразу встає з цими % HP і MP; загибеллю не вважається. Не на себе
//   power: [%, +за рівень] (buff) — атака або сила магії за професією цілі (classes.js → classPowerKind), гібридам — обидва
//   regen: [%, +за рівень] (buff) — у кінці кожного раунду, поки висить, лікує цей % макс. HP
//   healShare: pct (attack) — pct% завданої шкоди лікує найпораненішого союзника
//   martyr: [%, +за рівень] (passive) — раз за прохід (локація чи данж, хоч скільки боїв) герой замість загибелі встає з цим % HP
//   dmgCut: [%, +за рівень] (passive, group) — уся шкода по групі менша на % (після захисту); кілька — найсильніший
//   angel: [%, +за рівень] (passive, group) — раз за бій кожен союзник, у якого після удару лишилось < 25% HP, лікується на %
//   «Раз за бій» у лабіринті — кожна зона (кожна зона — окремий бій).
//   ДРУГА ПРОФЕСІЯ РОЗБІЙНИКА (Убивця, Отруйник; battle.js, рішення користувача 2026-12-09):
//   execute: { below, mult } (attack) — якщо в цілі до удару менше below% здоров'я, шкода × mult
//   blink: n (buff) — перехід за спину найпораненішого ворога (частка HP) до n клітинок; наступний удар героя — точно крит.
//            Немає ворога в межах n або вільної клітинки — навичка пропускається (наступна дія з черги)
//   venom: true (attack) — вішає 1 стак отрути (VENOM нижче) цілі, а зі splash — і кожному ворогові поруч, по кому влучило.
//            Стаки спільні на ворогові (від усіх навичок і героїв), до VENOM.cap; кожен діє VENOM.turns ходів ворога від накладення
//            і щоходу знімає VENOM.normal% макс. здоров'я (бос і чемпіон боса — VENOM.boss%; звичайний чемпіон — як звичайний).
//            Поки діють усі VENOM.cap стаків, новий не вішається; щойно один спаде — можна знову. Не зважає на захист.
//            «Чаша Сігюн» (venomPct) посилює стаки, накладені її власником (рішення користувача 2026-12-09)
//   venomPct: [%, +за рівень] (passive) — отрути героя (venom, «Тінь», «Отруйний клинок») сильніші на %;
//   healCut: pct — отруєний ним ворог лікується (хілер, навички боса, відновлення) на pct% слабше
//   weaken: [%, +за рівень] (passive) — поки ворог отруєний героєм, його шкода й захист менші на %
//   onKill: { attackPct: [%, +за рівень], turns } (passive) — коли герой сам добиває ворога: атака +% на turns раундів
//   steal: [%, +за рівень] (passive) — після перемоги з кожного переможеного ворога шанс % на ще трохи золота або ще один трофей
//            (character.js → sleightLoot; у групі — найкращий шанс серед живих)
//
// ДИСТАНЦІЯ В БОЮ (battle.js): відстань до ворога 1 (0–1), 2 (1–2), 3 (2–3).
//   Ближній бій (меч, кинджал, сокира, посох без магії, кулаки) — дістає на 1.
//   Магія з посохом — на 2. Лук — на 3. Не дістав — герой підходить на 1 ближче.
//
// Підключається ПІСЛЯ data/items.js і ДО character.js / battle.js.
// ============================================================

(function (RPG) {
  const WEAPON_TYPES = {
    sword:  { name: "Меч",     mastery: "Володіння мечем" },
    dagger: { name: "Кинджал", mastery: "Володіння кинджалом" },
    axe:    { name: "Сокира",  mastery: "Володіння сокирою" },
    bow:    { name: "Лук",     mastery: "Володіння луком" },
    staff:  { name: "Посох",   mastery: "Володіння посохом" }
  };

  const MASTERY_MAX = 20;        // межа Селянина і рівень, на який задано MASTERY_BONUS
  const MASTERY_PRO_MAX = 50;    // межа з професією (ранг 2+)
  // Скільки володіння треба для виду зброї: 1 — дерев'яна, 2 — кам'яна, 3 — залізна
  const TIER_MASTERY = { 1: 0, 2: 10, 3: 20, 4: 20, 5: 20, 6: 20, 7: 20 };   // 4–7 вид — теж 20 (максимум володіння)

  // Бонус на 20 рівні володіння; на нижчих — пропорційно менше, на вищих (21–50, з професією) — пропорційно більше:
  // бонус = значення × рівень / 20 (меч на 50: Атака +35, крит +12,5).
  // attackSpeedPct — % до швидкості атаки ПОНАД звичайний ліміт
  // (але не більше 200% ліміту — другий, крайній ліміт).
  const MASTERY_BONUS = {
    sword:  { attack: 14, crit: 5 },
    dagger: { attack: 10, crit: 6, dodge: 4 },
    axe:    { attack: 20, crit: 3 },
    bow:    { attack: 18, attackSpeedPct: 25 },
    staff:  { magic: 18, mp: 40 }
  };
  const DECIMAL = ["crit", "dodge", "attackSpeedPct"];

  // Найвищий рівень, якого герой досягав (поточна професія або попередні — character.classHistory).
  // Після нової професії рівень класу починається з 1, але досягнуте раніше не губиться.
  function peakLevel(save) {
    const ch = save.character;
    return Math.max(ch.level || 1, ...(ch.classHistory || []).map(h => h.level || 0));
  }
  // Максимальний рівень володіння: до 10 рівня персонажа — 10, далі — 20, з професією (ранг 2+) — 50.
  // arg — рівень персонажа або сам герой (тоді береться peakLevel: професія межу не знижує)
  function masteryCap(arg) {
    const hero = typeof arg === "object" && arg ? arg : null;
    const lvl = hero ? peakLevel(hero) : arg;
    if (lvl < 10) return 10;
    return hero && RPG.getClass && RPG.getClass(hero.character.classId).tier > 1 ? MASTERY_PRO_MAX : MASTERY_MAX;
  }

  // Стара ціна тренування за золото (більше не використовується — тепер володіння росте в боях)
  function masteryCost(next) {
    return 2 * next * next + 3 * next;
  }

  // ---------- Досвід володіння (росте за виграні бої) ----------
  // Крива B: щоб піднятися з рівня n−1 до n, потрібно 5·n² досвіду володіння
  //   (1 → 5, 5 → 125, 10 → 500, 20 → 2000; разом до 10 — 1 925, до 20 — 14 350).
  // Стан: character.mastery[type] — рівень, character.masteryExp[type] — досвід усередині рівня (дробовий).
  // За кожен ВИГРАНИЙ бій кожен живий герой отримує досвід за зброю у своїй правій руці
  // (Берсерк із двома сокирами — один раз):
  //   досвід = (1 + додаткові очки) × (1 + сума % / 100)
  //   додаткові очки: +0,5 за кожного ворога понад першого; +2 за чемпіона; +5 за боса;
  //                   +1 — тренування в Брута (тимчасово, уся група, TRAINER_BOOST);
  //   відсотки: +50% — серед ворогів є сильніший (рівень ≥ героя + 2); +100% — Джерело Велеса;
  //             стат masteryPct речей і рун героя (поки таких немає — місце під майбутні руни);
  //   0 — якщо всі вороги слабші за героя на 10+ рівнів (MASTERY_WEAK_GAP, щоб не фармили щурів).
  // На межі (masteryCap) досвід накопичується лише до повного рівня, далі не росте.
  const masteryExpNeed = n => 5 * n * n;
  const TRAINER_BOOST = { cost: 10000, flat: 1, durationMs: 30 * 60 * 1000 };
  const MASTERY_WEAK_GAP = 10;   // усі вороги слабші на стільки рівнів і більше — досвіду володіння немає

  function masteryProgress(save, type) {
    const ch = save.character;
    const level = (ch.mastery || {})[type] || 0;
    const exp = (ch.masteryExp || {})[type] || 0;
    return { level, exp, need: level >= MASTERY_PRO_MAX ? 0 : masteryExpNeed(level + 1), cap: masteryCap(save) };
  }

  // Тренування в Брута: save.trainerBoost = { until } — діє на всю групу, лише одне активне
  function trainerBoostLeft(save, now = Date.now()) {
    return Math.max(0, (save.trainerBoost?.until || 0) - now);
  }
  // Ціна тренування: 0, якщо є безплатне (яблука Ідунн, commissions.js)
  const trainerBoostCost = save => (RPG.commFreeLeft?.(save, "train") > 0 ? 0 : TRAINER_BOOST.cost);
  function buyTrainerBoost(save, now = Date.now()) {
    if (trainerBoostLeft(save, now)) return { ok: false, reason: `Тренування вже триває — ще ${Math.ceil(trainerBoostLeft(save, now) / 60000)} хв.` };
    const cost = trainerBoostCost(save);
    if ((save.character.gold || 0) < cost) return { ok: false, reason: `Не вистачає золота (потрібно ${cost}).` };
    save.character.gold -= cost;
    if (!cost) RPG.commUseFree?.(save, "train");
    save.trainerBoost = { until: now + TRAINER_BOOST.durationMs };
    return { ok: true, minutes: TRAINER_BOOST.durationMs / 60000, cost };
  }

  function runeMasteryPct(runeId) {
    const it = RPG.ITEMS[runeId];
    const R = it?.type === "rune" && RPG.RUNES?.[it.rune];
    if (!R || R.stat !== "masteryPct") return 0;
    const gi = RPG.RUNE_GRADES?.[it.grade]?.val ?? -1;
    return gi >= 0 ? parseFloat(String(R.vals[gi]).replace(/[^\d.,-]/g, "").replace(",", ".")) || 0 : 0;
  }
  // Скільки досвіду володіння отримує герой ms (вигляд героя) за виграний бій.
  // foes — [{ id, champion }] вороги бою; save — спільний сейв (тренер, Джерело Велеса).
  // Повертає { type, gain, parts: [підписи бонусів], none: причина, якщо 0 }
  function masteryGainFor(save, ms, foes) {
    const type = weaponTypeOf(ms);
    if (!type) return { type: null, gain: 0, parts: [], none: "без зброї" };
    const lvl = ms.character.level;
    const levels = foes.map(f => RPG.ENEMIES[f.id]?.level || 1);
    if (levels.length && Math.max(...levels) <= lvl - MASTERY_WEAK_GAP) return { type, gain: 0, parts: [], none: "вороги значно слабші" };
    let flat = 0, pct = 0;
    const parts = [];
    if (foes.length > 1) { flat += 0.5 * (foes.length - 1); parts.push(`ворогів ${foes.length}`); }
    const champs = foes.filter(f => f.champion).length;
    if (champs) { flat += 2 * champs; parts.push("чемпіон"); }
    const bosses = foes.filter(f => RPG.ENEMIES[f.id]?.boss).length;
    if (bosses) { flat += 5 * bosses; parts.push("бос"); }
    if (trainerBoostLeft(save)) { flat += TRAINER_BOOST.flat; parts.push("тренування"); }
    if (levels.some(l => l >= lvl + 2)) { pct += 50; parts.push("сильніший ворог"); }
    if (RPG.springLeft && RPG.springLeft(save)) { pct += 100; parts.push("Джерело Велеса"); }
    const orb = RPG.godsOrb ? RPG.godsOrb(save) : null;   // Сфера Богів в інвентарі групи: +600%
    if (orb) { pct += orb.masteryPct; parts.push("Сфера Богів"); }
    let gear = 0;
    for (const slot in ms.equipment || {}) {
      const ref = ms.equipment[slot];
      if (!ref) continue;
      gear += (RPG.itemStats ? RPG.itemStats(ref).masteryPct : 0) || 0;
      for (const rid of (typeof ref === "object" && ref.runes) || []) gear += runeMasteryPct(rid);
    }
    if (gear) { pct += gear; parts.push("руни й речі"); }
    return { type, gain: Math.round((1 + flat) * (1 + pct / 100) * 100) / 100, parts };
  }

  // Додати досвід володіння зброєю type герою ms. Повертає { type, gained, levelUps: [нові рівні], level, exp, need, capped }
  function addMasteryExp(ms, type, amount) {
    const ch = ms.character;
    ch.mastery ??= {};
    ch.masteryExp ??= {};
    const cap = masteryCap(ms);
    let level = ch.mastery[type] || 0;
    let exp = (ch.masteryExp[type] || 0) + Math.max(0, amount);
    const levelUps = [];
    while (level < cap && level < MASTERY_PRO_MAX && exp >= masteryExpNeed(level + 1)) {
      exp -= masteryExpNeed(level + 1);
      level++;
      levelUps.push(level);
    }
    const capped = level >= cap;
    if (level >= MASTERY_PRO_MAX) exp = 0;
    else if (capped) exp = Math.min(exp, masteryExpNeed(level + 1));   // на межі — лише до повного рівня
    ch.mastery[type] = level;
    ch.masteryExp[type] = Math.round(exp * 100) / 100;
    return { type, gained: amount, levelUps, level, exp: ch.masteryExp[type], need: level >= MASTERY_PRO_MAX ? 0 : masteryExpNeed(level + 1), capped };
  }

  function getMastery(save, type) {
    return (save.character.mastery || {})[type] || 0;
  }

  // Види зброї, якими володіє професія героя (Селянин — усі); інші ховаються, але їхні рівні видно через «i»
  function masteryTypes(save) {
    const cls = save.character?.classId;
    return Object.keys(WEAPON_TYPES).filter(t => !RPG.classAllowsWeapon || RPG.classAllowsWeapon(cls, t));
  }

  function weaponTypeOf(save) {
    const ref = save.equipment?.mainHand;
    return RPG.ITEMS[RPG.refId(ref)]?.weaponType || null;
  }

  // Бонуси від володіння вдягненою зброєю
  function masteryBonus(save) {
    const type = weaponTypeOf(save);
    if (!type) return {};
    const lvl = getMastery(save, type);
    const out = {};
    for (const [k, max] of Object.entries(MASTERY_BONUS[type] || {})) {
      const v = max * lvl / MASTERY_MAX;
      out[k] = DECIMAL.includes(k) ? Math.round(v * 10) / 10 : Math.round(v);
    }
    return out;
  }

  function trainMastery(save, type) {
    if (!WEAPON_TYPES[type]) return { ok: false, reason: "Невідома зброя." };
    const ch = save.character;
    ch.mastery ??= {};
    const cur = ch.mastery[type] || 0;
    const cap = masteryCap(save);
    if (cur >= cap) {
      return { ok: false, reason: cap < MASTERY_PRO_MAX
        ? `Максимум ${cap}. Далі — ${cap < MASTERY_MAX ? "з 10 рівня персонажа" : "з професією"}.`
        : "Досягнуто найвищого рівня володіння." };
    }
    const cost = masteryCost(cur + 1);
    if (ch.gold < cost) return { ok: false, reason: `Не вистачає золота (потрібно ${cost}).` };
    ch.gold -= cost;
    ch.mastery[type] = cur + 1;
    return { ok: true, level: cur + 1, cost };
  }

  // ---------- Активні навички та бафи ----------
  // kind: "attack" — удар (mult: [база, +за рівень], hits — скільки ударів,
  //                  magic — від сили магії, critBonus — додатковий шанс криту, %,
  //                  critDmgBonus — додаткова сила криту, % (11.12.2026: навички Розбійника, Мисливця й Убивці, 5% → 10% на 10 рівні —
  //                  компенсація стійкості до криту босів і танків, план бойових механік, пункт 7; рішення користувача))
  //       "buff"   — посилення героя на кілька ходів (effects: { ключ: [база, +за рівень] })
  // dot  — отрута: шкода щоходу протягом 3 ходів ворога
  // debuff — послаблення ворога: defensePct (до кінця бою) або attackPct (на кілька ходів)
  // req  — потрібний рівень володіння зброєю, щоб вивчити
  const SKILLS = {
    // Меч
    sword_power:  { weapon: "sword", kind: "attack", name: "Потужний удар", mp: 3, req: 1,
                    mult: [1.4, 0.06], desc: "Один сильний удар мечем." },
    sword_double: { weapon: "sword", kind: "attack", name: "Подвійний удар", mp: 5, req: 5,
                    hits: 2, mult: [0.7, 0.03], desc: "Два швидкі удари поспіль." },
    sword_rally:  { weapon: "sword", kind: "buff", name: "Бойовий запал", mp: 6, req: 3,
                    effects: { attackPct: [10, 2] }, desc: "Атака зростає на кілька ходів." },
    // Кинджал
    dagger_backstab: { weapon: "dagger", kind: "attack", name: "Удар у спину", mp: 3, req: 1,
                       mult: [1.2, 0.05], critBonus: [20, 3], desc: "Підступний удар з високим шансом криту." },
    dagger_poison:   { weapon: "dagger", kind: "attack", name: "Отруйний клинок", mp: 5, req: 5,
                       mult: [1.0, 0], dot: [3, 2], desc: "Удар + отрута на 3 ходи ворога." },
    dagger_flurry:   { weapon: "dagger", kind: "attack", name: "Шквал ударів", mp: 7, req: 10,
                       hits: 3, mult: [0.45, 0.02], desc: "Три швидкі удари." },
    dagger_evasion:  { weapon: "dagger", kind: "buff", name: "Ухильність", mp: 5, req: 3,
                       effects: { dodge: [5, 1] }, desc: "Шанс ухилитися зростає." },
    // Сокира
    axe_chop:  { weapon: "axe", kind: "attack", name: "Рубаний удар", mp: 4, req: 1,
                 mult: [1.6, 0.07], desc: "Важкий удар сокирою." },
    axe_break: { weapon: "axe", kind: "attack", name: "Розколоти броню", mp: 5, req: 5,
                 mult: [1.0, 0], debuff: { defensePct: [10, 3] }, desc: "Удар, що знижує захист ворога до кінця бою." },
    axe_rage:  { weapon: "axe", kind: "buff", name: "Лють", mp: 6, req: 3,
                 effects: { attackPct: [12, 3], defensePct: [-10, 0] }, desc: "Більше атаки, але менше захисту." },
    // Лук
    bow_aimed:  { weapon: "bow", kind: "attack", name: "Прицільний постріл", mp: 4, req: 1,
                  mult: [1.5, 0.06], critBonus: [25, 2], desc: "Точний постріл з високим шансом криту." },
    bow_double: { weapon: "bow", kind: "attack", name: "Подвійний постріл", mp: 5, req: 5,
                  hits: 2, mult: [0.75, 0.03], desc: "Дві стріли одна за одною." },
    bow_eagle:  { weapon: "bow", kind: "buff", name: "Орлине око", mp: 4, req: 3,
                  effects: { crit: [5, 1] }, desc: "Шанс криту зростає." },
    bow_quick:  { weapon: "bow", kind: "buff", name: "Швидкі руки", mp: 5, req: 8,
                  effects: { speedPct: [10, 2] }, desc: "Швидкість атаки зростає." },
    // Посох
    staff_fireball: { weapon: "staff", kind: "attack", name: "Вогняна куля", mp: 8, req: 1,
                      magic: true, mult: [1.9, 0.08], desc: "Потужне заклинання вогню." },
    staff_frost:    { weapon: "staff", kind: "attack", name: "Крижана стріла", mp: 6, req: 5,
                      magic: true, mult: [1.4, 0.05], debuff: { attackPct: [10, 2] }, desc: "Холод послаблює атаку ворога на 3 ходи." },
    staff_shield:   { weapon: "staff", kind: "buff", name: "Магічний щит", mp: 6, req: 3,
                      effects: { defensePct: [15, 3], magicDefensePct: [15, 3] }, desc: "Захист зростає на кілька ходів." },

    // ===================== НАВИЧКИ ПРОФЕСІЙ (з 15 рівня, після квесту) =====================
    // Воїн
    warrior_crush: { cls: "warrior", weapon: ["sword", "axe"], kind: "attack", name: "Нищівний удар", mp: 6, req: 1,
                     mult: [1.8, 0.07], desc: "Важкий удар, що трощить усе на шляху." },
    warrior_cry:   { cls: "warrior", weapon: ["sword", "axe"], kind: "buff", name: "Бойовий клич", mp: 6, req: 3,
                     area: "near", turns: [4, 5],
                     effects: { attackPct: [15, 2], defensePct: [5, 1] }, desc: "Клич додає сили й стійкості воїну та союзникам поруч (до 1 клітини)." },
    warrior_tough: { cls: "warrior", weapon: null, kind: "passive", name: "Загартування", req: 0,
                     effects: { hpPct: [4, 1.2] }, desc: "Більше здоров'я назавжди." },
    // Лицар
    knight_bash:   { cls: "knight", weapon: "sword", kind: "attack", name: "Удар щитом", mp: 5, req: 1,
                     mult: [1.2, 0.05], debuff: { attackPct: [15, 2] }, desc: "Оглушливий удар — атака ворога слабшає." },
    knight_stand:  { cls: "knight", weapon: "sword", kind: "buff", name: "Непохитність", mp: 6, req: 3,
                     area: "near", turns: [4, 5],
                     effects: { defensePct: [25, 3], magicDefensePct: [10, 2] }, desc: "Лицар стає стіною — для себе й союзників поруч (до 1 клітини)." },
    knight_taunt:  { cls: "knight", weapon: "sword", kind: "buff", name: "Провокація", mp: 5, req: 5, taunt: true, effects: {},
                     turns: [2, 2], cdRounds: [4, 0], icon: "knight_stand",
                     desc: "Лицар викликає ворогів на себе: 2 ходи вороги ближнього бою й танки, що дістають до нього, б'ють лише його. Перезарядка 4 ходи." },
    knight_armor:  { cls: "knight", weapon: null, kind: "passive", name: "Важка броня", req: 0,
                     effects: { defensePct: [5, 1.5] }, desc: "Більше захисту назавжди." },
    // Берсерк
    berserker_whirl: { cls: "berserker", weapon: "axe", kind: "attack", name: "Вихор сокир", mp: 8, req: 1,
                       hits: 5, mult: [0.6, 0.03], spread: "adjacent",
                       desc: "П'ять ударів по колу: по одному кожному ворогу в сусідніх клітинах, далі знову. Якщо ворог один — усі п'ять у нього." },
    berserker_blood: { cls: "berserker", weapon: "axe", kind: "buff", name: "Кривава лють", mp: 6, req: 3,
                       effects: { attackPct: [25, 3], defensePct: [-15, 0] }, desc: "Атака різко зростає, захист падає." },
    berserker_thirst:{ cls: "berserker", weapon: null, kind: "passive", name: "Жага бою", req: 0,
                       effects: { crit: [2, 0.5], attackPct: [3, 1] }, desc: "Крит і атака назавжди." },
    // Розбійник
    rogue_deadly:  { cls: "rogue", weapon: "dagger", kind: "attack", name: "Смертельний удар", mp: 6, req: 1,
                     mult: [1.5, 0.06], critBonus: [35, 3], critDmgBonus: [5, 5 / 9], desc: "Удар у вразливе місце з величезним шансом криту." },
    rogue_shadow:  { cls: "rogue", weapon: "dagger", kind: "buff", name: "Тінь", mp: 5, req: 3,
                     effects: { dodge: [10, 1.5] }, shadow: { pct: 3, turns: 6 },
                     desc: "Розбійник зливається з тінню, з'являється за спиною найслабшого ворога (до 3 клітин) і б'є отруйним клинком." },
    rogue_fingers: { cls: "rogue", weapon: null, kind: "passive", name: "Спритні пальці", req: 0,
                     effects: { crit: [3, 0.6] }, desc: "Шанс криту назавжди." },
    // Мисливець
    hunter_volley: { cls: "hunter", weapon: "bow", kind: "attack", name: "Залп", mp: 8, req: 1,
                     hits: 3, mult: [0.6, 0.03], vsDefDown: 2, critDmgBonus: [5, 5 / 9],
                     desc: "Три стріли майже одночасно. По ворогу зі зниженим захистом — удвічі сильніше." },
    hunter_pierce: { cls: "hunter", weapon: "bow", kind: "attack", name: "Пробивна стріла", mp: 6, req: 3,
                     mult: [1.2, 0.05], debuff: { defensePct: [12, 3] }, critDmgBonus: [5, 5 / 9], desc: "Стріла пробиває броню — захист ворога падає до кінця бою." },
    hunter_eye:    { cls: "hunter", weapon: null, kind: "passive", name: "Зіркість мисливця", req: 0,
                     effects: { attackPct: [4, 1.2] }, desc: "Атака назавжди." },
    // Маг вогню
    fire_arrow:    { cls: "mage_fire", school: "fire", weapon: "staff", kind: "attack", magic: true, name: "Вогняна стріла", mp: 7, req: 1,
                     mult: [1.7, 0.07], dot: [6, 2], desc: "Швидке вогняне заклинання, що підпалює ворога на 3 ходи." },
    fire_blast:    { cls: "mage_fire", school: "fire", weapon: "staff", kind: "attack", magic: true, name: "Полум'яний вибух", mp: 14, req: 5,
                     mult: [2.4, 0.09], splash: 1, desc: "Вибух б'є ціль і всіх ворогів у радіусі 1 клітини від неї." },
    fire_aura:     { cls: "mage_fire", school: "fire", weapon: "staff", kind: "buff", name: "Вогняна аура", mp: 8, req: 3,
                     effects: { magicPct: [15, 2] }, desc: "Сила магії зростає." },
    fire_heat:     { cls: "mage_fire", school: "fire", weapon: null, kind: "passive", name: "Внутрішній жар", req: 0,
                     effects: { magicPct: [4, 1.2] }, desc: "Сила магії назавжди." },
    // Маг води
    water_spear:   { cls: "mage_water", school: "water", weapon: "staff", kind: "attack", magic: true, name: "Крижаний спис", mp: 7, req: 1,
                     mult: [1.5, 0.06], debuff: { attackPct: [15, 2] }, freeze: [1, 0.75],
                     desc: "Холод сковує — атака ворога слабшає. Є шанс заморозити ворога на 2 ходи: він не ходить, але й удари його не беруть." },
    water_heal:    { cls: "mage_water", school: "water", weapon: "staff", kind: "heal", name: "Цілюща хвиля", mp: 10, req: 3,
                     healPct: [18, 2], extra: [15, 12, 9], desc: "Вода загоює рани мага і ще трьох союзників — спершу поранених (слабше)." },
    water_shield:  { cls: "mage_water", school: "water", weapon: "staff", kind: "buff", name: "Водяний щит", mp: 8, req: 5,
                     effects: { defensePct: [15, 2], magicDefensePct: [25, 3] }, desc: "Водяна завіса гасить удари й чари." },
    water_flow:    { cls: "mage_water", school: "water", weapon: null, kind: "passive", name: "Плинність", req: 0,
                     effects: { mpPct: [6, 1.5] }, desc: "Більше мани назавжди." },
    // Маг вітру
    wind_blade:    { cls: "mage_wind", school: "wind", weapon: "staff", kind: "attack", magic: true, name: "Повітряне лезо", mp: 7, req: 1,
                     hits: 2, mult: [0.85, 0.04], desc: "Два леза стисненого повітря." },
    wind_storm:    { cls: "mage_wind", school: "wind", weapon: "staff", kind: "attack", magic: true, name: "Буревій", mp: 14, req: 5,
                     hits: 5, mult: [0.7, 0.03], spread: "target",
                     desc: "П'ять ударів вітру по черзі між ціллю та ворогами в радіусі 1 клітини від неї." },
    wind_tail:     { cls: "mage_wind", school: "wind", weapon: "staff", kind: "buff", name: "Попутний вітер", mp: 7, req: 3,
                     effects: { speedPct: [15, 2], dodge: [5, 1] }, desc: "Швидкість і ухилення зростають." },
    wind_light:    { cls: "mage_wind", school: "wind", weapon: null, kind: "passive", name: "Легкість", req: 0,
                     effects: { dodge: [2, 0.5], speedPct: [3, 0.8] }, desc: "Ухилення й швидкість назавжди." },
    // Маг землі
    earth_fist:    { cls: "mage_earth", school: "earth", weapon: "staff", kind: "attack", magic: true, name: "Кам'яний кулак", mp: 7, req: 1,
                     mult: [1.8, 0.07], desc: "Брила каменю б'є ворога." },
    earth_quake:   { cls: "mage_earth", school: "earth", weapon: "staff", kind: "attack", magic: true, name: "Землетрус", mp: 12, req: 5,
                     mult: [1.3, 0.05], debuff: { defensePct: [15, 3] }, desc: "Земля тріскається — захист ворога падає до кінця бою." },
    earth_skin:    { cls: "mage_earth", school: "earth", weapon: "staff", kind: "buff", name: "Кам'яна шкіра", mp: 8, req: 3,
                     area: "guard", effects: { defensePct: [30, 3] },
                     desc: "Шкіра твердне, мов камінь. Накладається на союзника, якого б'ють 2 чи більше ворогів, інакше — на себе." },
    earth_firm:    { cls: "mage_earth", school: "earth", weapon: null, kind: "passive", name: "Твердість землі", req: 0,
                     effects: { hpPct: [5, 1.2], defensePct: [2, 0.6] }, desc: "Здоров'я й захист назавжди." },
    // Паладин
    paladin_smite: { cls: "paladin", weapon: "sword", kind: "attack", magic: true, name: "Святий удар", mp: 7, req: 1,
                     mult: [1.5, 0.06], desc: "Меч, сповнений світла (сила магії, ближній бій)." },
    paladin_bless: { cls: "paladin", weapon: "sword", kind: "heal", name: "Благословення", mp: 9, req: 3,
                     healPct: [15, 2], area: "near", desc: "Світло лікує паладина й союзників поруч (до 1 клітини)." },
    paladin_taunt: { cls: "paladin", weapon: "sword", kind: "buff", name: "Провокація", mp: 5, req: 5, taunt: true, effects: {},
                     turns: [2, 2], cdRounds: [4, 0], icon: "knight_stand",
                     desc: "Паладин викликає ворогів на себе: 2 ходи вороги ближнього бою й танки, що дістають до нього, б'ють лише його. Перезарядка 4 ходи." },
    paladin_faith: { cls: "paladin", weapon: null, kind: "passive", name: "Віра", req: 0,
                     group: true, effects: { magicDefensePct: [6, 1.5] }, desc: "Магічний захист назавжди — для всієї групи в бою." },
    // Жрець
    // Шаман потойбіччя (секретна професія, меч + сфера / малий кинджал)
    shaman_blood_chain: { cls: "shaman", weapon: "sword", kind: "curse", magic: true, name: "Зв'язані кров'ю", mp: 12, req: 1,
                     range: 2, area: 2, root: 1, bleed: { pct: 5, turns: 3 }, cooldown: 3,
                     effects: {}, desc: "Кривавий ланцюг на кожного ворога в радіусі 2 клітинок від цілі: 1 хід не можуть рухатися " +
                     "і 3 ходи втрачають 5% максимуму здоров'я. Перезарядка 3 ходи." },
    shaman_green_flame: { cls: "shaman", weapon: "sword", kind: "curse", magic: true, name: "Зелене полум'я", mp: 10, req: 3,
                     range: 2, magDown: { pct: 50, turns: 3, count: 3 }, cooldown: 3,
                     effects: {}, desc: "Мертвий вогонь роз'їдає захист: −50% магічного захисту цілі й ще 2 випадковим ворогам " +
                     "на 3 ходи. Перезарядка 3 ходи." },
    shaman_forgiven: { cls: "shaman", weapon: null, kind: "passive", name: "Сила прощених", req: 0,
                     magicResist: [4, 21 / 9], effects: {}, desc: "Прощені предки відводять чужі закляття: менше магічної шкоди (від 4% до 25% на 10 рівні)." },
    shaman_blood_power: { cls: "shaman", weapon: null, kind: "passive", name: "Сила крові", req: 0,
                     bloodPower: 70, effects: {}, desc: "Чим більше крові втрачено, тим міцніший шаман: менше будь-якої шкоди — " +
                     "стільки відсотків, скільки втрачено здоров'я, але не більше 70%." },
    priest_light:  { cls: "priest", weapon: "staff", kind: "attack", magic: true, name: "Промінь світла", mp: 7, req: 1,
                     mult: [1.5, 0.06], vsUndead: 50, desc: "Сліпучий промінь. Нежить отримує на 50% більше шкоди." },
    priest_prayer: { cls: "priest", weapon: "staff", kind: "heal", name: "Молитва зцілення", mp: 12, req: 3,
                     healPct: [25, 3], area: "wounded", desc: "Сильне лікування найпораненішого героя групи. Якщо всі здорові — жрець чекає, поки походять союзники, і лікує першого пораненого." },
    priest_grace:  { cls: "priest", weapon: null, kind: "passive", name: "Благодать", req: 0,
                     effects: { mpPct: [5, 1.2], magicPct: [2, 0.6] }, desc: "Мана й сила магії назавжди." },
    // ---------- Друга професія Жреця (data/classes.js → patriarch, bishop) ----------
    // Навички Жреця гілкам лишаються, але після переходу їх треба вчити заново (character.js → promoteClass).
    // Патріарх — хіл і атака
    patriarch_revive: { cls: "patriarch", weapon: "staff", kind: "buff", area: "revive", name: "Відродження", mp: 30, req: 20,
                     turns: [4, 4], revive: [45, 25 / 9], cdRounds: [10, -5 / 9], effects: {},
                     desc: "Оберіг на 4 раунди на іншого героя групи (не на себе), якого б'є найбільше ворогів (порівну або нікого — на ведучого групи, далі — на найслабшого). " +
                     "Якщо він загине, поки оберіг висить, — одразу встане з 45% → 70% здоров'я й мани, і загибеллю це не вважається." },
    patriarch_word: { cls: "patriarch", weapon: "staff", kind: "attack", magic: true, name: "Слово віри", mp: 20, req: 20,
                     mult: [1, 0.4 / 9], splash: 2, vsUndead: 50, cooldown: 2,
                     desc: "Свята хвиля від цілі накриває поле 5 × 5: однакова шкода кожному ворогові до 2 клітинок від цілі. Нежить отримує на 50% більше." },
    patriarch_judgment: { cls: "patriarch", weapon: "staff", kind: "attack", magic: true, name: "Кара й милість", mp: 15, req: 20,
                     mult: [1.8, 0.6 / 9], healShare: 50, cooldown: 2,
                     desc: "Святий удар по одному ворогу. Половина завданої шкоди лікує найпораненішого союзника." },
    patriarch_martyr: { cls: "patriarch", weapon: null, kind: "passive", name: "Мученицький вінець", req: 0,
                     martyr: [40, 30 / 9], effects: {},
                     desc: "Раз за прохід локації чи данжу (хоч скільки там боїв), коли патріарх мав би загинути, він сам встає з 40% → 70% здоров'я. Діє окремо від «Відродження» і загибеллю не вважається." },
    // Єпископ — хіл і бафер
    bishop_exalt:  { cls: "bishop", weapon: "staff", kind: "buff", area: "group", name: "Піднесення", mp: 25, req: 20,
                     turns: [3, 3], power: [10, 15 / 9], regen: [3, 4 / 9], cdRounds: [4, 0], effects: {},
                     desc: "Уся група на 3 раунди: атака або сила магії +10% → 25% (за професією, паладину й шаману — обидві) " +
                     "і лікування 3% → 7% здоров'я в кінці кожного раунду. Два Піднесення не додаються — діє сильніше." },
    bishop_veil:   { cls: "bishop", weapon: null, kind: "passive", name: "Покров", req: 0, group: true,
                     dmgCut: [4, 6 / 9], effects: {},
                     desc: "Уся шкода по групі — і фізична, і магічна — менша на 4% → 10%. Рахується після захисту, тож діє й на межі захисту." },
    bishop_blessing: { cls: "bishop", weapon: "staff", kind: "buff", area: "group", name: "Благословення влучності", mp: 20, req: 20,
                     turns: [3, 3], cdRounds: [5, 0], effects: { crit: [5, 7 / 9], critDmg: [5, 7 / 9] },
                     desc: "Уся група на 3 раунди: шанс криту +5 → 12 пунктів і сила криту +5% → 12%." },
    bishop_angel:  { cls: "bishop", weapon: null, kind: "passive", name: "Ангел-хранитель", req: 0, group: true,
                     angel: [25, 20 / 9], effects: {},
                     desc: "Раз за бій кожен союзник, у якого після удару лишилось менше 25% здоров'я, одразу лікується на 25% → 45%. Поки єпископ живий." },
    // ---------- Друга професія Розбійника (data/classes.js → assassin, poisoner) ----------
    // Навички Розбійника гілкам лишаються, але після переходу їх треба вчити заново (character.js → promoteClass).
    // «Спритні руки» — у кожній гілці своя (однакова) навичка: поле cls — одна професія.
    // Убивця — шкода по одній цілі
    assassin_heart: { cls: "assassin", weapon: "dagger", kind: "attack", name: "Удар у серце", mp: 15, req: 20,
                     icon: "rogue_deadly", mult: [2.4, 0.8 / 9], execute: { below: 30, mult: 2 }, cooldown: 2, critDmgBonus: [5, 5 / 9],
                     desc: "Удар кинджалом просто в серце. Якщо в цілі лишилось менше 30% здоров'я — шкода подвійна." },
    assassin_step: { cls: "assassin", weapon: "dagger", kind: "buff", name: "Крок крізь тінь", mp: 12, req: 20,
                     icon: "rogue_shadow", blink: 4, cdRounds: [4, 0], effects: {},
                     desc: "Убивця зникає в тіні й з'являється за спиною найпораненішого ворога (до 4 клітинок). Наступний його удар — точно критичний." },
    assassin_cold: { cls: "assassin", weapon: null, kind: "passive", name: "Холодна кров", req: 0,
                     icon: "dagger_backstab", effects: { critDmg: [10, 15 / 9] }, desc: "Сила криту назавжди." },
    assassin_thirst: { cls: "assassin", weapon: null, kind: "passive", name: "Смак крові", req: 0,
                     icon: "berserker_thirst", onKill: { attackPct: [15, 15 / 9], turns: 2 }, effects: {},
                     desc: "Щойно Убивця сам добиває ворога, його атака зростає на 2 раунди." },
    assassin_hands: { cls: "assassin", weapon: null, kind: "passive", name: "Спритні руки", req: 0,
                     icon: "rogue_fingers", steal: [10, 10 / 9], effects: {},
                     desc: "Після перемоги з кожного переможеного ворога можна поцупити ще трохи золота або ще один трофей." },
    // Отруйник — отрути по кількох ворогах і послаблення
    poisoner_flask: { cls: "poisoner", weapon: "dagger", kind: "attack", name: "Отруйна фляга", mp: 18, req: 20,
                     icon: "dagger_poison", range: 2, mult: [0.6, 0.2 / 9], splash: 1, venom: true, cooldown: 3,
                     desc: "Фляга з отрутою розбивається об ціль: удар і стак отрути — їй і кожному ворогові поруч з нею." },
    poisoner_bite: { cls: "poisoner", weapon: "dagger", kind: "attack", name: "Зміїний укус", mp: 10, req: 20,
                     icon: "dagger_flurry", mult: [1.3, 0.3 / 9], venom: true,
                     desc: "Удар отруєним клинком: кожен укус вішає на ворога ще один стак отрути." },
    poisoner_chalice: { cls: "poisoner", weapon: null, kind: "passive", name: "Чаша Сігюн", req: 0,
                     icon: "rogue_shadow", venomPct: [20, 20 / 9], healCut: 50, effects: {},
                     desc: "Отрути Отруйника сильніші, а отруєний ним ворог лікується вдвічі слабше." },
    poisoner_decay: { cls: "poisoner", weapon: null, kind: "passive", name: "Розкладання", req: 0,
                     icon: "dagger_evasion", weaken: [5, 7 / 9], effects: {},
                     desc: "Поки ворог отруєний, він б'є слабше й має менший захист." },
    poisoner_hands: { cls: "poisoner", weapon: null, kind: "passive", name: "Спритні руки", req: 0,
                     icon: "rogue_fingers", steal: [10, 10 / 9], effects: {},
                     desc: "Після перемоги з кожного переможеного ворога можна поцупити ще трохи золота або ще один трофей." },
    // Монах
    monk_strikes:  { cls: "monk", weapon: "staff", kind: "attack", name: "Удари посохом", mp: 6, req: 1,
                     hits: 2, mult: [0.9, 0.04], desc: "Два стрімкі удари посохом (фізичні, ближній бій)." },
    monk_meditate: { cls: "monk", weapon: "staff", kind: "heal", name: "Медитація", mp: 8, req: 3,
                     healPct: [12, 2], area: "group", desc: "Спокій відновлює сили всієї групи, незалежно від відстані." },
    monk_inner:    { cls: "monk", weapon: null, kind: "passive", name: "Внутрішня сила", req: 0,
                     group: true, effects: { attackPct: [3, 1], dodge: [1.5, 0.4] }, desc: "Атака й ухилення назавжди — для всієї групи в бою." }
  };

  const SCHOOLS = {
    fire:  { name: "Вогонь" },
    water: { name: "Вода" },
    wind:  { name: "Вітер" },
    earth: { name: "Земля" }
  };

  // Чи підходить навичка до зброї type
  function skillWeaponOk(sk, type) {
    if (!sk.weapon) return true;
    return Array.isArray(sk.weapon) ? sk.weapon.includes(type) : sk.weapon === type;
  }

  // Дальність дії (1 — ближній бій, 2 — магія з посохом, 3 — лук)
  function actionRange(weaponType, magic) {
    if (weaponType === "bow") return 3;
    if (magic && weaponType === "staff") return 2;
    return 1;
  }
  const SKILL_MAX = 10;
  // Стихія навички (data/enemies.js → ELEMENTS, battle.js): школа магії — її стихія; магічні навички Жреця й Паладина (і їхніх
  // гілок) — світло, Шамана — темрява. Інші навички — без своєї стихії (у бою — стихія зброї, коли її зачарують у кузні)
  const CLASS_ELEMENT = { priest: "light", paladin: "light", shaman: "dark" };
  function skillElementOf(sk) {
    if (!sk) return null;
    if (sk.element) return sk.element;   // розвилка зі стихією (FORKS → element)
    if (sk.school) return sk.school;
    if (sk.magic && sk.cls) return CLASS_ELEMENT[RPG.classBase ? RPG.classBase(sk.cls) : sk.cls] || null;
    return null;
  }
  // Стаки отрути Отруйника (venom; battle.js): до cap на ворогові, кожен — turns ходів від накладення,
  // щоходу normal% макс. здоров'я звичайного ворога (і чемпіона), boss% — боса (і чемпіона боса). Рішення користувача 2026-12-09
  const VENOM = { cap: 5, turns: 4, normal: 3, boss: 1 };

  // Значення ефекту на рівні s
  function skillValue(pair, s) {
    if (!pair) return 0;
    return Math.round((pair[0] + pair[1] * (s - 1)) * 100) / 100;
  }
  // Скільки ходів діє баф/послаблення
  function skillTurns(s, sk) {
    const add = sk?.turnsAdd || 0;   // розвилка «+N ходів» (FORKS → turnsAdd)
    if (sk?.turns) return (s >= SKILL_MAX ? sk.turns[1] : sk.turns[0]) + add;
    return 3 + Math.floor(s / 4) + add;
  }

  // Перезарядка в раундах бою (cdRounds) на рівні s; 0 — немає
  const skillCdRounds = (sk, s) => (sk?.cdRounds ? Math.max(1, Math.round(skillValue(sk.cdRounds, s))) : 0);
  // «1 раунд», «3 раунди», «5 раундів»
  const roundsText = n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "раунд" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "раунди" : "раундів"}`;
  // Значок навички: свій файл або тимчасовий чужий (icon)
  const skillIconUrl = id => RPG.asset(`assets/images/skills/${SKILLS[id]?.icon || id}.webp`);

  // Ціна рівня навички в Брута: (10 + 6·n²) × 30 (пункт 16 — рівень ще й потребує досвіду, skillExpNeed)
  function skillCost(next) { return (10 + 6 * next * next) * SKILL_EXP.priceMul; }

  // ---------- Ціна навички в мані (огляд мани, рішення користувача 2026-12-13) ----------
  // Доти ціна була сталою (3–30 MP) при запасі 400–7000 MP, і мана не обмежувала бій (0 зривів на ~390 тис. спроб).
  // Тепер ціна = sk.mp × запас професії на рівні героя × costK / 100 (не менше 1): sk.mp — вага навички,
  // запас професії — без речей і вільних очок: база MP + ріст MP × (рівень − 1) + атрибути від рівнів (stats.js → ATTR_EFFECTS.mp:
  // 6 за Інтелект, 2 за Дух). Інтелект і Дух від рівнів: Селянин — стартові + levelAttrs × (рівень − 1); професія — те, що переходить
  // від Селянина (до carryLevel, 15 рівнів), + levelAttrs професії × (рівень − 1). Друга професія має числа батьківської (data/classes.js).
  // Платять усі навички й «Іскра». battleRegen — частка звичайного відновлення мани в бою (battle.js); поза боєм — як було.
  // Замір (balance.js --maze, 2026-12-13): зривів через брак мани 1,2% (маги 1,3–2,4%), цілі балансу — у межах похибки.
  const MANA = { costK: 0.5, battleRegen: 0.25 };
  function classMpPool(classId, level) {
    const cls = RPG.getClass ? RPG.getClass(classId) : RPG.CLASSES[classId];
    const base = RPG.CLASSES[RPG.DEFAULT_CLASS || "peasant"];
    if (!cls?.baseStats) return 0;
    const lv = Math.max(0, (level || 1) - 1);
    const per = RPG.ATTR_EFFECTS?.mp?.per || { int: 6, spi: 2 };
    let pool = cls.baseStats.mp + (cls.growth?.mp || 0) * lv;
    for (const [a, k] of Object.entries(per)) {
      let pts = (base?.baseAttrs?.[a] || 0) + (cls.levelAttrs?.[a] || 0) * lv;
      if (cls !== base && base) pts += (base.levelAttrs?.[a] || 0) * Math.max(0, (base.carryLevel || 1) - 1);
      pool += pts * k;
    }
    return pool;
  }
  // Ціна навички sk (або id) для героя ms; без героя (опис навички в загальному списку) — її вага sk.mp
  function skillMp(ms, sk) {
    if (typeof sk === "string") sk = SKILLS[sk];
    if (!sk || sk.mp == null) return 0;
    const ch = ms?.character;
    if (!ch) return sk.mp;
    return Math.max(1, Math.round(sk.mp * classMpPool(ch.classId, ch.level) * MANA.costK / 100));
  }

  function skillLevel(save, id) {
    return (save.character.skills || {})[id] || 0;
  }

  // Активні навички для зброї type (без професії — загальні; з classId — ще й навички цієї професії)
  function skillsForWeapon(type, classId) {
    return Object.keys(SKILLS).filter(id => {
      const sk = SKILLS[id];
      if (sk.kind === "passive" || !type || !sk.weapon) return false;
      if (sk.cls && !classIs(classId, sk.cls)) return false;
      return skillWeaponOk(sk, type);
    });
  }

  // Що показує Тренер: загальні навички вдягненої зброї + усі навички поточної професії
  // (у другої професії — спершу навички першої, потім свої)
  function trainerSkills(save) {
    const type = weaponTypeOf(save);
    const line = RPG.classLine ? RPG.classLine(save.character.classId) : [save.character.classId];
    const ids = type ? skillsForWeapon(type, null).filter(id => !SKILLS[id].cls) : [];
    for (const cls of [...line].reverse()) for (const id of Object.keys(SKILLS)) if (SKILLS[id].cls === cls && !ids.includes(id)) ids.push(id);
    return ids;
  }
  // Чи належить навичка професії cls до лінії професії classId (Жрець — і для Патріарха з Єпископом)
  const classIs = (classId, cls) => (RPG.classIs ? RPG.classIs(classId, cls) : classId === cls);

  // Володіння, від якого залежить навичка (для кількох видів зброї — найкраще з них)
  function skillMastery(save, sk) {
    if (!sk.weapon) return MASTERY_MAX;
    const list = Array.isArray(sk.weapon) ? sk.weapon : [sk.weapon];
    return Math.max(...list.map(t => getMastery(save, t)));
  }

  // Наскільки можна підняти навичку зараз
  function skillCap(save, id) {
    const sk = SKILLS[id];
    if (sk.kind === "passive") return Math.min(SKILL_MAX, Math.max(1, Math.ceil(save.character.level / 2)));
    return Math.min(SKILL_MAX, skillMastery(save, sk));
  }

  // Постійні бонуси вивчених пасивних навичок: { hpPct, mpPct, attackPct, magicPct, defensePct,
  //   magicDefensePct, speedPct, crit, dodge }
  function passiveBonus(save) {
    const out = {};
    for (const [id, lvl] of Object.entries(save.character.skills || {})) {
      const sk = SKILLS[id];
      if (!sk || sk.kind !== "passive" || lvl < 1) continue;
      for (const [k, pair] of Object.entries(sk.effects)) out[k] = (out[k] || 0) + skillValue(pair, lvl);
    }
    return out;
  }

  function learnSkill(save, id) {
    const sk = SKILLS[id];
    if (!sk) return { ok: false, reason: "Такої навички немає." };
    const ch = save.character;
    ch.skills ??= {};
    const cur = ch.skills[id] || 0;
    if (sk.cls && !classIs(ch.classId, sk.cls)) {
      return { ok: false, reason: `Цю навичку вивчає лише професія «${RPG.getClass(sk.cls).name}».` };
    }
    const mastery = skillMastery(save, sk);
    if (mastery < sk.req) {
      const list = Array.isArray(sk.weapon) ? sk.weapon : [sk.weapon];
      return { ok: false, reason: `Потрібно ${list.map(t => WEAPON_TYPES[t].mastery.toLowerCase()).join(" або ")} ${sk.req}.` };
    }
    if (cur >= SKILL_MAX) return { ok: false, reason: "Навичка вже на максимумі." };
    if (cur >= skillCap(save, id)) {
      return { ok: false, reason: sk.kind === "passive"
        ? "Пасивну навичку можна підняти до половини рівня персонажа."
        : `Рівень навички не може перевищувати володіння (${mastery}).` };
    }
    const pr = skillProgress(save, id);
    if (cur >= 1 && !pr.full) {
      return { ok: false, reason: `Бракує досвіду навички: ${Math.floor(pr.exp)} з ${pr.need}. Досвід дають застосування навички у виграних боях.` };
    }
    const cost = skillCost(cur + 1);
    if (ch.gold < cost) return { ok: false, reason: `Не вистачає золота (потрібно ${cost}).` };
    ch.gold -= cost;
    ch.skills[id] = cur + 1;
    ch.skillExp ??= {};
    ch.skillExp[id] = 0;
    return { ok: true, level: cur + 1, cost, fork: FORKS[id]?.[cur + 1] ? cur + 1 : 0 };
  }

  // ---------- Розвилки навичок (план бойових механік, пункт 15; рішення користувача 2026-12-13) ----------
  // На 5 і 10 рівні активної навички професії — вибір із двох варіантів у Брута (Гільдія авантюристів). Доки не обрано — розвилка не діє.
  // Перший вибір безплатний, зміна — рівень героя × FORK_CHANGE золота. Вибір скидається разом із навичками (зміна професії).
  // У ворогів розвилок немає. Варіант — { name, desc, sim?, …зміни }, зміни читає forkedSkill:
  //   pct — сила +% (шкода атаки, позитивні ефекти бафа, лікування, оберіг; кілька — множаться), hits / hitMul — удари й частка кожного,
  //   chain { n, pct, hits?, fx? } — ще n ворогів біля цілі (до 1 кл.) по pct% (fx — і ті самі послаблення),
  //   stun / rootHit { pct, turns?, all? } — шанс оглушення (1 хід) / коренів цілі (all — кожного влученого), freezeAdd — шанс заморозки +п.,
  //   element — стихія навички, cd — перезарядка ± (ходи або раунди), cdSet — перезарядка в ходах, turnsAdd — тривалість бафа +,
  //   debuffTurnsAdd, debuffAdd { attackPct | defensePct } — послаблення довше / сильніше, reach — радіус «поруч», area — на кого баф,
  //   ccRes — стійкість до контролю +% під бафом, cleanse — знімає оглушення й кригу («healed» — з тих, кого лікує; «group» — з групи),
  //   hot — ще 2 раунди лікування по %, wounded2 — другий найпораненіший на % від основного, extraAdd — ще один союзник Цілющої хвилі,
  //   guard2 — «Кам'яна шкіра» ще на одного, tauntAll / tauntDef / tauntRegen — провокація на всіх / захист / лікування,
  //   noPenalty — без штрафу бафа, share — союзникам поруч % бонусу атаки, blink / blinkStrike / blinkDodge — «Крок крізь тінь»,
  //   shadowRange / shadowStun / shadowPct — «Тінь», healShare, executeBelow, venomStacks, splash, vsUndead — нові значення,
  //   bleedPct, rootTurns, magCount, magTurns, magPct — прокляття Шамана.
  // sim — індекс варіанта, який беруть еталонні герої симуляції (tools/balance.js → makeHero).
  const FORK_TIERS = [5, 10];
  const FORK_CHANGE = 2000;     // зміна вже обраної розвилки: рівень героя × 2000 золота
  const near1 = { n: 1, pct: 50 };
  const FORKS = {
    // Воїн
    warrior_crush: {
      5: [{ name: "Широкий замах", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди", chain: near1 },
          { name: "Важка рука", desc: "шкода +15%", pct: 15, sim: 1 }],
      10: [{ name: "Приголомшення", desc: "25% шанс оглушити ціль на 1 хід", stun: { pct: 25 } },
           { name: "Кістолом", desc: "шкода ще +15%", pct: 15, sim: 1 }] },
    warrior_cry: {
      5: [{ name: "Гучний клич", desc: "діє на союзників до 2 клітинок", reach: 2, sim: 0 },
          { name: "Лютий клич", desc: "сила бафа +15%", pct: 15 }],
      10: [{ name: "Довгий клич", desc: "+2 ходи", turnsAdd: 2, sim: 0 },
           { name: "Невгамовний клич", desc: "сила бафа ще +15%", pct: 15 }] },
    // Берсерк
    berserker_whirl: {
      5: [{ name: "Шостий удар", desc: "6 ударів замість 5", hits: 6, sim: 0 },
          { name: "Гострі леза", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Збиває з ніг", desc: "кожен влучений — 10% шанс оглушення на 1 хід", stun: { pct: 10, all: true } },
           { name: "Широкий вихор", desc: "б'є ворогів до 2 клітинок", reach: 2, sim: 1 }] },
    berserker_blood: {
      5: [{ name: "Холодна лють", desc: "без штрафу до захисту", noPenalty: true },
          { name: "Шал", desc: "бонус атаки +15%", pct: 15, sim: 1 }],
      10: [{ name: "Довга лють", desc: "+2 ходи", turnsAdd: 2, sim: 0 },
           { name: "Заразна лють", desc: "союзники до 1 клітинки отримують половину бонусу атаки, без штрафу", share: 50 }] },
    // Лицар
    knight_bash: {
      5: [{ name: "Оглушливий удар", desc: "25% шанс оглушити ціль на 1 хід", stun: { pct: 25 }, sim: 0 },
          { name: "Довге послаблення", desc: "послаблення атаки ворога +2 ходи", debuffTurnsAdd: 2 }],
      10: [{ name: "Широкий щит", desc: "ще 1 ворог поруч отримує 50% шкоди й те саме послаблення", chain: { n: 1, pct: 50, fx: true }, sim: 0 },
           { name: "Важкий щит", desc: "атака ворога ще −10 п.", debuffAdd: { attackPct: 10 } }] },
    knight_stand: {
      5: [{ name: "Стіна щитів", desc: "діє на союзників до 2 клітинок", reach: 2, sim: 0 },
          { name: "Кам'яна стійка", desc: "сила бафа +15%", pct: 15 }],
      10: [{ name: "Довга стійка", desc: "+2 ходи", turnsAdd: 2, sim: 0 },
           { name: "Непорушність", desc: "під бафом стійкість до оглушення й криги +50%", ccRes: 50 }] },
    knight_taunt: {
      5: [{ name: "Швидка провокація", desc: "перезарядка 3 раунди", cd: -1, sim: 0 },
          { name: "Довга провокація", desc: "3 ходи", turnsAdd: 1 }],
      10: [{ name: "Виклик усім", desc: "діє й на дальників і магів", tauntAll: true },
           { name: "Щит провокатора", desc: "поки діє — захист +25%", tauntDef: 25, sim: 1 }] },
    // Паладин
    paladin_taunt: {
      5: [{ name: "Швидка провокація", desc: "перезарядка 3 раунди", cd: -1, sim: 0 },
          { name: "Довга провокація", desc: "3 ходи", turnsAdd: 1 }],
      10: [{ name: "Виклик усім", desc: "діє й на дальників і магів", tauntAll: true },
           { name: "Світла провокація", desc: "поки діє — лікує 4% здоров'я щораунду", tauntRegen: 4, sim: 1 }] },
    paladin_smite: {
      5: [{ name: "Осліплення", desc: "20% шанс оглушити ціль на 1 хід", stun: { pct: 20 } },
          { name: "Священний гнів", desc: "шкода +15%", pct: 15, sim: 1 }],
      10: [{ name: "Сяйво", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди", chain: near1, sim: 0 },
           { name: "Кара нежиті", desc: "по нежиті +60%", vsUndead: 60 }] },
    paladin_bless: {
      5: [{ name: "Широке світло", desc: "лікує союзників до 2 клітинок", reach: 2, sim: 0 },
          { name: "Щедре світло", desc: "лікування +15%", pct: 15 }],
      10: [{ name: "Очищення", desc: "знімає оглушення й кригу з усіх, кого лікує", cleanse: "healed" },
           { name: "Тепле світло", desc: "ще 2 раунди по 4% здоров'я", hot: 4, sim: 1 }] },
    // Монах
    monk_strikes: {
      5: [{ name: "Третій удар", desc: "3 удари по 80%", hits: 3, hitMul: 0.8, sim: 0 },
          { name: "Тверда рука", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Точка тиску", desc: "20% шанс оглушити ціль на 1 хід", stun: { pct: 20 } },
           { name: "Розворот", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди", chain: near1, sim: 1 }] },
    monk_meditate: {
      5: [{ name: "Глибокий спокій", desc: "лікування +15%", pct: 15, sim: 0 },
          { name: "Тривалий спокій", desc: "ще 2 раунди по 4% здоров'я", hot: 4 }],
      10: [{ name: "Ясний розум", desc: "знімає оглушення й кригу з усієї групи", cleanse: "group" },
           { name: "Внутрішнє світло", desc: "лікування ще +15%", pct: 15, sim: 1 }] },
    // Розбійник
    rogue_deadly: {
      5: [{ name: "Удар руків'ям", desc: "20% шанс оглушити ціль на 1 хід", stun: { pct: 20 } },
          { name: "Гострий клинок", desc: "шкода +15%", pct: 15, sim: 1 }],
      10: [{ name: "Розворот клинка", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди", chain: near1 },
           { name: "Влучне вістря", desc: "сила криту ще +15%", critDmgAdd: 15, sim: 1 }] },
    rogue_shadow: {
      5: [{ name: "Довга тінь", desc: "перехід до 5 клітинок", shadowRange: 5 },
          { name: "Густа тінь", desc: "ухилення й удар з тіні +15%", pct: 15, sim: 1 }],
      10: [{ name: "Удар у потилицю", desc: "удар з тіні — 30% шанс оглушення на 1 хід", shadowStun: 30 },
           { name: "Чорна отрута", desc: "отрута 4% здоров'я замість 3%", shadowPct: 4, sim: 1 }] },
    // Мисливець
    hunter_volley: {
      5: [{ name: "Четверта стріла", desc: "4 стріли по 90%", hits: 4, hitMul: 0.9, sim: 0 },
          { name: "Тугий лук", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Стріли в ноги", desc: "25% шанс коренів на 2 ходи", rootHit: { pct: 25, turns: 2 } },
           { name: "Розлітні стріли", desc: "ще 1 ворог поруч з ціллю отримує одну стрілу", chain: { n: 1, pct: 100, hits: 1 }, sim: 1 }] },
    hunter_pierce: {
      5: [{ name: "Наскрізна стріла", desc: "ще 1 ворог поруч отримує 50% шкоди й те саме зниження захисту", chain: { n: 1, pct: 50, fx: true }, sim: 0 },
          { name: "Важка стріла", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Пришпилити", desc: "25% шанс коренів на 2 ходи", rootHit: { pct: 25, turns: 2 } },
           { name: "Глибоке пробиття", desc: "захист ворога ще −8 п.", debuffAdd: { defensePct: 8 }, sim: 1 }] },
    // Маг вогню
    fire_arrow: {
      5: [{ name: "Подвійна стріла", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди", chain: near1, sim: 0 },
          { name: "Жар", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Чорне полум'я", desc: "стихія — темрява, шкода +10%", element: "dark", pct: 10, sim: 0 },
           { name: "Сильний підпал", desc: "підпал удвічі сильніший", dotMul: 2 }] },
    fire_blast: {
      5: [{ name: "Пекельний вибух", desc: "шкода +15%", pct: 15, sim: 0 },
          { name: "Чорний вибух", desc: "стихія — темрява, шкода +10%", element: "dark", pct: 10 }],
      10: [{ name: "Оглушливий вибух", desc: "кожен влучений — 15% шанс оглушення на 1 хід", stun: { pct: 15, all: true } },
           { name: "Великий вибух", desc: "радіус 2, шкода −20%", splash: 2, pct: -20, sim: 1 }] },
    fire_aura: {
      5: [{ name: "Спільний жар", desc: "і союзникам до 1 клітинки", area: "near", sim: 0 },
          { name: "Палюча аура", desc: "сила бафа +15%", pct: 15 }],
      10: [{ name: "Довга аура", desc: "+2 ходи", turnsAdd: 2, sim: 0 },
           { name: "Полум'яний щит", desc: "під бафом стійкість до контролю +50%", ccRes: 50 }] },
    // Маг води
    water_spear: {
      5: [{ name: "Глибока крига", desc: "шанс заморозки +10 п.", freezeAdd: 10, sim: 0 },
          { name: "Гострий лід", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Темна вода", desc: "стихія — темрява, шкода +10%", element: "dark", pct: 10 },
           { name: "Крижаний град", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди", chain: near1, sim: 1 }] },
    water_heal: {
      5: [{ name: "Ширша хвиля", desc: "ще 1 союзник (6% → 24%)", extraAdd: 6, sim: 0 },
          { name: "Сильна хвиля", desc: "лікування +15%", pct: 15 }],
      10: [{ name: "Очищення", desc: "знімає оглушення й кригу з усіх, кого лікує", cleanse: "healed" },
           { name: "Тихі води", desc: "ще 2 раунди по 4% здоров'я", hot: 4, sim: 1 }] },
    water_shield: {
      5: [{ name: "Спільний щит", desc: "і союзникам до 1 клітинки", area: "near", sim: 0 },
          { name: "Товстий лід", desc: "сила бафа +15%", pct: 15 }],
      10: [{ name: "Довгий щит", desc: "+2 ходи", turnsAdd: 2, sim: 0 },
           { name: "Крижаний панцир", desc: "під бафом стійкість до контролю +50%", ccRes: 50 }] },
    // Маг вітру
    wind_blade: {
      5: [{ name: "Третє лезо", desc: "3 леза по 80%", hits: 3, hitMul: 0.8, sim: 0 },
          { name: "Гостре лезо", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Збиває з ніг", desc: "20% шанс оглушити ціль на 1 хід", stun: { pct: 20 } },
           { name: "Чорний вихор", desc: "стихія — темрява, шкода +10%", element: "dark", pct: 10, sim: 1 }] },
    wind_storm: {
      5: [{ name: "Шостий удар", desc: "6 ударів замість 5", hits: 6, sim: 0 },
          { name: "Шквал", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Вихор, що збиває", desc: "кожен влучений — 10% шанс оглушення на 1 хід", stun: { pct: 10, all: true } },
           { name: "Темна буря", desc: "стихія — темрява, шкода +10%", element: "dark", pct: 10, sim: 1 }] },
    wind_tail: {
      5: [{ name: "Спільний вітер", desc: "і союзникам до 1 клітинки", area: "near", sim: 0 },
          { name: "Ураган", desc: "сила бафа +15%", pct: 15 }],
      10: [{ name: "Довгий вітер", desc: "+2 ходи", turnsAdd: 2, sim: 0 },
           { name: "Легкі ноги", desc: "під бафом стійкість до контролю +50%", ccRes: 50 }] },
    // Маг землі
    earth_fist: {
      5: [{ name: "Оглушливий кулак", desc: "20% шанс оглушити ціль на 1 хід", stun: { pct: 20 } },
          { name: "Важкий камінь", desc: "шкода +15%", pct: 15, sim: 1 }],
      10: [{ name: "Уламки", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди", chain: near1, sim: 0 },
           { name: "Обсидіан", desc: "стихія — темрява, шкода +10%", element: "dark", pct: 10 }] },
    earth_quake: {
      5: [{ name: "Справжній землетрус", desc: "вороги до 1 клітинки від цілі отримують 50% шкоди й те саме зниження захисту",
            chain: { n: 8, pct: 50, fx: true }, sim: 0 },
          { name: "Глибокий розлом", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Розколини", desc: "кожен влучений — 25% шанс коренів на 2 ходи", rootHit: { pct: 25, turns: 2, all: true } },
           { name: "Розлом броні", desc: "захист ворога ще −8 п.", debuffAdd: { defensePct: 8 }, sim: 1 }] },
    earth_skin: {
      5: [{ name: "Граніт", desc: "сила бафа +15%", pct: 15, sim: 0 },
          { name: "Довга шкіра", desc: "+2 ходи", turnsAdd: 2 }],
      10: [{ name: "Шкіра для двох", desc: "ще на 1 союзника під ударами (або на себе)", guard2: true, sim: 0 },
           { name: "Гірський дух", desc: "під бафом стійкість до контролю +50%", ccRes: 50 }] },
    // Жрець
    priest_light: {
      5: [{ name: "Промінь крізь ряди", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди", chain: near1, sim: 0 },
          { name: "Яскраве світло", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Засліплення", desc: "20% шанс оглушити ціль на 1 хід", stun: { pct: 20 }, sim: 0 },
           { name: "Кара нежиті", desc: "по нежиті +110% замість +50%", vsUndead: 110 }] },
    priest_prayer: {
      5: [{ name: "Друга молитва", desc: "другий найпораненіший лікується наполовину", wounded2: 50, sim: 0 },
          { name: "Палка молитва", desc: "лікування +15%", pct: 15 }],
      10: [{ name: "Очищення", desc: "знімає оглушення й кригу з того, кого лікує", cleanse: "healed" },
           { name: "Благодать", desc: "ще 2 раунди по 5% здоров'я", hot: 5, sim: 1 }] },
    // Шаман потойбіччя
    shaman_blood_chain: {
      5: [{ name: "Швидкий ланцюг", desc: "перезарядка 2 ходи", cd: -1, sim: 0 },
          { name: "Глибокі рани", desc: "кровотеча 6% замість 5%", bleedPct: 6 }],
      10: [{ name: "Довгі кайдани", desc: "2 ходи без руху", rootTurns: 2, sim: 0 },
           { name: "Вогняна кров", desc: "стихія — вогонь", element: "fire" }] },
    shaman_green_flame: {
      5: [{ name: "Ширше полум'я", desc: "4 цілі", magCount: 4, sim: 0 },
          { name: "Швидке полум'я", desc: "перезарядка 2 ходи", cd: -1 }],
      10: [{ name: "Довге полум'я", desc: "4 ходи", magTurns: 4, sim: 0 },
           { name: "Пекуче полум'я", desc: "маг. захист −60%", magPct: 60 }] },
    // Патріарх
    patriarch_revive: {
      5: [{ name: "Швидкий оберіг", desc: "перезарядка на 1 раунд коротша", cd: -1 },
          { name: "Сильне відродження", desc: "відродження +15%", pct: 15, sim: 1 }],
      10: [{ name: "Довгий оберіг", desc: "оберіг 6 раундів", turnsAdd: 2, sim: 0 },
           { name: "Повне відродження", desc: "відродження ще +15%", pct: 15 }] },
    patriarch_word: {
      5: [{ name: "Гучне слово", desc: "шкода +15%", pct: 15, sim: 0 },
          { name: "Сліпуче слово", desc: "кожен влучений — 10% шанс оглушення на 1 хід", stun: { pct: 10, all: true } }],
      10: [{ name: "Невпинне слово", desc: "перезарядка 1 хід, шкода −20%", cdSet: 1, pct: -20, sim: 0 },
           { name: "Кара нежиті", desc: "по нежиті +110% замість +50%", vsUndead: 110 }] },
    patriarch_judgment: {
      5: [{ name: "Більше милості", desc: "75% шкоди лікує", healShare: 75 },
          { name: "Сувора кара", desc: "шкода +15%", pct: 15, sim: 1 }],
      10: [{ name: "Швидка кара", desc: "перезарядка 1 хід, шкода −20%", cdSet: 1, pct: -20, sim: 0 },
           { name: "Кара двох", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди", chain: near1 }] },
    // Єпископ
    bishop_exalt: {
      5: [{ name: "Велике піднесення", desc: "сила й лікування +15%", pct: 15 },
          { name: "Довге піднесення", desc: "4 раунди", turnsAdd: 1, sim: 1 }],
      10: [{ name: "Часте піднесення", desc: "перезарядка 3 раунди", cd: -1, sim: 0 },
           { name: "Очищення", desc: "знімає оглушення й кригу з усієї групи", cleanse: "group" }] },
    bishop_blessing: {
      5: [{ name: "Гостре око", desc: "сила бафа +15%", pct: 15 },
          { name: "Довге благословення", desc: "4 раунди", turnsAdd: 1, sim: 1 }],
      10: [{ name: "Часте благословення", desc: "перезарядка 4 раунди", cd: -1, sim: 0 },
           { name: "Непохитна віра", desc: "під бафом стійкість до контролю +30%", ccRes: 30 }] },
    // Убивця
    assassin_heart: {
      5: [{ name: "Чуття смерті", desc: "добивання — від 40% здоров'я", executeBelow: 40, sim: 0 },
          { name: "Холодне лезо", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Швидкий удар", desc: "перезарядка 1 хід, шкода −20%", cdSet: 1, pct: -20, sim: 0 },
           { name: "Удар у нерв", desc: "25% шанс оглушити ціль на 1 хід", stun: { pct: 25 } }] },
    assassin_step: {
      5: [{ name: "Далекий крок", desc: "до 6 клітинок", blink: 6 },
          { name: "Частий крок", desc: "перезарядка 3 раунди", cd: -1, sim: 1 }],
      10: [{ name: "Удар з тіні", desc: "одразу удар 100% атаки — точно крит", blinkStrike: 100, sim: 0 },
           { name: "Тіньовий плащ", desc: "ухилення +20 п. на 2 раунди", blinkDodge: 20 }] },
    // Отруйник
    poisoner_flask: {
      5: [{ name: "Швидка рука", desc: "перезарядка 2 ходи", cd: -1, sim: 0 },
          { name: "Велика фляга", desc: "радіус 2", splash: 2 }],
      10: [{ name: "Задушливий дим", desc: "кожен влучений — 15% шанс оглушення на 1 хід", stun: { pct: 15, all: true } },
           { name: "Подвійна отрута", desc: "2 стаки отрути", venomStacks: 2, sim: 1 }] },
    poisoner_bite: {
      5: [{ name: "Подвійний укус", desc: "2 стаки отрути", venomStacks: 2, sim: 0 },
          { name: "Довгі ікла", desc: "шкода +15%", pct: 15 }],
      10: [{ name: "Паралізуюча отрута", desc: "20% шанс оглушити ціль на 1 хід", stun: { pct: 20 } },
           { name: "Укус двох", desc: "ще 1 ворог поруч з ціллю отримує 50% шкоди й стак отрути", chain: near1, sim: 1 }] }
  };
  const addPair = (pair, d) => (pair ? [pair[0] + d, pair[1]] : pair);
  // Навичка з урахуванням обраних розвилок: choice — { 5: 0|1, 10: 0|1 } (ch.forks[id]); діє лише розвилка, до якої дійшов рівень lvl.
  // Повертає нову навичку (або ту саму, якщо розвилок немає); forks — назви чинних варіантів, powMul — множник сили.
  function forkedSkill(id, choice, lvl) {
    const sk = SKILLS[id], F = FORKS[id];
    if (!sk || !F || !choice) return sk;
    const picks = FORK_TIERS.filter(t => lvl >= t && (choice[t] === 0 || choice[t] === 1)).map(t => F[t][choice[t]]);
    if (!picks.length) return sk;
    const o = { ...sk, forks: picks.map(v => v.name), powMul: sk.powMul || 1 };
    for (const v of picks) {
      if (v.pct) o.powMul *= 1 + v.pct / 100;
      if (v.hits) o.hits = v.hits;
      if (v.hitMul) o.powMul *= v.hitMul;
      if (v.chain) o.chain = v.chain;
      if (v.stun) o.stunHit = v.stun;
      if (v.rootHit) o.rootHit = v.rootHit;
      if (v.freezeAdd) o.freeze = addPair(o.freeze, v.freezeAdd);
      if (v.element) o.element = v.element;
      if (v.cd) { if (o.cdRounds) o.cdRounds = addPair(o.cdRounds, v.cd); else if (o.cooldown) o.cooldown = Math.max(1, o.cooldown + v.cd); }
      if (v.cdSet) o.cooldown = v.cdSet;
      if (v.turnsAdd) o.turnsAdd = (o.turnsAdd || 0) + v.turnsAdd;
      if (v.debuffTurnsAdd) o.debuffTurnsAdd = (o.debuffTurnsAdd || 0) + v.debuffTurnsAdd;
      if (v.debuffAdd) {
        o.debuff = { ...o.debuff };
        for (const [k, d] of Object.entries(v.debuffAdd)) o.debuff[k] = addPair(o.debuff[k], d);
      }
      if (v.reach) o.reach = v.reach;
      if (v.area) o.area = v.area;
      if (v.ccRes) o.ccRes = v.ccRes;
      if (v.cleanse) o.cleanse = v.cleanse;
      if (v.hot) o.hot = v.hot;
      if (v.wounded2) o.wounded2 = v.wounded2;
      if (v.extraAdd) o.extra = [...(o.extra || []), v.extraAdd];
      if (v.guard2) o.guard2 = true;
      if (v.tauntAll) o.tauntAll = true;
      if (v.tauntDef) o.tauntDef = v.tauntDef;
      if (v.tauntRegen) o.tauntRegen = v.tauntRegen;
      if (v.noPenalty) o.effects = Object.fromEntries(Object.entries(o.effects).filter(([, p]) => p[0] >= 0));
      if (v.share) o.share = v.share;
      if (v.blink) o.blink = v.blink;
      if (v.blinkStrike) o.blinkStrike = v.blinkStrike;
      if (v.blinkDodge) o.blinkDodge = v.blinkDodge;
      if (v.shadowRange || v.shadowStun || v.shadowPct) o.shadow = { ...o.shadow,
        ...(v.shadowRange ? { range: v.shadowRange } : {}), ...(v.shadowStun ? { stun: v.shadowStun } : {}), ...(v.shadowPct ? { pct: v.shadowPct } : {}) };
      if (v.critDmgAdd) o.critDmgBonus = addPair(o.critDmgBonus || [0, 0], v.critDmgAdd);
      if (v.dotMul) o.dotMul = v.dotMul;
      if (v.healShare) o.healShare = v.healShare;
      if (v.executeBelow) o.execute = { ...o.execute, below: v.executeBelow };
      if (v.venomStacks) o.venomStacks = v.venomStacks;
      if (v.splash) o.splash = v.splash;
      if (v.vsUndead) o.vsUndead = v.vsUndead;
      if (v.bleedPct) o.bleed = { ...o.bleed, pct: v.bleedPct };
      if (v.rootTurns) o.root = v.rootTurns;
      if (v.magCount || v.magTurns || v.magPct) o.magDown = { ...o.magDown,
        ...(v.magCount ? { count: v.magCount } : {}), ...(v.magTurns ? { turns: v.magTurns } : {}), ...(v.magPct ? { pct: v.magPct } : {}) };
    }
    o.powMul = Math.round(o.powMul * 10000) / 10000;
    return o;
  }
  // Розвилки героя ms для бою: { id: навичка з розвилками } — лише навички, де щось уже діє
  function heroForks(ms) {
    const ch = ms?.character || {}, out = {};
    for (const [id, choice] of Object.entries(ch.forks || {})) {
      const lvl = ch.skills?.[id] || 0, sk = forkedSkill(id, choice, lvl);
      if (sk && sk !== SKILLS[id]) out[id] = sk;
    }
    return out;
  }
  // Стан розвилки навички id на рівні tier у героя save: { variants, chosen (0|1|null), open (рівень дійшов), cost (зміна) }
  function forkState(save, id, tier) {
    const F = FORKS[id]?.[tier];
    if (!F) return null;
    const ch = save.character, chosen = ch.forks?.[id]?.[tier];
    return { tier, variants: F, chosen: chosen === 0 || chosen === 1 ? chosen : null,
      open: (ch.skills?.[id] || 0) >= tier, cost: Math.max(1, ch.level || 1) * FORK_CHANGE };
  }
  // Обрати розвилку: перший вибір безплатний, зміна — рівень героя × FORK_CHANGE золота (save.character.gold — спільне золото групи)
  function chooseFork(save, id, tier, idx) {
    const st = forkState(save, id, tier);
    if (!st) return { ok: false, reason: "У цієї навички немає розвилки на цьому рівні." };
    if (idx !== 0 && idx !== 1) return { ok: false, reason: "Такого варіанта немає." };
    if (!st.open) return { ok: false, reason: `Розвилка відкривається на ${tier} рівні навички.` };
    if (st.chosen === idx) return { ok: false, reason: `«${st.variants[idx].name}» уже обрано.` };
    const ch = save.character;
    const cost = st.chosen === null ? 0 : st.cost;
    if (cost && (ch.gold || 0) < cost) return { ok: false, reason: `Не вистачає золота (потрібно ${cost}).` };
    ch.gold -= cost;
    ch.forks ??= {};
    ch.forks[id] = { ...ch.forks[id], [tier]: idx };
    return { ok: true, name: st.variants[idx].name, cost, changed: st.chosen !== null };
  }
  // Опис чинних розвилок навички (для підказок): «Широкий замах: ще 1 ворог…; Кістолом: шкода ще +15%»
  function forkText(save, id) {
    const ch = save.character, lvl = ch.skills?.[id] || 0, choice = ch.forks?.[id] || {};
    return FORK_TIERS.filter(t => lvl >= t && FORKS[id]?.[t] && (choice[t] === 0 || choice[t] === 1))
      .map(t => { const v = FORKS[id][t][choice[t]]; return `${v.name}: ${v.desc}`; }).join("; ");
  }
  // Скинути розвилки й досвід навичок ids (зміна професії — навички зникають)
  function dropSkillProgress(ch, ids) {
    for (const id of ids) { if (ch.forks) delete ch.forks[id]; if (ch.skillExp) delete ch.skillExp[id]; }
  }

  // ---------- Навички ростуть у бою (план бойових механік, пункт 16; рішення користувача 2026-12-13) ----------
  // Досвід навички: кожне застосування у виграному бою +1, вбивство цією навичкою ще +1; пасивна — +1 за кожен виграний бій, де герой живий.
  // До рівня n — 10·n² (0 → 1 — без досвіду: перше вивчення). Коли шкала повна, Брут піднімає рівень за золото (×30 від старої ціни);
  // без досвіду рівень не купити. Межа «не вище за володіння» (пасивні — половина рівня героя) лишається; досвід понад повну шкалу не йде.
  // Джерело Велеса і Тренування з Брутом — по +100%; руни — ні; вороги, слабші на 10+ рівнів, — без досвіду. Прискорення відсталих — немає.
  const SKILL_EXP = { per: 10, use: 1, kill: 1, passive: 1, spring: 100, trainer: 100, priceMul: 30 };
  function skillExpNeed(next) { return next <= 1 ? 0 : SKILL_EXP.per * next * next; }
  // Прогрес навички id: { level, exp, need (до наступного; 0 — на максимумі), full }
  function skillProgress(save, id) {
    const ch = save.character, level = ch.skills?.[id] || 0;
    const need = level >= 1 && level < SKILL_MAX ? skillExpNeed(level + 1) : 0;
    const exp = need ? Math.min(need, ch.skillExp?.[id] || 0) : 0;
    return { level, exp, need, full: !!need && exp >= need };
  }
  // Множник досвіду навичок зараз: { mul, parts }
  function skillExpBoost(save) {
    let pct = 0;
    const parts = [];
    if (trainerBoostLeft(save)) { pct += SKILL_EXP.trainer; parts.push("тренування"); }
    if (RPG.springLeft && RPG.springLeft(save)) { pct += SKILL_EXP.spring; parts.push("Джерело Велеса"); }
    return { mul: 1 + pct / 100, parts };
  }
  // Нарахувати досвід навичок героя ms: sxp — { id: очки з бою } (battle.js / maze.js → heroes[k].sxp), foes — [{ id }] вороги бою.
  // Повертає { list: [{ id, gain, exp, need, full, nowFull }], parts, none }
  function addSkillExp(save, ms, sxp, foes = []) {
    const ch = ms.character;
    const levels = foes.map(f => RPG.ENEMIES?.[f.id]?.level || 1);
    if (levels.length && Math.max(...levels) <= (ch.level || 1) - MASTERY_WEAK_GAP) return { list: [], parts: [], none: "вороги значно слабші" };
    const { mul, parts } = skillExpBoost(save);
    ch.skillExp ??= {};
    const list = [];
    for (const [id, n] of Object.entries(sxp || {})) {
      const cur = ch.skills?.[id] || 0;
      if (!SKILLS[id] || cur < 1 || cur >= SKILL_MAX || !(n > 0)) continue;
      const need = skillExpNeed(cur + 1), before = Math.min(need, ch.skillExp[id] || 0);
      const exp = Math.min(need, before + n * mul);
      ch.skillExp[id] = Math.round(exp * 100) / 100;
      list.push({ id, gain: Math.round(n * mul * 100) / 100, exp: ch.skillExp[id], need, full: exp >= need, nowFull: before < need && exp >= need });
    }
    return { list, parts };
  }


  // Короткий опис дії навички на рівні s — для інтерфейсу
  const EFFECT_NAMES = {
    attackPct: "атака", defensePct: "захист", magicDefensePct: "маг. захист",
    crit: "шанс криту", dodge: "ухилення", speedPct: "швидкість атаки",
    magicPct: "сила магії", hpPct: "здоров'я", mpPct: "мана", critDmg: "сила криту"
  };
  // ms — герой: тоді ціна в мані — його (skillMp); без героя — вага навички sk.mp
  function describeSkill(id, s, ms = null) {
    const sk = SKILLS[id];
    s = Math.max(1, s);
    const parts = [];
    if (sk.kind === "attack") {
      const m = Math.round(skillValue(sk.mult, s) * 100);
      parts.push(`${sk.hits ? sk.hits + " × " : ""}${m}% ${sk.magic ? "сили магії" : "атаки"}`);
      if (sk.critBonus) parts.push(`+${skillValue(sk.critBonus, s)}% до криту`);
      if (sk.critDmgBonus) parts.push(`+${skillValue(sk.critDmgBonus, s)}% до сили криту`);
      if (sk.dot) parts.push(`${sk.school === "fire" ? "підпал" : "отрута"} ${skillValue(sk.dot, s)} шкоди × 3 ходи`);
      if (sk.debuff?.defensePct) parts.push(`захист ворога −${skillValue(sk.debuff.defensePct, s)}%`);
      if (sk.debuff?.attackPct) parts.push(`атака ворога −${skillValue(sk.debuff.attackPct, s)}% на ${skillTurns(s)} ходи`);
      if (sk.spread === "adjacent") parts.push("по колу між ворогами поруч");
      if (sk.spread === "target") parts.push("по черзі між ціллю й ворогами біля неї");
      if (sk.splash) parts.push(`та сама шкода ворогам у радіусі ${sk.splash} від цілі`);
      if (sk.vsDefDown) parts.push(`×${sk.vsDefDown} по ворогу зі зниженим захистом`);
      if (sk.vsUndead) parts.push(`+${sk.vsUndead}% по нежиті`);
      if (sk.freeze) parts.push(`${skillValue(sk.freeze, s)}% шанс заморозки на 2 ходи`);
      if (sk.healShare) parts.push(`${sk.healShare}% завданої шкоди лікує найпораненішого союзника`);
      if (sk.execute) parts.push(`ціль нижче ${sk.execute.below}% здоров'я — шкода ×${sk.execute.mult}`);
      if (sk.venom) parts.push(`+1 стак отрути${sk.splash ? " цілі й кожному ворогові поруч" : ""}: ` +
        `щоходу ${VENOM.normal}% здоров'я ворога (боса — ${VENOM.boss}%), ${VENOM.turns} ходи; до ${VENOM.cap} стаків`);
    } else if (sk.kind === "curse") {
      if (sk.bleed) parts.push(`усім ворогам у радіусі ${sk.area} від цілі: ${sk.root} хід без руху, −${sk.bleed.pct}% макс. здоров'я × ${sk.bleed.turns} ходи`);
      if (sk.magDown) parts.push(`маг. захист −${sk.magDown.pct}% цілі й ще ${sk.magDown.count - 1} випадковим ворогам на ${sk.magDown.turns} ходи`);
    } else if (sk.kind === "heal") {
      const who = { near: " (собі й союзникам поруч)", group: " (усій групі)", wounded: " (найпоранішому)" }[sk.area] || "";
      parts.push(`лікує ${skillValue(sk.healPct, s)}% здоров'я${who}`);
      if (sk.extra) parts.push(`ще 3 випадковим союзникам: ${sk.extra.map(v => Math.round((v + sk.healPct[1] * (s - 1)) * 100) / 100 + "%").join(" / ")}`);
    } else {
      for (const [k, pair] of Object.entries(sk.effects)) {
        const v = skillValue(pair, s);
        const unit = ["crit", "dodge"].includes(k) ? " п.п." : "%";
        parts.push(`${EFFECT_NAMES[k]} ${v > 0 ? "+" : ""}${v}${unit}`);
      }
      if (sk.shadow) parts.push(`перехід за спину найслабшого ворога (до 3 кл.): удар 100% + отрута ${sk.shadow.pct}% його макс. HP × ${sk.shadow.turns} ходів`);
      if (sk.magicResist) parts.push(`магічна шкода −${skillValue(sk.magicResist, s)}%`);
      if (sk.bloodPower) parts.push(`будь-яка шкода менша на стільки %, скільки втрачено здоров'я (до ${sk.bloodPower}%)`);
      if (sk.revive) parts.push(`оберіг на іншого героя: якщо загине — встане з ${skillValue(sk.revive, s)}% здоров'я й мани`);
      if (sk.power) parts.push(`атака або сила магії +${skillValue(sk.power, s)}% (за професією)`);
      if (sk.regen) parts.push(`лікування ${skillValue(sk.regen, s)}% здоров'я щораунду`);
      if (sk.martyr) parts.push(`раз за прохід локації чи данжу замість загибелі встає з ${skillValue(sk.martyr, s)}% здоров'я`);
      if (sk.dmgCut) parts.push(`уся шкода −${skillValue(sk.dmgCut, s)}% (після захисту)`);
      if (sk.angel) parts.push(`раз за бій союзник, у якого лишилось менше 25% здоров'я, лікується на ${skillValue(sk.angel, s)}%`);
      if (sk.blink) parts.push(`перехід за спину найпораненішого ворога (до ${sk.blink} кл.), наступний удар — точно крит`);
      if (sk.onKill) parts.push(`після кожного свого вбивства — атака +${skillValue(sk.onKill.attackPct, s)}% на ${roundsText(sk.onKill.turns)}`);
      if (sk.steal) parts.push(`після перемоги з кожного переможеного ворога шанс ${skillValue(sk.steal, s)}% поцупити ще золото або ще один трофей`);
      if (sk.venomPct) parts.push(`отрути сильніші на ${skillValue(sk.venomPct, s)}%, отруєний ворог лікується на ${sk.healCut}% слабше`);
      if (sk.weaken) parts.push(`отруєний ворог б'є на ${skillValue(sk.weaken, s)}% слабше й має на ${skillValue(sk.weaken, s)}% менший захист`);
      if (sk.kind === "buff" && !sk.blink) parts.push(sk.cdRounds ? roundsText(skillTurns(s, sk)) + (sk.area === "group" ? ", уся група" : "")
        : `${skillTurns(s, sk)} ходи` + (sk.area === "near" ? ", собі й союзникам поруч" : sk.area === "guard" ? ", на союзника під ударами 2+ ворогів або на себе" : ""));
    }
    if (sk.kind === "passive") {
      const always = !(sk.martyr || sk.angel || sk.onKill || sk.steal);   // «раз за прохід» / «раз за бій» / «після…» — не «постійно»
      return parts.join(", ") + (always ? " · постійно" : "") + (sk.group ? (always ? ", " : " · ") + "уся група" : "");
    }
    const el = (sk.kind === "attack" || sk.kind === "curse") ? skillElementOf(sk) : null;
    if (el && RPG.ELEMENTS?.[el]) parts.push(`стихія: ${RPG.ELEMENTS[el].name.toLowerCase()}`);
    const range = sk.range ? ` · дальність ${sk.range}` : sk.kind === "attack"
      ? ` · дальність ${actionRange(Array.isArray(sk.weapon) ? sk.weapon[0] : sk.weapon, sk.magic)}` : "";
    const cd = sk.cdRounds ? ` · перезарядка ${roundsText(skillCdRounds(sk, s))}` : sk.cooldown ? ` · перезарядка ${sk.cooldown} ходи` : "";
    return `${parts.join(", ")} · ${skillMp(ms, sk)} MP${range}${cd}`;
  }

  Object.assign(RPG, { masteryTypes,
    WEAPON_TYPES, MASTERY_MAX, MASTERY_PRO_MAX, TIER_MASTERY, MASTERY_BONUS, SKILLS, SKILL_MAX,
    masteryCap, masteryCost, getMastery, weaponTypeOf, masteryBonus, trainMastery,
    peakLevel, masteryExpNeed, masteryProgress, TRAINER_BOOST, trainerBoostLeft, trainerBoostCost, buyTrainerBoost, masteryGainFor, addMasteryExp,
    skillValue, skillTurns, skillCost, MANA, classMpPool, skillMp, skillLevel, skillsForWeapon, skillCap, learnSkill, describeSkill,
    SCHOOLS, skillWeaponOk, actionRange, trainerSkills, skillMastery, passiveBonus, EFFECT_NAMES,
    skillCdRounds, roundsText, skillIconUrl, VENOM, CLASS_ELEMENT, skillElementOf,
    FORKS, FORK_TIERS, FORK_CHANGE, forkedSkill, heroForks, forkState, chooseFork, forkText, dropSkillProgress,
    SKILL_EXP, skillExpNeed, skillProgress, skillExpBoost, addSkillExp
  });
})(window.RPG);
