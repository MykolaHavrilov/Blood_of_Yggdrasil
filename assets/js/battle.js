// ============================================================
// battle.js — автобій
//
// Бій рахується повністю одразу (simulatePartyBattle), а сторінка
// потім або показує його покроково, або одразу весь результат.
//
// РАУНДИ І ШВИДКІСТЬ
//   Раунд триває, доки кожен живий учасник не походить хоча б раз.
//   Смуги швидкості (speedBand): до 100 — смуга 1, 100–199 — смуга 2, від 200 — смуга 3.
//   Ходів за раунд = смуга учасника − найнижча смуга серед живих учасників + 1 (не більше MAX_TURNS = 3).
//   Усі в одній смузі — кожен ходить 1 раз (навіть якщо хтось удвічі швидший у межах смуги).
//   Ходи розкладені рівномірно: 2 ходи — на ½ і в кінці раунду, 3 — на ⅓, ⅔ і в кінці.
//   В одну мить першим ходить швидший; за рівної швидкості — герой, потім за порядком.
//   Приклад: герой 1 — 200 (3 ходи), герой 2 — 100 (2), ворог 1 — 80 (1), ворог 2 — 100 (2):
//   г1 → г2 → в2 → г1 → г1 → г2 → в2 → в1.
//   Швидкість ворогів — data/enemies.js → enemySpeed: від 45 у світі 1 до 210 у світі 9.
//
// ПОЛЕ БОЮ 15 × 30 (FIELD)
//   Логічно поле завжди 15 рядків (r = 0…14) × 30 стовпців (c = 0…29).
//   На ПК воно показується як 15 × 30 (широке), на телефоні — повернуте, 30 × 15 (високе):
//   це лише показ (game.js), розрахунок бою однаковий.
//   КУТИ (corner 0…3): 0 — верхній лівий, 1 — нижній лівий, 2 — верхній правий, 3 — нижній правий.
//   Щоразу герої з'являються в іншому куті (game.js обирає кут перед боєм), у зоні 3 × 3.
//   ВОРОГИ (placeFoesFree) — у будь-якому місці поля: або кожен у випадковій клітинці («scatter»),
//   або всі купою біля однієї точки («pack»), але не ближче ніж на хід руху до зони героїв
//   (відстань ≥ MOVE_STEPS + 1), не на перешкодах і лише там, звідки можна дійти до героїв.
//   Стара розстановка ворогів у протилежному куті (placeFoes) лишилась запасним варіантом.
//   РОЗСТАНОВКА зберігається ВІДНОСНО зони 3 × 3 (локальні координати): r 0…2, c 0…2,
//   де c 2 — передній ряд (ближче до ворогів), c 0 — задній. fieldPos() переносить її у потрібний кут.
//   Героїв розставляє гравець (game.js → вікно розстановки, save.formation),
//   ворогів — автоматично (placeFoes): ближній бій — у передній стовпець, далекий — глибше.
//   В одній клітинці — лише один учасник.
//   Відстань = більша з різниць по рядках і стовпцях (діагональ теж 1 клітинка).
//   Передні ряди стоять на відстані 25 (START_DISTANCE). Поки суперник далеко, хід «руху»
//   переносить учасника до MOVE_STEPS клітинок за раз (на великому полі бій не затягується).
//
// ПЕРЕШКОДИ (makeObstacles, opts.obstacles): [{ r, c, kind, block }]
//   block: true  — велика перешкода (дерево, скеля, стіна): не пройти й не видно крізь неї;
//   block: false — мала (кущ, каміння): стати не можна, але ціль крізь неї видно.
//   Дальня атака (дальність > 1: лук, заклинання) — лише якщо пряма лінія між клітинками
//   не перетинає великої перешкоди (hasSight). Ближній удар по сусідній клітинці — завжди.
//   Рух — найкоротшим шляхом в обхід перешкод і учасників (moveToward, пошук у ширину)
//   до найближчої клітинки, звідки можна вдарити.
//   Зона героїв 3 × 3 і клітинки довкола неї завжди вільні; від неї можна дійти майже до всього поля
//   (замкнених «кишень» — не більше 15% вільних клітинок, і ворогів у них не ставлять).
//   Дальність дії: ближній бій (меч, кинджал, сокира, посох без заклинання, кулаки) — 1,
//   заклинання з посохом — 2, лук — 3. Вороги: data/enemies.js → range (1 / 2 / 3).
//   Хто не дістає жодного суперника — замість удару робить крок на 1 клітинку до найближчого
//   (на будь-яку вільну сусідню, і по діагоналі; дія з черги не витрачається).
//   Б'ють найближчого суперника серед тих, до кого дістають.
//
// ФОРМУЛИ
//   Шкода = атака × (0.85…1.15) × 100 / (100 + захист цілі)
//   «Іскра» (4 MP, лише з посохом і лише якщо стоїть у черзі) = сила магії × 1.6 проти маг. захисту.
//   Посох без заклинання в черзі б'є фізично.
//   Крит — шкода × 1.5. Блок — половина шкоди. Ухилення — удар не влучає.
//   Берсерк з двома сокирами: звичайний удар — два удари поспіль, кожен 80% атаки своєї сокири
//   (DUAL_MULT); з однією сокирою — 100%. Навички б'ють основною сокирою як завжди.
//   Заморожений ворог (Крижаний спис) пропускає свої ходи і невразливий — його не можна вибрати ціллю.
//   Групові пасивки (skills.js → group: true) діють на всіх героїв у бою.
//   Лікування (kind: "heal") лише коли є поранені: ціль → сам лікар → чекати, поки походять інші герої
//   раунду → пропустити лікування й зробити наступну дію з черги (heroHeal).
//   ПРАВИЛО для майбутнього лікування на кілька ходів (зараз такого немає): кожна частка лікування
//   спрацьовує в той хід, у який мала відбутись дія, — у хід цілі, на якій воно висить, а не на початку раунду.
//
// РУШІЙ І ЛАБІРИНТ (етап 5, Лабіринт_задум.md)
//   createBattle(members, specs, opts) — рушій: { heroes, foes, events, going(), runRound(), finish(), join(i, pos),
//   wake(f, why), sees(A, T), chainOf(H), zoneAt(p), round }. simulatePartyBattle — звичайний бій на ньому.
//   Нові опції (без них бій такий самий, як раніше, — перевірено еталоном журналів):
//     maze      — карта (data/mazes.js / maze.js → makeMaze): перешкоди з її 1 і 2 (вигляд — cover), зони клітинок;
//     heroCells — готові клітинки героїв на полі (замість розстановки в куті);
//     asleep    — true або [..] для ворогів: сплячий не ходить; прокидається вся його зона, коли туди заходить герой
//                 або когось із неї атакують (без карти — лише той, у кого влучили). Дальник (дальність > 1) стріляє
//                 у сплячого, якого бачить, лише коли не дістає жодного неспливого. Перемога — немає живих неспливих;
//     away      — [..] для героїв: поза зоною бою (не ходить і не ціль, але займає клітинку); join(i, pos) — вступає
//                 в бій навіть посеред раунду й отримує решту своїх ходів цього раунду;
//     vision    — обзір: HERO_VISION (3 / 4 / 5 за професією), ENEMY_VISION (за роллю); бачити — у радіусі й крізь 1,
//                 не крізь 2. Лікування — лише союзникам у ланцюжку обзору (хтось когось бачить);
//     afterSlot — функція (api) після кожного ходу раунду (прохід лабіринту — maze.js, етап 6).
//
// Черга дій (save.battleQueue, до 6 — RPG.QUEUE_SIZE): "attack" — удар зброєю, "spell" — «Іскра»,
//   або ID навички (data/skills.js). Якщо навичка недоступна (не та зброя, бракує мани) —
//   звичайний удар.
// ============================================================

(function (RPG) {
  // Технічна межа бою (раундів): коли ніхто нікого не може поранити — поразка, звичайний штраф. До 11.12.2026 було 100 раундів
  // і «Хелла добиває героїв»; це правило прибрано (план бойових механік, пункт 5; рішення користувача) — затяжні бої тепер
  // закінчують лють боса й штраф до лікування (LONG нижче)
  const MAX_ROUNDS = 300;
  const MAX_TURNS = 3;           // найбільше ходів одного учасника (героя чи ворога) за раунд
  const SPELL_COST = 4;          // вага «Іскри»; ціна в мані для героя — як у навичок (data/skills.js → skillMp)
  const SPELL_MULT = 1.6;
  const CRIT_MULT = 1.5;
  const DUAL_MULT = 0.8;         // кожна з двох сокир Берсерка б'є на 80%
  const FREEZE_TURNS = 2;
  const FIELD = { rows: 15, cols: 30, zone: 3 };   // зона кожної сторони — 3 × 3 у куті
  const START_DISTANCE = FIELD.cols - 2 * FIELD.zone + 1;   // між передніми рядами: 25
  const MOVE_STEPS = 4;          // скільки клітинок проходить учасник за один хід руху
  const ROW_ORDER = [1, 0, 2];   // спершу середній рядок, потім краї
  // Обзір (поле-лабіринт): радіус у клітинках; бачити можна крізь малі перешкоди (1), але не крізь стіни (2)
  const HERO_VISION = { warrior: 3, knight: 3, berserker: 3, paladin: 3, shaman: 3, peasant: 3,
                        mage_fire: 4, mage_water: 4, mage_wind: 4, mage_earth: 4, priest: 4,
                        hunter: 5, rogue: 5, monk: 5 };
  const ENEMY_VISION = { melee: 3, tank: 3, caster: 4, healer: 4, ranged: 5, assassin: 5 };
  const visionOf = u => (u.side === "hero" ? HERO_VISION[u.classId] ?? HERO_VISION[RPG.classBase?.(u.classId)] ?? 3   // друга професія — як перша
    : ENEMY_VISION[u.enemy?.role] ?? 3);

  const inField = p => p && p.r >= 0 && p.r < FIELD.rows && p.c >= 0 && p.c < FIELD.cols;
  // Локальні координати зони 3 × 3 (розстановка): r 0…2, c 0…2 (c 2 — передній ряд)
  const inZone = p => p && p.r >= 0 && p.r < FIELD.zone && p.c >= 0 && p.c < FIELD.zone;
  const oppositeCorner = k => 3 - (k & 3);
  // Випадковий кут; якщо передати попередній — новий буде іншим
  function randomCorner(prev = null) {
    const opts = [0, 1, 2, 3].filter(k => k !== prev);
    return opts[Math.floor(Math.random() * opts.length)];
  }
  // Локальна клітинка зони 3 × 3 → клітинка поля для кута corner
  function fieldPos(p, corner = 0) {
    if (!p) return p;
    const bottom = corner & 1, right = corner & 2;
    return {
      r: bottom ? FIELD.rows - FIELD.zone + p.r : p.r,
      c: right ? FIELD.cols - 1 - p.c : p.c
    };
  }
  // Усі клітинки зони кута (для підсвітки на сторінці): [{ r, c, front }]
  function zoneCells(corner = 0) {
    const out = [];
    for (let r = 0; r < FIELD.zone; r++) for (let c = 0; c < FIELD.zone; c++) {
      out.push(Object.assign(fieldPos({ r, c }, corner), { front: c === FIELD.zone - 1 }));
    }
    return out;
  }
  const cellDist = (a, b) => Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c));
  const stepDist = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
  const keyOf = p => p.r + ":" + p.c;

  // Стовпець «за замовчуванням» для героя: ближній бій — передній (c 2), посох і лук — c 1
  function heroPrefCol(ms) {
    const t = RPG.ITEMS[RPG.refId(ms.equipment?.mainHand)]?.weaponType;
    return t === "bow" || t === "staff" ? 1 : 2;
  }

  // ---------- Перешкоди ----------
  // Великі: tree — дерево, rock — скеля, wall — стіна; малі: bush — кущ, stone — каміння
  const OBSTACLE_KINDS = {
    tree: { block: true }, rock: { block: true }, wall: { block: true },
    bush: { block: false }, stone: { block: false }
  };
  // Пряма видимість між клітинками a і b: лінія (Брезенгем) не проходить крізь велику перешкоду.
  // sight — Set ключів "r:c" великих перешкод. Самі a і b не перевіряються.
  function hasSight(a, b, sight) {
    if (!sight || !sight.size) return true;
    let x = a.c, y = a.r;
    const dx = Math.abs(b.c - x), dy = -Math.abs(b.r - y);
    const sx = x < b.c ? 1 : -1, sy = y < b.r ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
      if (x === b.c && y === b.r) return true;
      if (sight.has(y + ":" + x)) return false;
    }
  }
  // Усі клітинки, до яких можна дійти від start (обходячи blocked): Set ключів "r:c"
  function reachableFrom(start, blocked) {
    const seen = new Set(start.map(keyOf)), queue = start.map(p => ({ r: p.r, c: p.c }));
    while (queue.length) {
      const p = queue.shift();
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const q = { r: p.r + dr, c: p.c + dc }, k = keyOf(q);
        if ((dr || dc) && inField(q) && !seen.has(k) && !blocked.has(k)) { seen.add(k); queue.push(q); }
      }
    }
    return seen;
  }
  // Випадкові перешкоди для бою. cover = { block: ["tree", ...], low: ["bush", ...] } — які бувають
  // на локації (game.js → fieldCover); corner — кут героїв. Повертає [{ r, c, kind, block }].
  function makeObstacles(cover = {}, corner = 0) {
    const big = (cover.block || ["tree"]).filter(k => OBSTACLE_KINDS[k]?.block);
    const low = (cover.low || ["bush"]).filter(k => OBSTACLE_KINDS[k] && !OBSTACLE_KINDS[k].block);
    const zones = zoneCells(corner);
    const near = p => zones.some(z => cellDist(z, p) <= 1);   // зона героїв і клітинки довкола — вільні
    const rnd = n => Math.floor(Math.random() * n);
    const pick = arr => arr[rnd(arr.length)];
    for (let attempt = 0; attempt < 30; attempt++) {
      const used = new Map();
      const free = p => inField(p) && !near(p) && !used.has(keyOf(p));
      const put = (p, kind) => used.set(keyOf(p), { r: p.r, c: p.c, kind, block: OBSTACLE_KINDS[kind].block });
      // Великі — купками: стіна — відрізок 3–6 клітинок (іноді з поворотом), дерева й скелі — гурт 2–5
      const groups = big.length ? 5 + rnd(3) : 0;
      for (let g = 0; g < groups; g++) {
        const kind = pick(big);
        let p = { r: rnd(FIELD.rows), c: rnd(FIELD.cols) };
        if (!free(p)) continue;
        put(p, kind);
        if (kind === "wall") {
          let dir = Math.random() < 0.5 ? { r: 0, c: 1 } : { r: 1, c: 0 };
          const len = 3 + rnd(4), turn = Math.random() < 0.35 ? 1 + rnd(len - 1) : -1;
          for (let i = 1; i < len; i++) {
            if (i === turn) dir = dir.r ? { r: 0, c: Math.random() < 0.5 ? 1 : -1 } : { r: Math.random() < 0.5 ? 1 : -1, c: 0 };
            p = { r: p.r + dir.r, c: p.c + dir.c };
            if (!free(p)) break;
            put(p, kind);
          }
        } else {
          const size = 2 + rnd(4);
          for (let i = 1; i < size; i++) {
            const q = { r: p.r + rnd(3) - 1, c: p.c + rnd(3) - 1 };
            if (free(q)) { put(q, kind); p = q; }
          }
        }
      }
      // Малі — поодинці, 8–13 штук
      const smalls = low.length ? 8 + rnd(6) : 0;
      for (let i = 0; i < smalls; i++) {
        const p = { r: rnd(FIELD.rows), c: rnd(FIELD.cols) };
        if (free(p)) put(p, pick(low));
      }
      const list = [...used.values()];
      const blocked = new Set(list.map(keyOf));
      const freeCells = FIELD.rows * FIELD.cols - blocked.size;
      if (reachableFrom(zones, blocked).size >= freeCells * 0.85) return list;
    }
    return [];
  }

  // Розстановка героїв: saved — [{ r, c }] у порядку members (може бути неповна чи з помилками).
  // Повертає ЛОКАЛЬНІ позиції в зоні 3 × 3 без повторів; кому місця не дісталось — ставить автоматично.
  // На поле їх переносить fieldPos(p, corner).
  function placeHeroes(members, saved = []) {
    const used = new Set(), out = [];
    members.forEach((ms, i) => {
      const p = saved[i];
      if (inZone(p) && !used.has(keyOf(p))) {
        out[i] = { r: p.r, c: p.c };
        used.add(keyOf(p));
      }
    });
    members.forEach((ms, i) => {
      if (out[i]) return;
      const pref = heroPrefCol(ms);
      const cols = [pref, ...[2, 1, 0].filter(c => c !== pref)];
      for (const c of cols) {
        const r = ROW_ORDER.find(r => !used.has(r + ":" + c));
        if (r !== undefined) { out[i] = { r, c }; used.add(r + ":" + c); break; }
      }
    });
    return out;
  }

  // Автоматична розстановка ворогів у ЛОКАЛЬНІЙ зоні 3 × 3 (c 2 — передній ряд):
  // дальність 1 — c 2, 2 — c 1, 3 — c 0; якщо стовпець зайнятий — глибше, а тоді ближче до героїв
  function placeFoesLocal(specs) {
    const used = new Set();
    return specs.map(spec => {
      const e = RPG.enemyFromSpec ? RPG.enemyFromSpec(spec) : RPG.getEnemy(spec.id, spec.champion);
      const range = RPG.enemyRange ? RPG.enemyRange(e) : 1;
      const pref = 2 - Math.min(2, Math.max(0, range - 1));
      const cols = [pref, ...[0, 1, 2].filter(c => c < pref).reverse(), ...[0, 1, 2].filter(c => c > pref)];
      for (const c of cols) {
        const r = ROW_ORDER.find(r => !used.has(r + ":" + c));
        if (r !== undefined) { used.add(r + ":" + c); return { r, c }; }
      }
      return { r: 1, c: 0 };
    });
  }
  // Вороги на полі: у куті, протилежному куту героїв (heroCorner) — запасний варіант
  function placeFoes(specs, heroCorner = 0) {
    const k = oppositeCorner(heroCorner);
    return placeFoesLocal(specs).map(p => fieldPos(p, k));
  }

  // Стартові місця ворогів по всьому полю. heroCorner — кут героїв, obstacles — перешкоди бою.
  // spread: "scatter" — кожен у випадковій клітинці, "pack" — купою біля однієї точки;
  //   без нього — навпіл випадково. Обмеження: не ближче MOVE_STEPS + 1 клітинок до зони героїв,
  //   не на перешкоді, по одному в клітинці, лише там, звідки можна дійти до героїв.
  // Повертає [{ r, c }] у порядку specs (масив має поле spread — як їх розставлено).
  function placeFoesFree(specs, heroCorner = 0, obstacles = [], spread = null) {
    const n = specs.length;
    const blocked = new Set((obstacles || []).map(keyOf));
    const heroZone = zoneCells(heroCorner);
    const gap = MOVE_STEPS + 1;
    const ok = [...reachableFrom(heroZone, blocked)]
      .map(k => { const [r, c] = k.split(":").map(Number); return { r, c }; })
      .filter(p => heroZone.every(z => cellDist(z, p) >= gap));
    if (ok.length < n) {
      const out = placeFoes(specs, heroCorner);
      out.spread = "corner";
      return out;
    }
    const mode = spread || (Math.random() < 0.5 ? "pack" : "scatter");
    let out;
    if (mode === "scatter") {
      const pool = ok.slice();
      out = specs.map(() => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    } else {
      // Купа: випадкова точка, а вороги — у найближчих до неї вільних клітинках (з невеликим розкидом)
      const center = ok[Math.floor(Math.random() * ok.length)];
      const ranked = ok.map(p => ({ p, d: cellDist(p, center) + stepDist(p, center) * 0.01 + Math.random() * 0.5 }))
        .sort((a, b) => a.d - b.d);
      out = ranked.slice(0, n).map(x => x.p);
    }
    out = out.map(p => ({ r: p.r, c: p.c }));
    out.spread = mode;
    return out;
  }

  const variance = () => 0.85 + Math.random() * 0.3;   // ±15%
  // Захист: шкода × 100 / (100 + захист), але зменшення — не більше STAT_CAP.defReduce (70%)
  const mitigate = (damage, defense) => damage * Math.max(1 - (RPG.STAT_CAP?.defReduce ?? 100) / 100, 100 / (100 + Math.max(0, defense || 0)));
  // Кидок pct% — псевдовипадковий (core.js → prdRoll, пункт 3 плану): лічильник невдач свій у кожного учасника (U.prd)
  // і для кожного виду кидку (kind): крит — у того, хто б'є; ухилення й блок — у того, кого б'ють; шанси навичок і рун — у власника.
  // Герої в лабіринті тримають лічильники весь прохід (opts.prd, maze.js); вороги — свої в кожному бою
  const roll = (pct, U, kind) => RPG.prdRoll(pct || 0, U ? (U.prd ||= {}) : null, kind);

  // mult — сила криту (герой: critMul; вороги: foeCritMul), уже за мінусом стійкості до криту цілі
  function finishHit(dmg, crit, blocked, mult = CRIT_MULT) {
    if (crit) dmg *= mult;
    if (blocked) dmg *= 0.5;
    return Math.max(1, Math.round(dmg));
  }

  // Сума одного ефекту всіх бафів героя (напр. critDmg)
  const buffSum = (H, k) => { let v = 0; for (const b of Object.values(H.buffs || {})) v += b.effects?.[k] || 0; return v; };
  // Чим б'є герой: сила криту з речей + бафи («Благословення влучності»), не вище межі
  // Стійкість до криту цілі T (план бойових механік, пункт 7; рішення користувача 2026-12-11): сила криту − стійкість у відсотках,
  // не нижче звичайного удару (×1). Ворог — data/enemies.js → ENEMY_CRIT_RES (бос 30, танк і чемпіон 15); герой — речі й артефакти
  // (stats.js → CAP.critRes = 40). Шанс криту й гарантований крит («Крок крізь тінь») не змінюються.
  // CRIT_RES.off — як раніше: без стійкості й без додаткової сили криту навичок (critDmgBonus — компенсація класам криту)
  const CRIT_RES = { off: false };
  const critResOf = T => (CRIT_RES.off || !T ? 0 : (T.side === "hero" ? T.base?.critRes : T.enemy?.stats?.critRes) || 0);
  const withCritRes = (mult, T) => Math.max(1, mult - critResOf(T) / 100);
  // extra — додаткова сила криту навички, % (data/skills.js → critDmgBonus)
  const critMul = (H, T, extra = 0) => withCritRes(Math.min((H.base.critDmg || CRIT_MULT * 100) + buffSum(H, "critDmg") + (CRIT_RES.off ? 0 : extra), RPG.STAT_CAP?.critDmg || 500) / 100, T);
  const foeCritMul = H => withCritRes(CRIT_MULT, H);

  // ---------- Точність проти ухилення (план бойових механік, пункт 1; рішення користувача 2026-12-11) ----------
  // Ухилення цілі зрізається на (точність нападника − 100), але не нижче minDodge (5%); ціль без ухилення так і лишається без нього.
  // Точність героя — stats.js (100 + 0,3 × Спритність + речі), ворога — data/enemies.js (лише власні атрибути за рівнем і роллю; приховані речі точності не дають).
  // maxCut — яку частку ухилення нападник може зрізати: герої — усе (до minDodge), звичайні вороги — половину (enemyCut).
  // Магія не ухиляється, як і раніше. ACC.off = true — як до пункту 1 (для порівнянь у симуляції)
  const ACC = { off: false };
  function effDodge(dodge, accuracy, maxCut = 1) {
    const d = dodge || 0;
    const A = RPG.ACCURACY || { base: 100, minDodge: 5 };
    if (ACC.off || !(d > 0)) return d;
    return Math.max(Math.min(d, A.minDodge), d - Math.max(0, (accuracy ?? A.base) - A.base), d * (1 - maxCut));
  }
  const enemyCut = E => (!AI.assassinOff && (RPG.ACCURACY?.fullCutRoles || []).includes(E.enemy?.role) ? 1 : RPG.ACCURACY?.enemyMaxCut ?? 0.5);

  // ---------- Вибір цілі ворогами за роллю (план бойових механік, пункт 4; рішення користувача 2026-12-11) ----------
  // Кандидати — герої, до яких ворог дістає зараз. Порядок вибору (createBattle → pickTarget):
  //  1) «Провокація» (Лицар, Паладин): вороги ролей tauntRoles (ближні й танки, і боси цих ролей) б'ють того, хто провокує, якщо дістають;
  //  2) попередня ціль — якщо жива, досяжна й обрана менше ніж stickTurns ходів тому (ворог не «бігає» між цілями);
  //  3) бос — героя, що завдав йому найбільше шкоди за бій;
  //  4) за роллю: танк і хілер — найближчий; ближній — найближчий, за рівної відстані — з найменшим HP;
  //     дальній — з найменшою часткою HP; маг — з найменшим магічним захистом (обидва — серед тих, кого бачить і дістає).
  //  5) вбивця (роль assassin: тіньові й кинджальники з 3 світу) — сам, без кандидатів «у досяжності»: лікар, маг чи дальник
  //     (герой з дальністю атаки ≥ 2 або головною роллю «хілер») з найменшим HP; немає таких — будь-хто з найменшим HP.
  //     Іде до нього в обхід переднього ряду (журнал: «крадеться до …»); провокація на вбивць не діє (лише tauntRoles).
  // AI.off = true — як до пункту 4 (усі б'ють найближчого); AI.assassinOff — вбивці як звичайні ближні: для порівнянь у симуляції
  const AI = { off: false, assassinOff: false, stickTurns: 2, tauntRoles: ["melee", "tank"], tauntNear: 2 };

  // ---------- Поведінка героїв (план «Тактика і друга група», етап 1; рішення користувача 2026-12-13) ----------
  // Кожен герой має роль і поведінку з набору бою (character.js → heroTactic; варіанти й пресети — data/classes.js → TACTIC):
  //  • рух: «Уперед» — як раніше; «Тримати стрій» — не далі lineDist клітинок від танка (без танка — від союзника,
  //    що найближче до ворогів), б'є тих, хто підійшов; «Тримати дистанцію» — дальник (дальність ≥ 2) стоїть на відстані
  //    атаки й відступає від ворога поруч (хід без удару, не частіше ніж раз на kiteEvery своїх ходів); ближній бій — як «Стрій»;
  //  • перша ціль серед досяжних: найближчий / з найменшим HP / «небезпечні першими» (хілер, маг, стрілець ворога —
  //    до них «Уперед» і йде, в обхід строю);
  //  • натиск — press і більше ворогів поруч або стільки різних ворогів, що били героя з його минулого ходу:
  //    «Відступити до танка» (хід руху до танка, без танка — до союзника з найбільшим HP; раз на retreatEvery ходів),
  //    «Відповісти» (перша готова в черзі захисна навичка чи удар по площі — поза порядком черги),
  //    «Покликати на допомогу» (до наступного ходу героя танк б'є тих, хто тисне на нього, а хілер лікує його першим).
  // Бій із босом — набір «Боси» (про це рядок у журналі). TACTIC_AI.off = true — усі герої як до етапу 1 (для порівнянь)
  const TACTIC_AI = { off: false, lineDist: 2, press: 3, kiteEvery: 3, retreatEvery: 2 };
  const DANGER = { healer: 3, caster: 2, ranged: 1 };   // «Небезпечні першими»: хто важливіший серед досяжних

  // ---------- Контроль звичайних ворогів (решта етапу 1; рішення користувача 2026-12-11) ----------
  // З 4 світу (Ванагейм) танк після влучного удару оглушує героя, маг — сковує кригою: шанс chance% за атаку, на turns хід,
  // через рятівний кидок героя (оглушення — Витривалість, крига — Дух, обидва — стійкість до контролю з речей).
  // Боси — своїми навичками, не цим. FOE_CC.off = true — як раніше (для порівнянь у симуляції)
  const FOE_CC = { off: false, fromWorld: 4, chance: 15, turns: 1, roles: { tank: "stun", caster: "freeze" } };

  // ---------- Дальники й маги ворогів тримають відстань (решта етапу 1; рішення користувача 2026-12-11) ----------
  // Звичайний ворог ролі ranged / caster з дальністю ≥ 2: якщо на сусідній клітинці герой, відступає до steps клітинок —
  // туди, де поруч немає жодного героя, а хтось із героїв ще досяжний; цього ходу не б'є. Не частіше ніж раз на every своїх ходів.
  // Боси й скуті коренями не відступають. KITE.off = true — як раніше
  const KITE = { off: false, roles: ["ranged", "caster"], every: 3, steps: 2 };   // every: 2 — забагато легшало (замір 11.12.2026)

  // ---------- Рятівний кидок від контролю (план бойових механік, пункт 2; рішення користувача 2026-12-11) ----------
  // Контроль: оглушення (руна Турісаз, навички босів kind: "stun") і корені («Зв'язані кров'ю») — фізичний;
  // заморозка (навички з freeze, руна Іса) — магічний. Шанс = базовий × min(1, 2S / (S + R)):
  //   S — рівень того, хто накладає; R — рівень цілі × ранг (бос ×2, чемпіон ×1,5) × (1 + опір героя);
  //   опір героя — Витривалість (фізичний) чи Дух (магічний) / (20 × рівень героя), не більше 1;
  //   стійкість до контролю з речей (слот броні й щита, до 50%) — ще × (1 − стійкість), для будь-якого контролю.
  // Звичайний ворог свого рівня — базовий шанс, бос — 2/3 базового; герой без опору від боса — як зараз (100%).
  // На босах контроль на 1 хід коротший (мінімум 1). Після контролю — імунітет до будь-якого контролю:
  // ще 1 власний хід (боси — 2). «Липкі кайдани» Короля слайма (світ 1) — навчання: оглушують завжди.
  const CC = { bossRank: 2, champRank: 1.5, attrPerLevel: 20, attrMax: 1, immune: 1, immuneBoss: 2, gearOff: false };
  const unitLevel = U => Math.max(1, (U.side === "hero" ? U.ms?.character?.level : U.enemy?.level) || 1);
  const unitRank = U => (U.side === "hero" ? 1 : U.enemy.boss ? CC.bossRank : U.champion ? CC.champRank : 1);
  const isBoss = U => U.side === "enemy" && !!U.enemy.boss;
  // base — готові характеристики героя (RPG.calcStats): з них стійкість до контролю з речей (ccRes, %, уже з межею)
  function heroCcRes(ms, base) {
    const a = RPG.totalAttrs ? RPG.totalAttrs(ms) : {};
    const lvl = Math.max(1, ms.character?.level || 1);
    const r = v => Math.min(CC.attrMax, Math.max(0, (v || 0) / (CC.attrPerLevel * lvl)));
    return { phys: r(a.vit), mag: r(a.spi), gear: Math.min(1, Math.max(0, (base?.ccRes || 0) / 100)) };
  }
  // Множник шансу: srcLevel — рівень того, хто накладає; рівень цілі × ранг × (1 + опір). Експортується для тестів і підказок
  const ccMult = (srcLevel, targetLevel, rank = 1, res = 0) => {
    const S = Math.max(1, srcLevel || 1), R = Math.max(1, targetLevel || 1) * rank * (1 + Math.max(0, res || 0));
    return Math.min(1, 2 * S / (S + R));
  };
  // Стійкість до контролю з бафів (розвилки «Непорушність», «Полум'яний щит»… — buff.ccRes, частка): діє найсильніша, разом з речами — до 100%
  const buffCcRes = T => { let v = 0; for (const b of Object.values(T.buffs || {})) v = Math.max(v, b.ccRes || 0); return v; };
  const ccFactor = (src, T, magic) => ccMult(unitLevel(src), unitLevel(T), unitRank(T), T.ccRes ? T.ccRes[magic ? "mag" : "phys"] : 0)
    * (1 - Math.min(1, (CC.gearOff ? 0 : T.ccRes?.gear || 0) + buffCcRes(T)));
  // Чи ляже контроль: base — шанс у % (кидок src, вид kind), далі рятівний кидок цілі T.
  // { ok } — ліг; { resisted } — базовий кидок вдався, але ціль встояла (журнал: «опирається»); імунітет — тихо
  // CC.off = true — як до пункту 2 (лише базовий кидок, без імунітету й скорочення на босах): для порівнянь у симуляції
  function ccTry(src, T, base, kind, magic) {
    if (CC.off) return { ok: roll(base, src, kind) };
    if (T.ccImmune > 0 || !roll(base, src, kind)) return { ok: false };
    const f = ccFactor(src, T, magic);
    if (f < 1 && !roll(f * 100, T, magic ? "save:mag" : "save:phys")) return { ok: false, resisted: true };
    if (f < 1 && T.side === "hero" && luckTry(T, (1 - f) * 100)) return { ok: false, resisted: true, lucky: true };   // удача (пункт 9)
    return { ok: true };
  }
  // Контроль ліг: скільки ходів він триває (боси — на 1 менше, мінімум 1) і імунітет після нього
  function ccLand(T, turns) {
    if (CC.off) return turns;
    const d = isBoss(T) ? Math.max(1, turns - 1) : turns;
    T.ccImmune = d + (isBoss(T) ? CC.immuneBoss : CC.immune);
    return d;
  }

  // ---------- Удача (план бойових механік, пункт 9; рішення користувача 2026-12-11) ----------
  // Удача героя — H.base.luck (character.js → calcStats, HERO_LUCK). Перекидань за бій: удача 1+ — 1, 7+ — 2 (RPG.luckRerolls).
  // Перекидається невдале ухилення, лише коли удар убив би героя або це крит (enemyPhysHit), і невдалий рятівний кидок героя
  // проти контролю ворога (ccTry). Перекидання — звичайний кидок того самого шансу (повз лічильник PRD).
  // «Прокляття»: навички, заклинання й удари ворогів зі словом «прокл…» у назві чи дієслові, що влучили, забирають у героя
  // curse удачі до кінця бою (не складається). LUCK_B.off = true — без удачі в бою (для порівнянь у симуляції)
  const LUCK_B = { off: false, curse: 2, curseRe: /прокл/i, tag: "🍀 удача" };
  const luckNow = H => Math.max(0, (H.base?.luck || 0) - (H.cursed ? LUCK_B.curse : 0));
  // Чи врятувала удача: chance — шанс успіху перекидання, %; перекидання витрачається, навіть якщо не вдалося
  function luckTry(H, chance) {
    if (LUCK_B.off || H.side !== "hero" || !(chance > 0)) return false;
    if ((H.luckUsed || 0) >= (RPG.luckRerolls ? RPG.luckRerolls(luckNow(H)) : 0)) return false;
    H.luckUsed = (H.luckUsed || 0) + 1;
    return Math.random() * 100 < chance;
  }
  // Прокляття ворога влучило (name — назва навички чи дієслово): −curse удачі до кінця бою; текст для журналу
  function luckCurse(H, name) {
    if (LUCK_B.off || H.cursed || H.hp <= 0 || !(H.base?.luck > 0) || !LUCK_B.curseRe.test(name || "")) return "";
    H.cursed = true;
    return `, прокляття забирає в ${H.name} удачу (−${LUCK_B.curse})`;
  }

  // Контроль звичайного ворога (FOE_CC вище) після його атаки ev по героєві H: дописує в журнал, ставить H.stun
  function foeCc(E, H, ev) {
    const kind = FOE_CC.roles[E.enemy.role];
    if (FOE_CC.off || !kind || E.enemy.boss || ev.sound === "miss" || H.hp <= 0 || H.stun > 0) return ev;
    if ((RPG.enemyWorld?.[E.id] ?? 0) + 1 < FOE_CC.fromWorld) return ev;
    const magic = kind === "freeze", f = H.g === "f";
    const c = ccTry(E, H, FOE_CC.chance, magic ? "foe:freeze" : "foe:stun", magic);
    if (c.ok) {
      H.stun = ccLand(H, FOE_CC.turns);
      H.stunText = magic ? (f ? "скута кригою" : "скутий кригою") : (f ? "оглушена" : "оглушений");
      ev.text += `, ${H.name} ${H.stunText} ${magic ? "й" : "і"} пропустить хід`;
    } else if (c.resisted) ev.text += `, але ${H.name} опирається ${magic ? "кризі" : "оглушенню"}${c.lucky ? ` — ${LUCK_B.tag}!` : ""}`;
    return ev;
  }

  function heroWeapon(save) {
    const ref = save.equipment.mainHand;
    const item = RPG.ITEMS[RPG.refId(ref)];
    if (!item) return { name: "кулаками", type: null };
    return { name: item.name, type: item.weaponType || null };
  }

  // ---------- Учасники ----------
  function makeHero(ms) {
    // Черга: коло з рядків «Завжди» (як до етапу 2) і рядки з умовами (character.js → queuePlan; battle.js → pickRule)
    const plan = RPG.queuePlan ? RPG.queuePlan(ms) : { circle: (ms.battleQueue || []).filter(Boolean).slice(0, RPG.QUEUE_SIZE || 6), rules: [] };
    const queue = plan.circle;
    if (!queue.length) queue.push("attack");
    const base = RPG.calcStats(ms);
    return {
      side: "hero", ms, name: ms.character.name, classId: ms.character.classId,
      g: RPG.heroGender ? RPG.heroGender(ms) : "m",      // стать — для тексту журналу бою
      base, weapon: heroWeapon(ms),
      speedCap: RPG.speedCap ? RPG.speedCap(ms) : RPG.STAT_CAP.speed,   // межа швидкості: 250 / 350 / 450 (character.js)
      skillLevels: { ...(ms.character.skills || {}) }, queue, qi: 0,
      rules: plan.rules,                                   // рядки з умовами: [{ action, when, slot }] згори вниз
      heroSk: heroSkills(ms, [...queue, ...plan.rules.map(r => r.action)]),   // навички черги: з розвилками (пункт 15) і ціною мани цього героя
      spellMp: RPG.skillMp ? RPG.skillMp(ms, { mp: SPELL_COST }) : SPELL_COST,   // ціна «Іскри» для цього героя
      sxp: {},                                             // досвід навичок за цей бій: id → очки (пункт 16)
      hp: Math.floor(ms.character.hp), mp: Math.floor(ms.character.mp), buffs: {}, stun: 0,
      turnNo: 0, cdUntil: {},                              // перезарядка навичок: id → з якого ходу героя знову доступна
      roundNo: 0, cdRound: {},                             // перезарядка в раундах (cdRounds): id → з якого раунду бою знову доступна
      martyrUsed: !!ms.martyrUsed,                         // «Мученицький вінець» уже спрацював у цьому проході лабіринту (maze.js)
      dual: dualOf(ms),
      lifesteal: (RPG.godsOrb ? (RPG.godsOrb(ms)?.lifestealPct || 0) : 0) + (runeB(ms).lifesteal || 0)   // Сфера Богів + руна Треба
        + (RPG.perunLifesteal ? RPG.perunLifesteal(ms) : 0),                                             // + Благословіння Перуна
      rb: runeB(ms),                                     // бойові ефекти рун (data/runes.js → runeTotals().battle)
      weaponEl: weaponElementOf(ms),                     // стихія зброї (ref.el) — для фізичних ударів і «Іскри»
      resist: heroResists(ms),                           // опір стихіям у % (броня й щит зі стихією) — захист від ударів ворогів стихій
      ccRes: heroCcRes(ms, base),                        // опір контролю: Витривалість, Дух і стійкість з речей (рятівний кидок, пункт 2)
      pos: { r: 1, c: 2 }
    };
  }
  // Навички черги героя для бою: з обраними розвилками (data/skills.js → FORKS, пункт 15) і ціною мани для цього героя
  // (data/skills.js → skillMp: вага навички × запас професії на рівні героя; огляд мани 2026-12-13)
  function heroSkills(ms, queue) {
    const forks = RPG.heroForks ? RPG.heroForks(ms) : {}, out = {};
    for (const id of queue) {
      const sk = forks[id] || RPG.SKILLS?.[id];
      if (sk && sk.kind !== "passive") out[id] = RPG.skillMp ? { ...sk, mp: RPG.skillMp(ms, sk) } : sk;
    }
    return out;
  }
  const runeB = ms => (RPG.runeTotals ? RPG.runeTotals(ms).battle : {});
  // ---------- Стихії (data/enemies.js → ELEMENTS, elementMult; рішення користувача 2026-12-09, етап 1 — бій) ----------
  // Удар героя: навичка зі стихією (школа магії, світло Жреця й Паладина, темрява Шамана) — її стихія, інакше — стихія зброї.
  // Множник — по стихії цілі (стихія локації ворога). Шкода з часом: підпал — вогонь, кровотеча — темрява (рахується при накладенні),
  // отрута — без стихії. Удари ворогів по героях — без змін, доки броня не отримає стихій (етап 2).
  const weaponElementOf = ms => { const ref = ms.equipment?.mainHand; const el = ref && typeof ref === "object" ? ref.el : null; return RPG.ELEMENTS?.[el] ? el : null; };
  const elemMul = (att, E) => (att && RPG.elementVsFoe ? RPG.elementVsFoe(att, E.element) : 1);   // таблиця × опір ворога
  const elemNote = (att, m) => { const p = Math.round(Math.abs(m - 1) * 100); return !p || !att || !RPG.ELEMENTS?.[att] ? "" : ` (${RPG.ELEMENTS[att].name.toLowerCase()} ${m > 1 ? "+" : "−"}${p}%)`; };
  const skillEl = (H, sk) => (RPG.skillElementOf ? RPG.skillElementOf(sk) : null) || H.weaponEl || null;
  // Опір героя стихіям (data/enemies.js → ELEMENT_RES): старт −50% кожній; кожна річ броні (голова, тулуб, ноги, руки, взуття)
  // і щит у лівій руці зі стихією X — +50% до опору X; межа +200%. Повертає { стихія: опір у % } для всіх стихій
  const ARMOR_EL_SLOTS = ["head", "chest", "legs", "hands", "feet"];
  function heroResists(ms) {
    const RES = RPG.ELEMENT_RES || { start: -50, perPiece: 50, max: 200 };
    const out = {};
    for (const el of Object.keys(RPG.ELEMENTS || {})) out[el] = RES.start;
    const eq = ms.equipment || {};
    const worn = ARMOR_EL_SLOTS.map(sl => eq[sl]).filter(Boolean);
    if (eq.offHand && RPG.ITEMS[RPG.refId(eq.offHand)]?.type === "shield") worn.push(eq.offHand);
    for (const r of worn) { const el = r && typeof r === "object" ? r.el : null; if (el in out) out[el] = Math.min(RES.max, out[el] + RES.perPiece); }
    return out;
  }
  // Удар ворога стихії E.element по героєві: лише опір героя цій стихії (таблиця стихій тут не діє); ворог без стихії — 1
  function heroElemTake(H, E) {
    if (!E.element || !RPG.resistMult || !H.resist) return 1;
    return RPG.resistMult(H.resist[E.element] ?? -50);
  }
  // ---------- Руни в бою ----------
  // Після влучання героя: оглушення (Турісаз), підпал (Кеназ), прокляття (Чорнобог). Повертає текст для журналу
  function runeOnHit(H, E, dmg) {
    const rb = H.rb || {};
    let t = "";
    if (dmg <= 0 || E.hp <= 0) return t;
    if (rb.stun && !E.stunned) {
      const c = ccTry(H, E, rb.stun, "rune:stun", false);
      if (c.ok) { E.stunned = ccLand(E, 1); t += `, «${E.name}» оглушений (Турісаз)`; }
      else if (c.resisted) t += `, «${E.name}» опирається оглушенню (Турісаз)`;
    }
    if (rb.burn) {
      const burn = Math.max(1, Math.round(heroNow(H).attack * rb.burn / 100 * elemMul("fire", E)));
      const fresh = !E.dot || E.dot.turns <= 0;
      if (fresh || E.dot.dmg * E.dot.turns < burn * 3) { E.dot = { dmg: burn, turns: 3 }; if (fresh) t += `, підпал ${burn} × 3 ходи (Кеназ)`; }
    }
    if (rb.curse && !(E.curse > 0) && roll(rb.curse, H, "rune:curse")) { E.curse = 3; t += `, прокляття: захист −${CURSE_PCT}% на 3 ходи (Чорнобог)`; }
    return t;
  }
  // Множник шкоди героя по ворогу: по чемпіонах і босах (руна Сила)
  const runeEliteMult = (H, E) => (H.rb?.elite && (E.champion || E.enemy.boss) ? 1 + H.rb.elite / 100 : 1);
  // Захист ворога з урахуванням пробиття (Хагалаз)
  const penDef = (H, E) => enemyDefense(E) * (1 - (H.rb?.pen || 0) / 100);

  // ---------- Загрози ворогів у «Тактику» (план «Тактика і друга група», етап 3; рішення користувача 2026-12-13) ----------
  // Перелік і підказки — data/enemies.js → THREATS, у кого яка — enemyThreats. Діють лише в «Тактику» (opts.difficulty.key)
  //   або з opts.threats === true. Відповідь — самою механікою бою, а не перевіркою ролей у групі:
  //   armor — фізична шкода героя ×armor, поки броню не розколото (E.defDown > 0: «Розколоти броню», «Пробивна стріла»…);
  //   ward — магічна шкода ×ward; mender — кожен every-й хід піднімає полеглого (revive) чи лікує (heal; боса — bossHeal);
  //   horde — по HORDE.per приспішників у зоні лабіринту (hordeSpecs); crush — кожен every-й хід удар ×mult,
  //   «Провокація» забирає його від будь-якого ворога; venom — удари отруюють: turns раундів по pct% HP (не добиває),
  //   лікування героя −healCut%, знімає «Очищення»; aura — кожен every-й хід (at-й, 2-й, 5-й…) хвиля стихії по всіх героях:
  //   mult × сила ворога проти магічного захисту й опору стихії, не добиває, ходу не забирає; ambush — вбивця, що стрибає
  //   до заднього ряду й б'є його ×mult; танк чи вбивця не далі guard клітинок від цілі перехоплює удар.
  // off — без загроз (порівняння в tools/balance.js); only — лише ця загроза; force — ця загроза в кожного ворога
  const THREAT_AI = { off: false, only: null, force: null, armor: 0.5, ward: 0.5,
    mender: { every: 3, revive: 0.3, heal: 0.15, bossHeal: 0.06 }, crush: { every: 4, mult: 3 },
    venom: { turns: 3, pct: 8, healCut: 60, guard: 3 }, aura: { every: 3, at: 2, mult: 0.7 }, ambush: { mult: 1.5, guard: 2 } };
  // Підсилення після замірів (рішення користувача 2026-12-13, три кола): удар ×2,5 → ×3, аура ×0,5 → ×0,7;
  // отрута 4% → 8%, лікування отруєного −40% → −60%, після «Очищення» venom.guard (3) раундів не чіпляється;
  // цілитель піднімає / лікує поза своїм ходом (на додачу до удару), себе й інших цілителів — ні;
  // удар із засідки перехоплює будь-який герой ближнього бою поруч
  // Загрози ворога id (масив) з урахуванням only / force; «Стихійна аура» — лише зі стихією el
  function threatList(id, el) {
    let list = THREAT_AI.force ? [THREAT_AI.force] : (RPG.enemyThreats ? RPG.enemyThreats(id) : []);
    if (THREAT_AI.only) list = list.filter(t => t === THREAT_AI.only);
    return list.filter(t => t !== "aura" || el);
  }
  // Чи діють загрози: режим «Тактик» (diff — character.js → difficultyOf) або force (opts.threats) — true / false
  const threatsOn = (diff, force) => !THREAT_AI.off && (force ?? diff?.key === "tactic");
  // «Важка броня» і «Магічний щит»: частка шкоди героя по ворогу E (magic — магічна дія) і позначка для журналу
  function guardMul(E, magic) {
    const t = E.threats;
    if (!t) return 1;
    if (magic) return t.has("ward") ? THREAT_AI.ward : 1;
    return t.has("armor") && !(E.defDown > 0) ? THREAT_AI.armor : 1;
  }
  function guardTag(E, magic) {
    const m = guardMul(E, magic);
    return m < 1 ? ` (${magic ? "магічний бар'єр" : "важка броня"} −${Math.round((1 - m) * 100)}%)` : "";
  }
  // Отрута «Отрути й прокляття» на герої T: лікування слабше на cut%
  const venomMul = T => (T.venom?.turns > 0 ? 1 - T.venom.cut / 100 : 1);
  // «Натовп»: до ворогів зони specs — по HORDE.per приспішників за кожного ворога з цією загрозою (усього не більше HORDE.max).
  //   Приспішник звичайного ворога — його слабка копія (monstergear.js → enemyFromSpec), боса данжу — як його супровід
  //   (або перший ворог пулу данжу). diff, force — як у threatsOn. Повертає новий масив (нічого не додано — той самий)
  function hordeSpecs(specs, diff, force) {
    const HD = RPG.HORDE;
    if (!HD || !threatsOn(diff, force) || !Array.isArray(specs)) return specs;
    const out = specs.slice();
    for (const s of specs) {
      if (out.length >= HD.max) break;
      if (s.minion || !threatList(s.id, true).includes("horde")) continue;
      const boss = !!RPG.ENEMIES[s.id]?.boss;
      const escort = boss ? specs.find(x => !x.minion && !RPG.ENEMIES[x.id]?.boss) : null;
      const id = boss ? (escort?.id || (RPG.DUNGEONS?.[RPG.BOSS_DUNGEON?.[s.id]]?.pool || [])[0]) : s.id;
      if (!id) continue;
      for (let k = 0; k < HD.per && out.length < HD.max; k++) {
        const m = { ...(boss ? escort || {} : s), id, champion: false, minion: true };
        delete m.leader; delete m.gear;
        out.push(m);
      }
    }
    return out.length > specs.length ? out : specs;
  }
  // Додаткова вогняна шкода від атаки (Крада) — магічна, проти магічного захисту
  function runeFire(H, E) {
    const pct = H.rb?.fire;
    if (!pct || E.hp <= 0) return 0;
    const f = Math.max(1, Math.round(mitigate(heroNow(H).attack * pct / 100 * elemMul("fire", E) * guardMul(E, true), enemyMagDef(E) * 0.5)));
    E.hp = Math.max(0, E.hp - f);
    return f;
  }
  // Удар ворога по герою: менше шкоди від нежиті (Велес). Повертає змінену шкоду
  const runeUndead = (H, E, dmg) => (E.undead && H.rb?.undeadRes ? Math.round(dmg * (1 - H.rb.undeadRes / 100)) : dmg);
  // Після удару ворога: шипи (Чур) і заморожування нападника (Іса). Повертає текст
  function runeOnStruck(H, E, dmg) {
    const rb = H.rb || {};
    let t = "";
    if (dmg > 0 && rb.thorns && E.hp > 0) {
      const back = Math.max(1, Math.round(dmg * rb.thorns / 100));
      E.hp = Math.max(0, E.hp - back);
      t += `, шипи б'ють у відповідь: ${back} (Чур)`;
    }
    if (rb.freeze && E.hp > 0 && !(E.frozen > 0)) {
      const c = ccTry(H, E, rb.freeze, "rune:freeze", true);
      if (c.ok) { E.frozen = ccLand(E, 1); t += `, «${E.name}» скутий кригою (Іса)`; }
      else if (c.resisted) t += `, «${E.name}» опирається кризі (Іса)`;
    }
    return t;
  }
  // Вампіризм: частка завданої шкоди лікує героя. Повертає, скільки HP відновлено
  function leech(H, dmg) {
    if (!H.lifesteal || H.hp <= 0 || dmg <= 0) return 0;
    const before = H.hp;
    H.hp = Math.min(H.base.hp, H.hp + Math.round(dmg * H.lifesteal / 100 * healNow));   // затяжний бій (LONG) — слабше
    return H.hp - before;
  }
  const leechTxt = n => (n ? `, вампіризм +${n} HP` : "");
  // Друга сокира Берсерка: { name, delta } — на скільки атака другої сокири відрізняється від першої
  function dualOf(ms) {
    const d = RPG.dualWieldInfo ? RPG.dualWieldInfo(ms) : null;
    return d ? { name: d.name, delta: d.offAtk - d.mainAtk } : null;
  }

  // Групові пасивки: бонус героя з group: true отримують і всі інші герої (свій — уже в calcStats).
  // Однакова пасивка від кількох героїв не складається — береться найвищий рівень.
  function applyGroupPassives(heroes) {
    const best = {};   // skillId → { lvl, from }
    for (const H of heroes) {
      for (const [id, lvl] of Object.entries(H.skillLevels)) {
        const sk = RPG.SKILLS?.[id];
        if (!sk?.group || sk.kind !== "passive" || lvl < 1) continue;
        if (!best[id] || best[id].lvl < lvl) best[id] = { lvl, from: H };
      }
    }
    const PCT = { hpPct: "hp", mpPct: "mp", attackPct: "attack", magicPct: "magic",
                  defensePct: "defense", magicDefensePct: "magicDefense", speedPct: "speed" };
    for (const [id, { lvl, from }] of Object.entries(best)) {
      for (const H of heroes) {
        if (H === from || (H.skillLevels[id] || 0) >= lvl) continue;   // свій бонус уже врахований
        const own = H.skillLevels[id] || 0;
        for (const [k, pair] of Object.entries(RPG.SKILLS[id].effects)) {
          const v = RPG.skillValue(pair, lvl) - (own ? RPG.skillValue(pair, own) : 0);
          if (PCT[k]) H.base[PCT[k]] *= 1 + v / 100;
          else H.base[k] = (H.base[k] || 0) + v;
        }
      }
    }
  }

  // Режим складності (character.js → DIFFICULTY): здоров'я ×hp, атака й магія ×attack, точність +acc (пункти).
  // enemyWithDifficulty — новий об'єкт ворога (для показу на екрані теж: page-game.js), applyDifficulty — ворог у бою
  function enemyWithDifficulty(enemy, D) {
    const hp = D?.hp ?? 1, atk = D?.attack ?? 1, acc = D?.acc || 0;
    if (!enemy || (hp === 1 && atk === 1 && !acc)) return enemy;
    const s = { ...enemy.stats };
    s.hp = Math.max(1, Math.round(s.hp * hp));
    if (s.attack) s.attack = Math.max(1, Math.round(s.attack * atk));
    if (s.magic) s.magic = Math.max(1, Math.round(s.magic * atk));
    if (acc) s.accuracy = (s.accuracy ?? RPG.ACCURACY?.base ?? 100) + acc;
    return { ...enemy, stats: s };
  }
  function applyDifficulty(f, D) {
    const e = enemyWithDifficulty(f.enemy, D);
    if (e === f.enemy) return;
    f.enemy = e;
    f.hp = e.stats.hp;
  }
  function makeEnemy(spec, label) {
    let base = RPG.enemyFromSpec ? RPG.enemyFromSpec(spec) : RPG.getEnemy(spec.id, spec.champion);
    if (spec.hpMult) base = { ...base, stats: { ...base.stats, hp: Math.max(1, Math.round(base.stats.hp * spec.hpMult)) } };   // commissions.js → commFoeMods
    const enemy = label ? { ...base, name: label } : base;
    return {
      side: "enemy", id: spec.id, champion: !!(spec.champion && !base.noChampion), enemy, name: enemy.name,
      ...(spec.minion ? { minion: true } : {}),                // приспішник «Натовпу» (hordeSpecs): без загроз, досвіду й здобичі
      hp: enemy.stats.hp, mp: enemy.stats.mp || 0, turn: 0,
      dot: null, defDown: 0, atkDown: { pct: 0, turns: 0 }, frozen: 0,
      bleed: null, rooted: 0, magDown: { pct: 0, turns: 0 },   // прокляття Шамана потойбіччя
      vstacks: [],                                             // стаки отрути Отруйника (data/skills.js → VENOM): [{ turns, mul, weaken, healCut }]
      undead: !!enemy.undead,
      element: spec.element !== undefined ? spec.element : (RPG.enemyElement ? RPG.enemyElement(spec.id) : null),   // стихія (етап 1)
      range: RPG.enemyRange ? RPG.enemyRange(enemy) : 1,
      move: RPG.enemyMove ? RPG.enemyMove(enemy) : null,
      pos: { r: 1, c: 5 }
    };
  }

  // Характеристики героя з урахуванням бафів
  function heroNow(H) {
    const h = { ...H.base };
    const sum = {};
    for (const b of Object.values(H.buffs)) {
      for (const [k, v] of Object.entries(b.effects)) sum[k] = (sum[k] || 0) + v;
    }
    if (sum.attackPct) h.attack *= 1 + sum.attackPct / 100;
    if (sum.magicPct) h.magic *= 1 + sum.magicPct / 100;
    if (sum.defensePct) h.defense *= 1 + sum.defensePct / 100;
    if (sum.magicDefensePct) h.magicDefense *= 1 + sum.magicDefensePct / 100;
    if (sum.crit) h.crit = Math.min(h.crit + sum.crit, RPG.STAT_CAP.crit);
    if (sum.dodge) h.dodge = Math.min((h.dodge || 0) + sum.dodge, RPG.STAT_CAP.dodge);
    if (sum.speedPct) h.speed = Math.min(h.speed * (1 + sum.speedPct / 100), H.speedCap || RPG.STAT_CAP.speed);
    return h;
  }

  const speedOf = u => Math.max(0.5, u.side === "hero" ? heroNow(u).speed : (u.enemy.stats.speed || 1));
  const dist = (A, B) => cellDist(A.pos, B.pos);
  const CURSE_PCT = 10;
  const enemyDefense = E => E.enemy.stats.defense * (1 - Math.min(90, E.defDown + (E.curse > 0 ? CURSE_PCT : 0) + weakenOf(E)) / 100);
  const enemyMagDef = E => (E.enemy.stats.magicDefense ?? Math.floor(E.enemy.stats.defense / 2)) *
    (E.magDown?.turns > 0 ? 1 - E.magDown.pct / 100 : 1);                    // «Зелене полум'я»

  // Пасивки Шамана потойбіччя: «Сила прощених» (менше магічної шкоди) і «Сила крові» (менше будь-якої
  // шкоди — на % втраченого здоров'я, до межі). Повертає шкоду після зменшення
  function heroTakes(H, dmg, magic) {
    let mult = 1;
    for (const [id, lvl] of Object.entries(H.skillLevels)) {
      const sk = RPG.SKILLS?.[id];
      if (!sk || sk.kind !== "passive" || lvl < 1) continue;
      if (magic && sk.magicResist) mult *= 1 - RPG.skillValue(sk.magicResist, lvl) / 100;
      if (sk.bloodPower) {
        const lost = Math.max(0, 1 - H.hp / Math.max(1, H.base.hp)) * 100;
        mult *= 1 - Math.min(sk.bloodPower, lost) / 100;
      }
    }
    if (H.dmgCut) mult *= 1 - H.dmgCut / 100;          // «Покров» Єпископа — уся група, після захисту
    return mult < 1 ? Math.max(1, Math.round(dmg * mult)) : dmg;
  }
  const atkDownOf = E => (E.atkDown.turns > 0 ? E.atkDown.pct : 0);

  // ---------- Фази боса, реакції, лють і затяжний бій (план бойових механік, пункт 5; рішення користувача 2026-12-11) ----------
  // Фази: на порогах HP (data/enemies.js → bossPhases: боси брам світів і остання форма Хелли — 75/50/25%, решта — 50%,
  //   навчальний Король слайм — без фаз) бос отримує +15% атаки й магії за кожен перехід, а з першого переходу його навички
  //   йдуть кожен 2-й власний хід замість 3-го.
  // Реакції — лише боси, поза чергою, не більше 1 за раунд; бос, що спить, оглушений чи скутий, не реагує:
  //   кругова атака — після ходу героя поруч із босом 3+ героїв: удар по всіх сусідах ×0,6 атаки;
  //   помста — загинув союзник боса: +20% атаки на 2 власні ходи.
  // Лють (лише боси): з 15-го раунду +10% атаки й магії, ще +10% на 30, 45, 60, 75 і 90 раунді (до +60%).
  // BOSS.off — як раніше (без фаз, реакцій і люті)
  const BOSS = { off: false, phasePct: 15, every: 3, phaseEvery: 2, sweep: { near: 3, mult: 0.6 }, revenge: { pct: 20, turns: 2 },
                 enrage: { from: 15, every: 15, step: 10, max: 60 } };
  // Затяжний бій — у кожному бою, для всіх (герої, вороги, боси): з 40-го раунду лікування −25%, з 50-го −50%, з 80-го −100%.
  //   «Лікування» — усе відновлення HP: навички й бафи лікування, «Ангел-хранитель», «Кара й милість», лікування хілерів і босів,
  //   вампіризм, відновлення HP за раунд. Мана — без змін.
  //   З 80-го раунду відродження неможливе: оберіг «Відродження», «Мученицький вінець» (і виклик чи відродження ворогів,
  //   якщо колись з'являться — перевіряти reviveBanned). LONG.off — як раніше
  const LONG = { off: false, healCut: [[80, 100], [50, 50], [40, 25]], noReviveFrom: 80 };
  const healCutAt = r => (LONG.off ? 0 : LONG.healCut.find(([from]) => r >= from)?.[1] || 0);
  let healNow = 1;                 // множник лікування поточного раунду (ставить runRound; бої йдуть по одному, синхронно)
  const bossPct = (E, magic) => (BOSS.off || !E.enemy.boss ? 0
    : (E.phase || 0) * BOSS.phasePct + (E.enrage || 0) + (!magic && E.turn <= (E.revengeTill || 0) ? BOSS.revenge.pct : 0));
  // Множник шкоди ворога: послаблення атаки (Крижаний спис…), «Розкладання» Отруйника, поки ворог отруєний, і сила боса
  // (фази, лють, помста — bossPct; magic — магічна шкода, на неї помста не діє)
  const foeDmgMul = (E, magic = false) => (1 - atkDownOf(E) / 100) * (1 - weakenOf(E) / 100) * (1 + bossPct(E, magic) / 100);

  // ---------- Друга професія Розбійника (data/skills.js: venom, venomPct, weaken, execute, blink, onKill) ----------
  // Найсильніша пасивка героя з полем field: { v, sk } (рівень навички вже враховано)
  function heroPassive(H, field) {
    let v = 0, sk = null;
    for (const [id, lvl] of Object.entries(H.skillLevels || {})) {
      const s = RPG.SKILLS?.[id];
      if (s?.kind === "passive" && s[field] && lvl >= 1 && RPG.skillValue(s[field], lvl) > v) { v = RPG.skillValue(s[field], lvl); sk = s; }
    }
    return { v, sk };
  }
  // «Чаша Сігюн»: отрути героя сильніші на %
  const poisonMul = H => 1 + heroPassive(H, "venomPct").v / 100;
  // Що отрута героя несе на ворога: «Розкладання» (weaken, %) і гірше лікування від «Чаші Сігюн» (healCut, %)
  function poisonTags(H) {
    const ch = heroPassive(H, "venomPct");
    return { weaken: heroPassive(H, "weaken").v, healCut: ch.v ? ch.sk.healCut || 0 : 0 };
  }
  // Діючі отрути ворога (стаки отрути й отруйний dot): найсильніші weaken / healCut
  function poisonOf(E) {
    let weaken = 0, healCut = 0, on = false;
    for (const p of [...(E.vstacks || []), ...(E.dot?.poison ? [E.dot] : [])]) {
      if (!(p.turns > 0)) continue;
      on = true;
      weaken = Math.max(weaken, p.weaken || 0);
      healCut = Math.max(healCut, p.healCut || 0);
    }
    return { on, weaken, healCut };
  }
  const weakenOf = E => poisonOf(E).weaken;
  const healMulOf = E => 1 - poisonOf(E).healCut / 100;          // лікування й відновлення ворога під «Чашею Сігюн»
  // Крит: «Крок крізь тінь» робить наступний удар героя точно критичним (прапорець знімає перше влучання)
  const critRoll = (H, chance) => { if (H.sureCrit) { H.sureCrit = false; return true; } return roll(chance, H, "crit"); };

  // ---------- Дії героя ----------
  // Дія рядка черги, якщо вона готова: { type: "skill" | "spell" | "attack", id?, sk?, lvl? }; null — навичка не готова
  // (не вивчена, не та зброя, бракує мани, перезарядка) чи «Іскра» без посоха / мани
  function actionOf(H, action) {
    if (action === "attack") return { type: "attack" };
    const sk = H.heroSk?.[action] || RPG.SKILLS?.[action];   // з розвилками героя (пункт 15) і його ціною мани
    if (sk) {
      const lvl = H.skillLevels[action] || 0;
      const weaponOk = RPG.skillWeaponOk ? RPG.skillWeaponOk(sk, H.weapon.type) : sk.weapon === H.weapon.type;
      const ready = (H.cdUntil?.[action] || 0) <= H.turnNo &&        // не на перезарядці (у ходах героя
        (H.cdRound?.[action] || 0) <= (H.roundNo || 0);              //  і в раундах бою — cdRounds)
      if (lvl >= 1 && sk.kind !== "passive" && weaponOk && H.weapon.type && H.mp >= sk.mp && ready) {
        return { type: "skill", id: action, sk, lvl };
      }
    }
    if (action === "spell" && H.weapon.type === "staff" && H.mp >= (H.spellMp ?? SPELL_COST)) return { type: "spell" };
    return null;
  }
  // Що герой робить зараз за колом черги (місце at): неготова дія — звичайний удар
  function resolveAction(H, at = H.qi) {
    return actionOf(H, H.queue[at % H.queue.length]) || { type: "attack" };
  }

  function rangeOf(act, H) {
    const range = RPG.actionRange || ((t, m) => (t === "bow" ? 3 : m && t === "staff" ? 2 : 1));
    if (act.type === "spell") return range("staff", true);
    if (act.type === "skill") return act.sk.range || range(H.weapon.type, act.sk.magic);
    return range(H.weapon.type, false);
  }

  // Монстр-хілер: лікує pct макс. HP найпораненішого монстра (якщо в того менше below HP), коштує mpPct своєї мани
  const ENEMY_HEAL = { pct: 0.10, below: 0.9, mpPct: 0.15 };

  // «Сила навичок, %» (речі, руна Манназ): однаково посилює фізичні навички (від Атаки),
  // магічні (від Сили магії) і лікування. Звичайний удар і простий удар посохом — без неї.
  const skillMul = H => 1 + Math.max(0, H.base?.skillPct || 0) / 100;

  // Один удар навички по ворогу E. Повертає рядок шкоди ("123 (крит)" / "промах")
  function skillHit(H, E, sk, lvl, scale = 1) {
    const h = heroNow(H);
    const es = E.enemy.stats;
    if (!sk.magic && roll(effDodge(es.dodge, h.accuracy), E, "dodge")) return { text: "промах", crit: false };
    let mult = RPG.skillValue(sk.mult, lvl) * (sk.powMul || 1) * scale;   // розвилки: сила (powMul) і удар по сусіду (scale)
    if (sk.vsDefDown && E.defDown > 0) mult *= sk.vsDefDown;
    if (sk.vsUndead && E.undead) mult *= 1 + sk.vsUndead / 100;
    const exec = !!sk.execute && E.hp < E.enemy.stats.hp * sk.execute.below / 100;   // «Удар у серце»: добивання
    if (exec) mult *= sk.execute.mult;
    const crit = critRoll(H, h.crit + RPG.skillValue(sk.critBonus, lvl));
    const blocked = roll(sk.magic ? es.blockMag : es.blockPhys, E, sk.magic ? "blockMag" : "block");
    const el = skillEl(H, sk), em = elemMul(el, E);
    const raw = (sk.magic ? h.magic : h.attack) * mult * skillMul(H) * variance() * runeEliteMult(H, E) * em * guardMul(E, !!sk.magic);
    const dmg = finishHit(mitigate(raw, sk.magic ? enemyMagDef(E) : penDef(H, E)), crit, blocked, critMul(H, E, RPG.skillValue(sk.critDmgBonus, lvl)));
    E.hp = Math.max(0, E.hp - dmg);
    const lh = leech(H, dmg);
    const rt = sk.magic ? "" : runeOnHit(H, E, dmg);
    return { text: dmg + (crit ? " (крит)" : "") + (exec ? ` (добивання ×${sk.execute.mult})` : "") + (lh ? ` (+${lh} HP)` : "") + rt, crit, dmg, note: elemNote(el, em) + guardTag(E, !!sk.magic) };   // поправки — раз на рядок (skillAttack → notes)
  }

  // Атакувальна навичка. pool — вороги поруч (для spread / splash), уже без заморожених;
  // chained — сусіди цілі для розвилки «+1 ворог поруч» (sk.chain: pct% шкоди, hits ударів)
  function skillAttack(H, E, sk, lvl, pool = [E], chained = []) {
    const hits = sk.hits || 1;
    const log = new Map();          // ворог → рядки шкоди
    const got = new Map();          // ворог → завдана шкода (кому влучило — тому й стак отрути)
    let anyCrit = false, dealt = 0;
    const notes = new Set();        // поправки стихій — раз на рядок журналу, а не біля кожного удару
    const note = (T, r) => {
      if (r.note) notes.add(r.note);
      if (!log.has(T)) log.set(T, []);
      log.get(T).push(r.text); anyCrit = anyCrit || r.crit; dealt += r.dmg || 0;
      got.set(T, (got.get(T) || 0) + (r.dmg || 0));
    };
    if (sk.spread) {
      // Удари по колу: ціль, наступний ворог, … і знову по колу (мертвих пропускаємо)
      const order = [E, ...pool.filter(T => T !== E)];
      let k = 0;
      for (let i = 0; i < hits; i++) {
        const alive = order.filter(T => T.hp > 0);
        if (!alive.length) break;
        const T = alive[k % alive.length];
        note(T, skillHit(H, T, sk, lvl));
        k++;
      }
    } else {
      for (let i = 0; i < hits && E.hp > 0; i++) note(E, skillHit(H, E, sk, lvl));
      if (sk.splash) for (const T of pool) if (T !== E && T.hp > 0) note(T, skillHit(H, T, sk, lvl));
    }
    if (sk.chain) for (const T of chained) for (let i = 0; i < (sk.chain.hits || hits) && T.hp > 0; i++) note(T, skillHit(H, T, sk, lvl, sk.chain.pct / 100));
    const parts = [...log.entries()].map(([T, d]) => (log.size > 1 ? `«${T.name}» ${d.join(" + ")}` : d.join(" + ")));
    let text = log.size > 1
      ? `${H.name} — «${sk.name}» (−${sk.mp} MP): ${parts.join("; ")} шкоди`
      : `${H.name} — «${sk.name}» (−${sk.mp} MP) по «${E.name}»: ${parts[0] || "промах"} шкоди`;
    text += [...notes].join("");
    if (sk.vsUndead && E.undead) text += " (нежить!)";
    if (sk.vsDefDown && E.defDown > 0) text += " (захист ворога пробито — подвійна сила)";
    if (sk.dot && E.hp > 0) {
      const fire = sk.school === "fire";                  // вогонь — не отрута: «Чаша Сігюн» і «Розкладання» на нього не діють
      E.dot = fire ? { dmg: Math.round(RPG.skillValue(sk.dot, lvl) * (sk.dotMul || 1) * skillMul(H) * elemMul("fire", E)), turns: 3 }
        : { dmg: Math.round(RPG.skillValue(sk.dot, lvl) * skillMul(H) * poisonMul(H)), turns: 3, poison: true, ...poisonTags(H) };
      text += `, ${fire ? "ворог горить" : "ворог отруєний"}`;
    }
    if (sk.venom) {
      // Стак отрути Отруйника (data/skills.js → VENOM): кожному, по кому влучило (зі splash — і ворогам поруч);
      // стаки спільні на ворогові, кожен — VENOM.turns ходів; поки діють усі VENOM.cap — новий не вішається
      const V = RPG.VENOM || { cap: 5, turns: 4 }, tags = poisonTags(H), mul = poisonMul(H);
      const hit = [...got].filter(([T, d]) => d > 0 && T.hp > 0).map(([T]) => T);
      let added = 0;
      for (const T of hit) {
        const L = (T.vstacks ??= []);
        for (let n = 0; n < (sk.venomStacks || 1) && L.length < V.cap; n++) {   // розвилки «Подвійний укус», «Подвійна отрута» — 2 стаки
          L.push({ turns: V.turns, mul, weaken: tags.weaken, healCut: tags.healCut });
          added++;
        }
      }
      if (hit.length === 1) text += `, стаків отрути: ${hit[0].vstacks.length} з ${V.cap}${added ? "" : " — новий не вліз"}`;
      else if (hit.length > 1) text += `, стак отрути — ворогам: ${added}`;
    }
    // Послаблення — цілі, а з розвилкою chain.fx («Широкий щит», «Наскрізна стріла», «Справжній землетрус») — і влученим сусідам
    const fxOn = [E, ...(sk.chain?.fx ? chained.filter(T => got.get(T) > 0) : [])];
    const more = fxOn.length > 1 ? ` (і ще ${fxOn.length - 1})` : "";
    if (sk.debuff?.defensePct) {
      for (const T of fxOn) T.defDown = Math.max(T.defDown, RPG.skillValue(sk.debuff.defensePct, lvl));
      text += `, захист ворога −${E.defDown}%${more}`;
    }
    if (sk.debuff?.attackPct) {
      for (const T of fxOn) T.atkDown = { pct: RPG.skillValue(sk.debuff.attackPct, lvl), turns: RPG.skillTurns(lvl) + (sk.debuffTurnsAdd || 0) };
      text += `, атака ворога −${E.atkDown.pct}%${more}`;
    }
    if (sk.freeze && E.hp > 0 && !(E.frozen > 0)) {
      const c = ccTry(H, E, RPG.skillValue(sk.freeze, lvl), "freeze", true);
      if (c.ok) {
        E.frozen = ccLand(E, FREEZE_TURNS);
        text += E.frozen > 1 ? `, «${E.name}» скутий кригою на ${E.frozen} ходи!` : `, «${E.name}» скутий кригою на 1 хід!`;
      } else if (c.resisted) text += `, «${E.name}» опирається кризі`;
    }
    // Розвилки контролю: оглушення на 1 хід (stunHit) і корені (rootHit) — цілі або кожному влученому (all); один кидок на ворога за застосування
    for (const [cc, kind] of [[sk.stunHit, "stun"], [sk.rootHit, "root"]]) {
      if (!cc) continue;
      const list = (cc.all ? [...got.keys()] : [E]).filter(T => got.get(T) > 0 && T.hp > 0 && !(T.frozen > 0) && !(kind === "stun" && T.stunned > 0));
      for (const T of list) {
        const c = ccTry(H, T, cc.pct, kind, false);
        if (c.ok && kind === "stun") { T.stunned = ccLand(T, 1); text += `, «${T.name}» оглушений`; }
        else if (c.ok) { T.rooted = Math.max(T.rooted || 0, ccLand(T, cc.turns || 2)); text += `, «${T.name}» скутий корінням`; }
        else if (c.resisted) text += `, «${T.name}» встояв`;
      }
    }
    return { who: "hero", text, crit: anyCrit, dealt };
  }

  // targets — кому дається посилення (за замовчуванням собі)
  // Навички другої професії Жреця: power — атака / сила магії за професією цілі (classes.js → classPowerKind),
  // regen — лікування % HP у кінці раунду (з «Силою навичок» того, хто наклав), revive — оберіг «Відродження».
  // Такий самий бафф вищого рівня (від іншого героя) не перебивається слабшим.
  function castBuff(H, id, sk, lvl, targets = [H], group = null) {
    /** @type {Record<string, number>} */
    const effects = {};
    const pm = sk.powMul || 1;                         // розвилка «сила бафа +15%» — лише позитивні ефекти (штраф лишається)
    const r2 = v => Math.round(v * 100) / 100;
    for (const [k, pair] of Object.entries(sk.effects)) { const v = RPG.skillValue(pair, lvl); effects[k] = v > 0 ? r2(v * pm) : v; }
    const turns = RPG.skillTurns(lvl, sk);
    const power = sk.power ? r2(RPG.skillValue(sk.power, lvl) * pm) : 0;
    const extra = {};
    if (sk.regen) extra.regen = RPG.skillValue(sk.regen, lvl) * pm * skillMul(H);
    if (sk.revive) extra.revive = Math.min(100, r2(RPG.skillValue(sk.revive, lvl) * pm));
    if (sk.ccRes) extra.ccRes = sk.ccRes / 100;        // розвилки «Непорушність», «Полум'яний щит»… — стійкість до контролю під бафом
    const got = targets.filter(T => !((T.buffs[id]?.lvl || 0) > lvl));
    for (const T of got) {
      const own = { ...effects };
      if (power) {
        const kind = RPG.classPowerKind ? RPG.classPowerKind(T.classId) : "attack";
        if (kind !== "attack") own.magicPct = (own.magicPct || 0) + power;
        if (kind !== "magic") own.attackPct = (own.attackPct || 0) + power;
      }
      T.buffs[id] = { effects: own, turns, lvl, ...extra };
    }
    const cleansed = sk.cleanse ? cleanseUnits(targets, group) : [];   // розвилка «Очищення» Піднесення
    const parts = Object.entries(effects).map(([k, v]) => {
      const unit = ["crit", "dodge"].includes(k) ? " п." : "%";
      return `${RPG.EFFECT_NAMES?.[k] || k} ${v > 0 ? "+" : ""}${v}${unit}`;
    });
    if (power) parts.push(`атака або сила магії +${power}%`);
    if (sk.regen) parts.push(`лікування ${Math.round(extra.regen * 100) / 100}% HP щораунду`);
    if (sk.revive) parts.push(`оберіг: якщо загине — встане з ${extra.revive}% HP і MP`);
    if (sk.ccRes) parts.push(`стійкість до контролю +${sk.ccRes}%`);
    const time = sk.cdRounds && RPG.roundsText ? RPG.roundsText(turns) : `${turns} ходи`;
    const who = !got.length ? " — на всіх уже діє сильніше" : got.length === 1 && got[0] === H ? "" : ` (${got.map(T => T.name).join(", ")})`;
    return { who: "hero", text: `${H.name} — «${sk.name}» (−${sk.mp} MP): ${parts.join(", ")}, ${time}${who}` +
      (cleansed.length ? `; очищено: ${cleansed.join(", ")}` : ""), crit: false, sound: "skill:" + id };
  }

  // Лікування: targets — кого лікувати (за замовчуванням себе). Кожен отримує % від СВОГО макс. HP
  // pcts — свій % для кожної цілі (за замовчуванням усім healPct)
  function castHeal(H, sk, lvl, targets = [H], pcts = null, group = null) {
    const main = RPG.skillValue(sk.healPct, lvl) / 100;
    const k = skillMul(H) * (sk.powMul || 1);       // Сила навичок (і розвилка «лікування +15%») посилює лікування
    const parts = targets.map((T, i) => {
      const pct = (pcts ? pcts[i] / 100 : main) * k;
      const before = T.hp;
      T.hp = Math.min(T.base.hp, T.hp + Math.round(T.base.hp * pct * healNow * venomMul(T)));   // отрута (THREAT_AI) слабить лікування
      return targets.length === 1 && T === H ? `+${T.hp - before} HP` : `${T.name} +${T.hp - before} HP`;
    });
    const cleansed = sk.cleanse ? cleanseUnits(targets, group) : [];   // розвилки «Очищення», «Ясний розум»
    return { who: "hero", text: `${H.name} — «${sk.name}» (−${sk.mp} MP): ${parts.join(", ")}` + (cleansed.length ? `; очищено: ${cleansed.join(", ")}` : ""),
             crit: false, heal: true };
  }
  // Розвилки «Очищення»: зняти оглушення й кригу (H.stun) з героїв; повертає імена очищених
  // list — з кого зняти оглушення й кригу; group — уся група в бою: з неї — отрута «Отрути й прокляття» (THREAT_AI)
  // і ще venom.guard раундів захисту (рішення користувача 2026-12-13); без group — лише з list
  function cleanseUnits(list, group = null) {
    const out = new Set();
    for (const T of list) {
      if (T.hp <= 0 || !(T.stun > 0)) continue;
      T.stun = 0; T.stunText = null;
      out.add(T.name);
    }
    for (const T of group || list) {
      if (T.hp <= 0) continue;
      if (T.venom?.turns > 0) { T.venom = null; out.add(T.name); }
      T.venomGuard = THREAT_AI.venom.guard;              // очищений ще venom.guard раундів не отруюється
    }
    return [...out];
  }
  // Досвід навички (пункт 16): застосування +use, кожне вбивство нею +kill; only — лише вбивства (удар з тіні вже порахованого бафа)
  function useSkill(H, id, kills = 0, only = false) {
    if (!H.sxp) return;
    const X = RPG.SKILL_EXP || { use: 1, kill: 1 };
    H.sxp[id] = (H.sxp[id] || 0) + (only ? 0 : X.use) + kills * X.kill;
  }
  // Досвід навичок героя за виграний бій: застосування й вбивства (H.sxp) + пасивні, якщо герой живий і в бою
  function heroSkillExp(H) {
    const out = { ...(H.sxp || {}) };
    if (H.hp > 0 && !H.away) for (const [id, lvl] of Object.entries(H.skillLevels || {})) {
      if (lvl >= 1 && RPG.SKILLS?.[id]?.kind === "passive") out[id] = (out[id] || 0) + (RPG.SKILL_EXP?.passive ?? 1);
    }
    return out;
  }

  function basicAttack(H, E) {
    if (H.dual) return dualAttack(H, E);
    const h = heroNow(H);
    const es = E.enemy.stats;
    if (roll(effDodge(es.dodge, h.accuracy), E, "dodge")) {
      return { who: "hero", text: `${H.name} б'є «${E.name}», але той ухиляється`, crit: false, sound: "miss" };
    }
    const crit = critRoll(H, h.crit);
    const blocked = roll(es.blockPhys, E, "block");
    const em = elemMul(H.weaponEl, E);
    const dmg = finishHit(mitigate(h.attack * variance() * runeEliteMult(H, E) * em * guardMul(E, false), penDef(H, E)), crit, blocked, critMul(H, E));
    E.hp = Math.max(0, E.hp - dmg);
    const fire = runeFire(H, E);
    const lh = leech(H, dmg + fire);
    let text = H.weapon.type
      ? `${H.name} б'є (${H.weapon.name}) «${E.name}»: ${dmg} шкоди`
      : `${H.name} б'є кулаками «${E.name}»: ${dmg} шкоди`;
    text += elemNote(H.weaponEl, em) + guardTag(E, false);
    if (fire) text += ` + ${fire} вогнем (Крада)`;
    if (blocked) text += " (ворог частково заблокував)";
    if (crit) text += " — КРИТ!";
    text += leechTxt(lh) + runeOnHit(H, E, dmg);
    return { who: "hero", text, crit, sound: "weapon:" + (H.weapon.type || "") };
  }

  // Дві сокири Берсерка: удар основною, одразу — другою; кожна на 80% своєї атаки
  function dualAttack(H, E) {
    const h = heroNow(H);
    const es = E.enemy.stats;
    const parts = [];
    let anyCrit = false, healed = 0;
    for (const [atk, name] of [[h.attack, H.weapon.name], [Math.max(1, h.attack + H.dual.delta), H.dual.name]]) {
      if (E.hp <= 0) break;
      if (roll(effDodge(es.dodge, h.accuracy), E, "dodge")) { parts.push(`${name} — промах`); continue; }
      const crit = critRoll(H, h.crit);
      anyCrit = anyCrit || crit;
      const blocked = roll(es.blockPhys, E, "block");
      const dmg = finishHit(mitigate(atk * DUAL_MULT * variance() * runeEliteMult(H, E) * elemMul(H.weaponEl, E) * guardMul(E, false), penDef(H, E)), crit, blocked, critMul(H, E));
      E.hp = Math.max(0, E.hp - dmg);
      const fire = runeFire(H, E);
      healed += leech(H, dmg + fire);
      parts.push(`${name} ${dmg}${fire ? ` +${fire} вогнем` : ""}${crit ? " (крит)" : ""}${blocked ? " (блок)" : ""}${runeOnHit(H, E, dmg)}`);
    }
    return { who: "hero", text: `${H.name} б'є двома сокирами «${E.name}»: ${parts.join(" + ")} шкоди${leechTxt(healed)}${guardTag(E, false)}`, crit: anyCrit, sound: "weapon:axe" };
  }

  function spellAttack(H, E) {
    const h = heroNow(H);
    const cost = H.spellMp ?? SPELL_COST;
    H.mp -= cost;
    const crit = critRoll(H, h.crit);
    const blocked = roll(E.enemy.stats.blockMag, E, "blockMag");
    const em = elemMul(H.weaponEl, E);
    const dmg = finishHit(mitigate(h.magic * SPELL_MULT * variance() * runeEliteMult(H, E) * em * guardMul(E, true), enemyMagDef(E)), crit, blocked, critMul(H, E));
    E.hp = Math.max(0, E.hp - dmg);
    const lh = leech(H, dmg);
    let text = `${H.name} кидає «Іскру» (−${cost} MP) в «${E.name}»: ${dmg} шкоди${elemNote(H.weaponEl, em)}${leechTxt(lh)}${guardTag(E, true)}`;
    if (blocked) text += " (ворог частково заблокував)";
    if (crit) text += " — КРИТ!";
    return { who: "hero", text, crit, sound: "fire" };
  }

  // ---------- Дії ворога ----------
  function enemyMagicHit(E, H, name, mp, mult) {
    const hero = heroNow(H);
    E.mp -= mp;
    const crit = roll(E.enemy.stats.crit, E, "crit");
    const blocked = roll(hero.blockMag, H, "blockMag");
    const em = heroElemTake(H, E);
    const dmg = heroTakes(H, runeUndead(H, E, finishHit(mitigate((E.enemy.stats.magic || 0) * mult * foeDmgMul(E, true) * em * variance(), hero.magicDefense), crit, blocked, foeCritMul(H))), true);
    H.hp = Math.max(0, H.hp - dmg);
    let text = `${E.name} — «${name}» (−${mp} MP) по ${H.name}: ${dmg} магічної шкоди${elemNote(E.element, em)}`;
    if (blocked) text += ` (${H.name} частково блокує)`;
    if (crit) text += " — КРИТ!";
    if (H.hp > 0) text += runeOnStruck(H, E, dmg) + luckCurse(H, name);
    return { who: "enemy", text, crit, sound: "dark" };
  }

  function enemyPhysHit(E, H, moveName, mult) {
    const hero = heroNow(H);
    const dodgeP = effDodge(hero.dodge, E.enemy.stats.accuracy, enemyCut(E));
    const dodged = lucky => ({ who: "enemy", text: `${E.name} ${moveName ? `— «${moveName}»` : "кидається"}, але ${H.name} ${lucky ? `в останню мить ухиляється — ${LUCK_B.tag}!` : "ухиляється!"}`, crit: false, sound: "miss" });
    if (roll(dodgeP, H, "dodge")) return dodged(false);
    const crit = roll(E.enemy.stats.crit, E, "crit");
    const blocked = roll(hero.blockPhys, H, "block");
    const em = heroElemTake(H, E);
    const dmg = heroTakes(H, runeUndead(H, E, finishHit(mitigate(E.enemy.stats.attack * (mult || 1) * foeDmgMul(E) * em * variance(), hero.defense), crit, blocked, foeCritMul(H))), false);
    if ((crit || dmg >= H.hp) && luckTry(H, dodgeP)) return dodged(true);   // удача: смертельний удар чи крит — ще один кидок ухилення
    H.hp = Math.max(0, H.hp - dmg);
    const verb = E.enemy.verb || "кусає";
    let text = moveName
      ? `${E.name} — «${moveName}» по ${H.name}: ${dmg} шкоди`
      : `${E.name} ${verb} ${H.name}: ${dmg} шкоди`;
    text += elemNote(E.element, em);
    if (blocked) text += ` (${H.name} блокує частину удару)`;
    if (crit) text += " — КРИТ!";
    if (H.hp > 0) text += runeOnStruck(H, E, dmg) + luckCurse(H, moveName || verb);
    return { who: "enemy", text, crit, sound: `enemy:${E.enemy.weapon || ""}:${verb}` };
  }

  // ---------- Бій групи проти кількох ворогів ----------
  // Однакові вороги отримують номери: «Зелений слайм 1», «Зелений слайм 2»
  function enemyLabels(specs) {
    const count = {}, key = s => s.id + (s.minion ? "+" : "");   // приспішники «Натовпу» нумеруються окремо
    for (const s of specs) count[key(s)] = (count[key(s)] || 0) + 1;
    const seen = {};
    return specs.map(s => {
      if (count[key(s)] < 2) return null;
      seen[key(s)] = (seen[key(s)] || 0) + 1;
      const name = (s.minion && RPG.enemyFromSpec?.(s)?.name) || RPG.getEnemy(s.id, s.champion).name;
      return `${name} ${seen[key(s)]}`;
    });
  }

  // Смуга швидкості: до 100 — 1, 100–199 — 2, від 200 — 3 (SPEED_BANDS — нижні межі смуг 2 і 3)
  const SPEED_BANDS = [100, 200];
  const speedBand = speed => 1 + SPEED_BANDS.filter(b => speed >= b).length;

  // Розклад ходів одного раунду: ходів = смуга учасника − найнижча смуга серед живих учасників + 1 (не більше MAX_TURNS).
  // Усі в одній смузі — кожен ходить 1 раз. Ходи розкладені рівномірно по раунду (2 ходи — на ½ і в кінці, 3 — на ⅓, ⅔, кінець);
  // в одну мить першим ходить швидший, за рівної швидкості — герой.
  function roundSchedule(units) {
    const speeds = units.map(speedOf);
    const bands = speeds.map(speedBand);
    const low = Math.min(...bands);
    const slots = [];
    units.forEach((u, idx) => {
      const turns = Math.min(MAX_TURNS, bands[idx] - low + 1);
      for (let n = 1; n <= turns; n++) slots.push({ u, t: n / turns, n, hero: u.side === "hero", idx, speed: speeds[idx] });
    });
    return slots.sort(slotOrder);
  }
  function slotOrder(a, b) { return a.t - b.t || b.speed - a.speed || (b.hero - a.hero) || a.idx - b.idx; }

  // members — «вигляди» героїв (party.js → memberSave), живі; enemySpecs — [{ id, champion }]
  // opts.heroPos — [{ r, c }] ЛОКАЛЬНА розстановка героїв у зоні 3 × 3 (у порядку members);
  //   без неї — автоматична. opts.corner — кут героїв (0…3); без нього — випадковий.
  // Вороги стають за placeFoes(enemySpecs, corner) — у протилежному куті.
  // Повертає { win, draw, rounds, heroes: [{ hp, mp, dead }], enemies: [{ id, champion, name, exp }],
  //            events, enemyIds, heroHp, heroMp, champion, heroPos, foePos, corner }
  //   (heroPos / foePos — уже клітинки поля)
  // opts.foePos — готові стартові місця ворогів (placeFoesFree, як показано на сторінці);
  //   без них або якщо вони некоректні — розставляються тут.
  // opts.obstacles — перешкоди (makeObstacles); без них поле чисте. Повертаються в result.obstacles.
  // кожна подія: { who: "hero" | "enemy" | "info" | "round", text, crit,
  //               heroes: [{hp, mp, pos: {r, c}}], enemies: [{hp, mp, pos: {r, c}}],
  //               actor: { side: "hero" | "enemy", i } | null, target: { side, i } | null,
  //               heroHp, heroMp, enemyHp, enemyMp,
  //               sound? — який звук грати (audio.js → battleSound): "skill:<id>", "weapon:<тип>",
  //                        "enemy:<зброя>:<дієслово>" або назва звуку ("miss", "dark", "death"…) }
  // РУШІЙ БОЮ: createBattle готує учасників і поле й повертає { heroes, foes, events, going, runRound, finish, round }.
  // simulatePartyBattle — звичайний бій: раунди, доки є переможець або до MAX_ROUNDS, потім finish().
  function createBattle(members, enemySpecs, opts = {}) {
    const heroes = members.map(makeHero);
    const labels = enemyLabels(enemySpecs);
    const foes = enemySpecs.map((spec, i) => makeEnemy(spec, labels[i]));
    // режим складності сейву (character.js → difficultyOf; пункт 8 плану): множники ворогів, Легкий — без люті й реакцій босів
    const diff = opts.difficulty || null;
    if (diff) foes.forEach(f => applyDifficulty(f, diff));
    // загрози ворогів (THREAT_AI): лише в «Тактику» (opts.threats — примусово так / ні); приспішники «Натовпу» — без загроз
    if (threatsOn(diff, opts.threats)) for (const f of foes) {
      const t = f.minion ? [] : threatList(f.id, f.element);
      if (t.length) f.threats = new Set(t);
    }
    const calm = !!diff?.noBossRage;
    const corner = Number.isInteger(opts.corner) ? (opts.corner & 3) : randomCorner();
    const heroPos = placeHeroes(members, opts.heroPos || []).map(p => fieldPos(p, corner));
    // opts.maze — карта лабіринту (data/mazes.js, maze.js → makeMaze): перешкоди з її 1 і 2 (вигляд — opts.cover), зони — для пробудження
    const maze = opts.maze && RPG.parseMaze ? RPG.parseMaze(opts.maze) : null;
    const obstacles = (opts.obstacles || (maze ? RPG.mazeObstacles(opts.maze, opts.cover) : [])).filter(o => inField(o) && OBSTACLE_KINDS[o.kind]);
    const walls = new Set(obstacles.map(keyOf));
    const zoneAt = p => (maze && p ? (maze.zones[p.r]?.[p.c] ?? null) : null);
    // opts.heroCells — готові клітинки героїв НА ПОЛІ (лабіринт), якщо коректні; інакше — розстановка в куті
    const hc = opts.heroCells;
    if (Array.isArray(hc) && hc.length === members.length && hc.every(p => inField(p) && !walls.has(keyOf(p))) &&
        new Set(hc.map(keyOf)).size === hc.length) heroPos.splice(0, heroPos.length, ...hc.map(p => ({ r: p.r, c: p.c })));
    // Вороги: готові місця з opts.foePos (те, що гравець бачив на полі до бою), якщо вони коректні;
    // інакше — розставляємо тут
    const heroKeys = new Set(heroPos.map(keyOf));
    const given = opts.foePos;
    const givenOk = Array.isArray(given) && given.length === enemySpecs.length &&
      given.every(p => inField(p) && !walls.has(keyOf(p)) && !heroKeys.has(keyOf(p))) &&
      new Set(given.map(keyOf)).size === given.length;
    const foePos = givenOk ? given.map(p => ({ r: p.r, c: p.c })) : placeFoesFree(enemySpecs, corner, obstacles);
    const foeSpread = givenOk ? (given.spread || null) : foePos.spread;
    // opts.prd[i] — лічильники псевдовипадкових кидків героя i з попередніх боїв того самого проходу лабіринту (maze.js)
    heroes.forEach((h, i) => { h.pos = { ...heroPos[i] }; h.idx = i; h.prd = opts.prd?.[i] || {}; });
    applyGroupPassives(heroes);
    // «Покров» Єпископа (dmgCut): уся шкода по групі менша на %, кілька Покровів — діє найсильніший (heroTakes)
    const bestPassive = (field, who = heroes) => {
      let v = 0, from = null;
      for (const H of who) for (const [id, lvl] of Object.entries(H.skillLevels)) {
        const sk = RPG.SKILLS?.[id];
        if (sk?.kind === "passive" && sk[field] && lvl >= 1 && RPG.skillValue(sk[field], lvl) > v) { v = RPG.skillValue(sk[field], lvl); from = H; }
      }
      return { v, from };
    };
    const cut = bestPassive("dmgCut").v;
    if (cut) for (const H of heroes) H.dmgCut = cut;
    // Поведінка героїв (TACTIC_AI): набір «Боси» — коли серед ворогів є бос, інакше — набір звичайних боїв групи
    const tacSet = opts.tacticSet || (RPG.tacticSetFor ? RPG.tacticSetFor(members[0], foes.some(f => f.enemy.boss)) : "loc");
    heroes.forEach((h, i) => { h.tac = TACTIC_AI.off || !RPG.heroTactic ? null : RPG.heroTactic(members[i], tacSet); });
    foes.forEach((f, i) => { f.pos = { ...foePos[i] }; f.idx = i; });
    // opts.asleep — true (усі) або [true/false] для кожного ворога: сплячий не ходить, доки герой не зайде в його зону
    //   або доки когось із зони не атакують (тоді прокидається вся зона — f.zone, клітинка карти)
    if (opts.asleep) foes.forEach((f, i) => { f.asleep = !!(opts.asleep === true || opts.asleep[i]); f.zone = zoneAt(f.pos); });
    // opts.away — [true/false] для кожного героя: поза зоною бою (не ходить і не ціль), приєднується через battle.join(i)
    if (opts.away) heroes.forEach((h, i) => { h.away = !!opts.away[i]; });
    // Перешкоди: усі — не стати; великі (block) — ще й не видно крізь них
    const sight = new Set(obstacles.filter(o => OBSTACLE_KINDS[o.kind].block).map(keyOf));
    // Чи дістає U до T з клітинки from: відстань ≤ reach, а для дальньої дії — ще й пряма видимість
    const canHitFrom = (from, T, reach) => {
      const d = cellDist(from, T.pos);
      return d <= reach && (d <= 1 || hasSight(from, T.pos, sight));
    };
    const events = [];
    const cur = { actor: null, target: null };   // хто діє і по кому (для поля бою на сторінці)
    const ref = u => (u ? { side: u.side, i: u.idx } : null);
    const push = ev => events.push(Object.assign(ev, {
      heroes: heroes.map(h => (h.away === undefined ? { hp: h.hp, mp: h.mp, pos: { ...h.pos } } : { hp: h.hp, mp: h.mp, pos: { ...h.pos }, away: h.away })),
      enemies: foes.map(f => (f.asleep === undefined ? { hp: f.hp, mp: f.mp, pos: { ...f.pos } } : { hp: f.hp, mp: f.mp, pos: { ...f.pos }, asleep: f.asleep })),
      actor: ev.actor !== undefined ? ev.actor : ref(cur.actor),
      target: ev.target !== undefined ? ev.target : ref(cur.target),
      heroHp: heroes[0].hp, heroMp: heroes[0].mp, enemyHp: foes[0].hp, enemyMp: foes[0].mp
    }));
    const aliveH = () => heroes.filter(h => h.hp > 0 && !h.away);   // у бою (без тих, хто поза зоною)
    const aliveE = () => foes.filter(f => f.hp > 0);
    const awakeE = () => aliveE().filter(f => !f.asleep);
    const targetE = () => aliveE().filter(f => !(f.frozen > 0) && !f.asleep);   // заморожених бити не можна; сплячих — лише дальникам (heroAct)
    const going = () => aliveH().length > 0 && awakeE().length > 0;
    const bodies = () => [...heroes.filter(h => h.hp > 0), ...aliveE()];       // хто займає клітинки (і ті, хто поза зоною)
    // Обзір: A бачить T, якщо T у радіусі обзору A і між ними немає стіни (2); крізь малі перешкоди (1) видно
    const sees = (A, T) => cellDist(A.pos, T.pos) <= visionOf(A) && hasSight(A.pos, T.pos, sight);
    // Ланцюжок обзору (opts.vision): герої, зв'язані з H через «хтось когось бачить». Лікування — лише в ньому
    function chainOf(H) {
      if (!opts.vision) return null;
      const all = aliveH(), seen = new Set([H]), q = [H];
      while (q.length) {
        const A = q.shift();
        for (const B of all) if (!seen.has(B) && (sees(A, B) || sees(B, A))) { seen.add(B); q.push(B); }
      }
      return seen;
    }
    const minDist = () => Math.min(...aliveH().flatMap(h => aliveE().map(e => dist(h, e))));
    const multi = heroes.length > 1;

    // Найближчий з тих, до кого дістає (reach) і кого видно; при рівній відстані — перший за списком
    function nearestInReach(U, list, reach) {
      let best = null, bd = Infinity;
      for (const T of list) {
        const d = dist(U, T);
        if (d < bd && canHitFrom(U.pos, T, reach)) { best = T; bd = d; }
      }
      return best;
    }
    // Ціль ворога E за роллю (див. AI вище); null — ні до кого не дістає
    const tauntOf = T => Object.values(T.buffs || {}).some(b => b.taunt);
    const tauntable = E => AI.tauntRoles.includes(E.enemy.role || "melee");
    const tauntAllOf = T => Object.values(T.buffs || {}).some(b => b.taunt && b.all);   // розвилка «Виклик усім» — і дальники з магами
    // Вбивця (AI вище, п. 5): задній ряд — герой з дальністю атаки ≥ 2 або головною роллю «хілер»
    const isAssassin = E => !!E.threats?.has("ambush") || (!AI.off && !AI.assassinOff && E.enemy.role === "assassin");   // «Засідка» (THREAT_AI) — теж
    // дальність героя з магічною дією: лук — 3, посох — 2, решта — 1 (rangeOf); хілер — за головною роллю професії (data/classes.js)
    const backLine = T => rangeOf({ type: "skill", sk: { magic: true } }, T) >= 2 || (RPG.classRoles?.(T.classId) || [])[0] === "healer";
    function assassinPrey(E) {
      const hs = aliveH();
      if (!hs.length) return null;
      if (E.aiT && hs.includes(E.aiT) && E.turn - (E.aiTurn || 0) < AI.stickTurns) return E.aiT;
      const back = hs.filter(backLine);
      const T = (back.length ? back : hs).sort((a, b) => a.hp - b.hp || dist(E, a) - dist(E, b))[0];
      if (E.aiT !== T) { E.aiT = T; E.aiTurn = E.turn; }
      return T;
    }
    // «Засідка» (THREAT_AI): стрибок до цілі T — вільна клітинка поруч із нею, звідки б'є, найближча до вбивці; null — нікуди
    function leapTo(E, T) {
      const busy = new Set(bodies().filter(x => x !== E).map(x => keyOf(x.pos)));
      let best = null, bd = Infinity;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const q = { r: T.pos.r + dr, c: T.pos.c + dc }, k = keyOf(q);
        if (!inField(q) || walls.has(k) || busy.has(k) || !canHitFrom(q, T, E.range || 1)) continue;
        const d = cellDist(q, E.pos);
        if (d < bd) { best = q; bd = d; }
      }
      return best;
    }
    // Охоронець героя H від «Засідки»: живий танк чи вбивця (роль у бою або головна роль професії) не далі ambush.guard клітинок
    const guardLike = G => !backLine(G);                 // охоронець від «Засідки» — будь-хто ближнього бою (не задній ряд)
    const ambushGuard = H => aliveH().filter(G => G !== H && guardLike(G) && dist(G, H) <= THREAT_AI.ambush.guard)
      .sort((a, b) => dist(a, H) - dist(b, H))[0] || null;
    // Відступ дальника чи мага (KITE вище). Повертає нову відстань до найближчого героя або null (не відступав)
    function kiteStep(E) {
      if (KITE.off || E.enemy.boss || !KITE.roles.includes(E.enemy.role) || (E.range || 1) < 2) return null;
      if (E.turn - (E.kiteTurn ?? -99) < KITE.every) return null;
      const hs = aliveH();
      const near = p => Math.min(...hs.map(T => cellDist(p, T.pos)));
      if (!hs.length || near(E.pos) > 1) return null;
      const busy = new Set(bodies().filter(x => x !== E).map(x => keyOf(x.pos)));
      const seen = new Set([keyOf(E.pos)]);
      let layer = [E.pos], best = null, bestD = 1;
      for (let s = 0; s < KITE.steps; s++) {
        const next = [];
        for (const p of layer) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const q = { r: p.r + dr, c: p.c + dc }, k = keyOf(q);
          if (!inField(q) || seen.has(k) || walls.has(k) || busy.has(k)) continue;
          seen.add(k);
          next.push(q);
          const d = near(q);
          if (d > bestD && hs.some(T => canHitFrom(q, T, E.range))) { best = q; bestD = d; }
        }
        layer = next;
      }
      if (!best) return null;
      E.pos = { r: best.r, c: best.c };
      E.kiteTurn = E.turn;
      return bestD;
    }
    function pickTarget(E) {
      if (AI.off) return nearestInReach(E, aliveH(), E.range);
      const cand = aliveH().filter(T => canHitFrom(E.pos, T, E.range));
      if (!cand.length) return null;
      const choose = T => { if (E.aiT !== T) { E.aiT = T; E.aiTurn = E.turn; } return T; };
      {
        const t = cand.filter(T => tauntOf(T) && (tauntable(E) || tauntAllOf(T))).sort((a, b) => dist(E, a) - dist(E, b))[0];
        if (t) return choose(t);
      }
      if (E.aiT && cand.includes(E.aiT) && E.turn - (E.aiTurn || 0) < AI.stickTurns) return E.aiT;
      if (E.enemy.boss && E.dmgBy?.size) {
        const top = cand.filter(T => E.dmgBy.get(T) > 0).sort((a, b) => E.dmgBy.get(b) - E.dmgBy.get(a))[0];
        if (top) return choose(top);
      }
      const role = E.enemy.role || "melee";
      const byDist = (a, b) => dist(E, a) - dist(E, b);
      let pick;
      if (role === "ranged" || role === "caster") {
        const seen = cand.filter(T => dist(E, T) <= 1 || sees(E, T));
        const pool = seen.length ? seen : cand;
        pick = role === "ranged"
          ? pool.sort((a, b) => a.hp / a.base.hp - b.hp / b.base.hp || byDist(a, b))[0]
          : pool.sort((a, b) => (heroNow(a).magicDefense || 0) - (heroNow(b).magicDefense || 0) || byDist(a, b))[0];
      } else if (role === "melee") pick = cand.sort((a, b) => byDist(a, b) || a.hp - b.hp)[0];
      else pick = cand.sort(byDist)[0];
      return choose(pick);
    }
    // Хід руху: найкоротшим шляхом (пошук у ширину, 8 напрямків) в обхід перешкод і учасників
    // до найближчої клітинки, звідки можна вдарити когось із targets; за хід — до MOVE_STEPS клітинок.
    // Якщо такої клітинки не дістатись (усе заступили) — крок «просто ближче», як раніше.
    // Повертає нову відстань до найближчого суперника або null (немає куди)
    // lim = { at, max } — лише клітинки не далі max від at (герой тримає стрій); не знайшлося — null, без кроку «просто ближче»
    function moveToward(U, targets, reach = 1, lim = null) {
      const busy = new Set(bodies().filter(x => x !== U).map(x => keyOf(x.pos)));
      const startKey = keyOf(U.pos);
      const prev = new Map([[startKey, null]]);
      const queue = [{ r: U.pos.r, c: U.pos.c }];
      let goal = null;
      while (queue.length && !goal) {
        const p = queue.shift();
        for (let dr = -1; dr <= 1 && !goal; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const q = { r: p.r + dr, c: p.c + dc }, k = keyOf(q);
          if (!inField(q) || prev.has(k) || walls.has(k) || busy.has(k)) continue;
          if (lim && cellDist(q, lim.at) > lim.max + 2) continue;
          prev.set(k, keyOf(p));
          if ((!lim || cellDist(q, lim.at) <= lim.max) && targets.some(T => canHitFrom(q, T, reach))) { goal = q; break; }
          queue.push(q);
        }
      }
      if (!goal && lim) return null;
      if (!goal) {
        let d = null;
        for (let i = 0; i < MOVE_STEPS; i++) {
          const nd = stepToward(U, targets);
          if (nd === null) break;
          d = nd;
          if (d <= reach) break;
        }
        return d;
      }
      const path = [];
      for (let k = keyOf(goal); k && k !== startKey; k = prev.get(k)) path.unshift(k);
      const [r, c] = path[Math.min(MOVE_STEPS, path.length) - 1].split(":").map(Number);
      U.pos = { r, c };
      return Math.min(...targets.map(T => cellDist(U.pos, T.pos)));
    }
    // Крок на 1 клітинку до найближчого суперника. Повертає нову відстань або null (немає куди)
    function stepToward(U, targets) {
      const busy = new Set(bodies().filter(x => x !== U).map(x => keyOf(x.pos)));
      const score = p => {
        let d = Infinity, m = Infinity;
        for (const T of targets) {
          const cd = cellDist(p, T.pos), sd = stepDist(p, T.pos);
          if (cd < d || (cd === d && sd < m)) { d = cd; m = sd; }
        }
        return [d, m];
      };
      const [d0, m0] = score(U.pos);
      let best = null, bs = [d0, m0];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const p = { r: U.pos.r + dr, c: U.pos.c + dc };
        if (!inField(p) || busy.has(keyOf(p)) || walls.has(keyOf(p))) continue;
        const sc = score(p);
        // лише якщо стало ближче (або так само за клітинками, але менше кроків) — без ходіння по колу
        if (sc[0] < bs[0] || (sc[0] === bs[0] && sc[1] < bs[1])) { best = p; bs = sc; }
      }
      if (!best) return null;
      U.pos = best;
      return bs[0];
    }

    const heroNames = heroes.map(h => h.name).join(", ");
    const foeNames = foes.map(f => `«${f.enemy.name}» (рівень ${f.enemy.level})${f.enemy.boss ? " — БОС" : ""}`).join(", ");
    const spreadTxt = foes.length > 1 && foeSpread === "pack" ? " Вороги тримаються купою."
      : foes.length > 1 && foeSpread === "scatter" ? " Вороги розсипались по полю." : "";
    push({ who: "info", text: `Бій починається: ${heroNames} проти ${foeNames}. До найближчого ворога — ${minDist()} кл.${spreadTxt}` });
    if (tacSet === "boss" && heroes.some(h => h.tac)) push({ who: "info", text: `Поведінка героїв — набір «${RPG.TACTIC?.sets?.boss || "Боси"}»` });

    // Пробудження: сплячий ворог f і вся його зона (без карти — лише він сам). why — причина для журналу
    function wake(f, why) {
      if (!f.asleep) return;
      const group = foes.filter(x => x.asleep && (x === f || (f.zone != null && x.zone === f.zone)));
      for (const x of group) x.asleep = false;
      const names = group.filter(x => x.hp > 0).map(x => `«${x.name}»`).join(", ");
      if (names) push({ who: "info", text: f.zone != null ? `Зона ${f.zone} прокидається (${why}): ${names}` : `${names} прокидається (${why})`, actor: null, target: null });
    }
    // Герой у зоні сплячих — уся зона прокидається
    function wakeByHeroes() {
      for (const H of aliveH()) {
        const z = zoneAt(H.pos);
        const f = z != null && foes.find(x => x.hp > 0 && x.asleep && x.zone === z);
        if (f) wake(f, `${H.name} заходить у зону`);
      }
    }
    if (opts.asleep) wakeByHeroes();

    // Хто вже походив у поточному раунді (для лікувальних навичок — heroHeal)
    let roundActed = new Set();
    const hurt = h => h.hp > 0 && h.hp < h.base.hp;
    const byWound = (a, b) => a.hp / a.base.hp - b.hp / b.base.hp;
    // Чи походили в цьому раунді всі живі герої, крім H
    const othersActed = H => aliveH().every(a => a === H || roundActed.has(a));

    // Кого лікувала б навичка: { targets, pcts } (pcts — свій % для кожної цілі або null)
    function healTargets(H, act) {
      const sk = act.sk, area = sk.area || "self";
      const chain = chainOf(H);
      const aliveH = () => (chain ? heroes.filter(a => a.hp > 0 && !a.away && chain.has(a)) : heroes.filter(a => a.hp > 0 && !a.away));
      // «Покликати на допомогу» (TACTIC_AI): поранений, що кличе, — першим
      const callFirst = (a, b) => (b.calling && hurt(b) ? 1 : 0) - (a.calling && hurt(a) ? 1 : 0) || byWound(a, b);
      const mostWounded = () => aliveH().filter(hurt).sort(callFirst)[0] || null;
      if (sk.extra) {
        // Цілюща хвиля: себе + до 3 союзників (спершу найпораненіші, решта — випадково), кожен слабше
        const others = aliveH().filter(a => a !== H);
        const rest = others.filter(a => !hurt(a)).sort(() => Math.random() - 0.5);
        const picked = [...others.filter(hurt).sort(callFirst), ...rest].slice(0, sk.extra.length);
        const grow = sk.healPct[1] * (act.lvl - 1);
        return { targets: [H, ...picked], pcts: [RPG.skillValue(sk.healPct, act.lvl), ...picked.map((_, i) => sk.extra[i] + grow)] };
      }
      if (area === "near") return { targets: aliveH().filter(a => dist(a, H) <= (sk.reach || 1)), pcts: null };   // розвилка «Широке світло» — радіус 2
      if (area === "group") return { targets: aliveH(), pcts: null };
      if (area === "wounded") {
        const w = mostWounded();
        if (w && sk.wounded2) {                          // розвилка «Друга молитва»: ще другий найпораненіший — на частку основного
          const w2 = aliveH().filter(a => hurt(a) && a !== w).sort(callFirst)[0];
          const p = RPG.skillValue(sk.healPct, act.lvl);
          if (w2) return { targets: [w, w2], pcts: [p, Math.round(p * sk.wounded2) / 100] };
        }
        return { targets: w ? [w] : [], pcts: null };
      }
      return { targets: [H], pcts: null };
    }

    // Лікувальна навичка героя (разове лікування за хід). Порядок перевірки:
    //   1) хтось із цілей навички поранений — лікує ціль(і);
    //   2) інакше поранений сам лікар — лікує себе;
    //   3) інакше, якщо всі інші герої вже походили в цьому раунді — лікування пропускається ("skip":
    //      навичка в черзі минає, герой одразу робить наступну дію);
    //   4) інакше — лікар чекає ("wait"), поки походять інші, і після кожної дії перевіряє знову
    //      (answerWaitingHealers). Повертає "done" | "wait" | "skip".
    function heroHeal(H, act) {
      if (healNow <= 0) return "skip";              // затяжний бій (LONG): лікування не діє — навичка минає
      let { targets, pcts } = healTargets(H, act);
      const need = act.rule && act.sk.cleanse ? (T => hurt(T) || (T.hp > 0 && (T.stun > 0 || T.venom?.turns > 0))) : hurt;   // рядок з умовою: «Очищення» — і для оглушених
      if (!targets.some(need)) {
        if (hurt(H)) { targets = [H]; pcts = null; }
        else if (act.rule || othersActed(H)) return "skip";                // рядок з умовою не чекає (pickRule перевірив заздалегідь)
        else {
          H.healWait = act;
          push({ who: "hero", move: true, text: `${H.name} готує «${act.sk.name}» і чекає, поки походять союзники`, crit: false });
          return "wait";
        }
      }
      if (targets.length === 1 && targets[0] !== H) cur.target = targets[0];
      H.mp -= act.sk.mp;
      H.qi++;
      const ev = castHeal(H, act.sk, act.lvl, targets, pcts, heroes.filter(a => a.hp > 0 && !a.away));   // отрута — з усієї групи
      if (act.sk.hot) {                                 // розвилки «Тепле світло», «Тихі води»…: ще 2 раунди лікування (бафф із regen)
        for (const T of targets) if (T.hp > 0) T.buffs[act.id] = { effects: {}, turns: 2, lvl: act.lvl, regen: act.sk.hot * skillMul(H) };
        ev.text += `, ще 2 раунди по ${act.sk.hot}%`;
      }
      push(Object.assign(ev, { sound: "skill:" + act.id }));
      useSkill(H, act.id);
      return "done";
    }

    // Скільки ворогів зараз дістає героя T (для «Кам'яної шкіри»)
    const attackersOf = T => targetE().filter(E => dist(E, T) <= E.range).length;

    // Посилення: на себе, на союзників поруч (near) або на союзника під ударами (guard)
    function heroBuff(H, act) {
      const sk = act.sk;
      if (sk.blink) {
        // «Крок крізь тінь» Убивці: за спину найпораненішого ворога, наступний удар — точно крит
        const plan = blinkPlan(H, act);
        if (!plan) return false;
        H.mp -= sk.mp;
        H.qi++;
        startCdRounds(H, act);
        H.pos = plan.spot;
        H.sureCrit = true;
        cur.target = plan.E;
        push({ who: "hero", text: `${H.name} — «${sk.name}» (−${sk.mp} MP): зникає в тіні й з'являється за спиною «${plan.E.name}» — наступний удар точно критичний`,
               crit: false, sound: "skill:" + act.id });
        if (sk.blinkDodge) H.buffs[act.id] = { effects: { dodge: sk.blinkDodge }, turns: 2, lvl: act.lvl };   // розвилка «Тіньовий плащ»
        if (sk.blinkStrike) shadowHit(H, act, plan.E, { pct: sk.blinkStrike, sure: true });               // розвилка «Удар з тіні»
        return true;
      }
      if (sk.taunt) {
        // «Провокація» (пункт 4): ближні й танки ворогів, що дістають до героя, б'ють лише його
        H.mp -= sk.mp;
        H.qi++;
        startCdRounds(H, act);
        const turns = RPG.skillTurns(act.lvl, sk);
        H.buffs[act.id] = { effects: sk.tauntDef ? { defensePct: sk.tauntDef } : {}, turns, lvl: act.lvl, taunt: true,   // розвилки «Щит провокатора»,
          ...(sk.tauntAll ? { all: true } : {}), ...(sk.tauntRegen ? { regen: sk.tauntRegen } : {}) };                  //  «Виклик усім», «Світла провокація»
        push({ who: "hero", text: `${H.name} — «${sk.name}» (−${sk.mp} MP): викликає ${sk.tauntAll ? "усіх ворогів" : "ворогів ближнього бою"} на себе, ${turns} ходи` +
          (sk.tauntDef ? `, захист +${sk.tauntDef}%` : "") + (sk.tauntRegen ? `, лікування ${sk.tauntRegen}% щораунду` : ""), crit: false, sound: "skill:" + act.id });
        return true;
      }
      let targets = [H];
      if (sk.area === "near") targets = aliveH().filter(a => dist(a, H) <= (sk.reach || 1));   // розвилки «Гучний клич», «Стіна щитів» — радіус 2
      else if (sk.area === "guard") {
        const under = aliveH().map(a => ({ a, n: attackersOf(a) })).filter(x => x.n >= 2)
          .sort((x, y) => y.n - x.n || (x.a === H ? -1 : 0));
        if (under[0]) { targets = [under[0].a]; cur.target = under[0].a; }
        if (sk.guard2) {                                 // розвилка «Шкіра для двох»: ще наступний під ударами, інакше — на себе
          const second = under[1]?.a || H;
          if (!targets.includes(second)) targets.push(second);
        }
      }
      else if (sk.area === "group") targets = groupOf(H);
      else if (sk.area === "revive") {
        const T = reviveTarget(H, act);
        if (!T) return false;
        targets = [T]; cur.target = T;
      }
      H.mp -= sk.mp;
      H.qi++;
      startCdRounds(H, act);
      push(castBuff(H, act.id, sk, act.lvl, targets, heroes.filter(a => a.hp > 0 && !a.away)));
      if (sk.share) {                                    // розвилка «Заразна лють»: союзникам до 1 кл. — частка бонусу атаки, без штрафу
        const atk = Math.round(RPG.skillValue(sk.effects.attackPct, act.lvl) * (sk.powMul || 1) * sk.share) / 100;
        const allies = aliveH().filter(a => a !== H && dist(a, H) <= 1 && !a.buffs[act.id]);
        for (const a of allies) a.buffs[act.id] = { effects: { attackPct: atk }, turns: RPG.skillTurns(act.lvl, sk), lvl: act.lvl };
        if (allies.length) push({ who: "info", text: `Лють передається: ${allies.map(a => a.name).join(", ")} — атака +${atk}%`, actor: null, target: null });
      }
      if (sk.shadow) shadowStrike(H, act);
      return true;
    }

    // Вільна клітинка за спиною ворога E відносно героя H (для «Тіні» і «Кроку крізь тінь»); null — немає
    function behindSpot(H, E) {
      const busy = new Set(bodies().filter(x => x !== H).map(x => keyOf(x.pos)));
      // «Спина» — клітинки з боку ворога, протилежного розбійнику (поле велике, кути різні)
      const sr = Math.sign(E.pos.r - H.pos.r), sc = Math.sign(E.pos.c - H.pos.c);
      const behind = [];
      if (sr || sc) behind.push({ r: E.pos.r + sr, c: E.pos.c + sc });
      if (sc) behind.push({ r: E.pos.r, c: E.pos.c + sc }, { r: E.pos.r - 1, c: E.pos.c + sc }, { r: E.pos.r + 1, c: E.pos.c + sc });
      if (sr) behind.push({ r: E.pos.r + sr, c: E.pos.c }, { r: E.pos.r + sr, c: E.pos.c - 1 }, { r: E.pos.r + sr, c: E.pos.c + 1 });
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (dr || dc) behind.push({ r: E.pos.r + dr, c: E.pos.c + dc });
      return behind.find(p => inField(p) && !busy.has(keyOf(p)) && !walls.has(keyOf(p))) || null;
    }
    // «Крок крізь тінь»: найпораненіший ворог (частка HP) до blink клітинок, за спиною якого є вільна клітинка
    function blinkPlan(H, act) {
      const near = targetE().filter(T => dist(H, T) <= act.sk.blink)
        .sort((a, b) => a.hp / a.enemy.stats.hp - b.hp / b.enemy.stats.hp || a.hp - b.hp);
      for (const E of near) { const spot = behindSpot(H, E); if (spot) return { E, spot }; }
      return null;
    }
    // «Тінь» розбійника: за спину найслабшого ворога (до 3 кл.; розвилка «Довга тінь» — до 5) і отруйний удар
    function shadowStrike(H, act) {
      const sh = act.sk.shadow;
      const E = targetE().filter(T => dist(H, T) <= (sh.range || 3)).sort((a, b) => a.hp - b.hp)[0];
      if (!E) return;
      const spot = behindSpot(H, E);
      if (!spot) return;
      H.pos = spot;
      cur.target = E;
      shadowHit(H, act, E, { poison: sh });
    }
    // Удар з тіні по E: pct% атаки (× сила розвилки powMul); sure — точно крит і без ухилення (розвилка «Удар з тіні» Кроку крізь тінь),
    // poison — отрута «Тіні» { pct, turns, stun? } (розвилки «Чорна отрута», «Удар у потилицю»). Вбивство — досвід навички (пункт 16)
    function shadowHit(H, act, E, { pct = 100, sure = false, poison = null } = {}) {
      const h = heroNow(H);
      const es = E.enemy.stats;
      let text;
      if (!sure && roll(effDodge(es.dodge, h.accuracy), E, "dodge")) text = `${H.name} виринає з тіні за спиною «${E.name}», але той ухиляється`;
      else {
        const crit = sure || critRoll(H, h.crit);
        const raw = h.attack * pct / 100 * (act.sk.powMul || 1) * skillMul(H) * variance() * elemMul(H.weaponEl, E);
        const dmg = finishHit(mitigate(raw, enemyDefense(E)), crit, roll(es.blockPhys, E, "block"), critMul(H, E));
        E.hp = Math.max(0, E.hp - dmg);
        text = `${H.name} виринає з тіні за спиною «${E.name}»: ${dmg} шкоди${crit ? " (крит)" : ""}${leechTxt(leech(H, dmg))}`;
        if (E.hp > 0 && poison) {
          E.dot = { dmg: Math.max(1, Math.round(es.hp * poison.pct / 100 * poisonMul(H))), turns: poison.turns, poison: true, ...poisonTags(H) };
          text += `, отрута ${E.dot.dmg} × ${poison.turns} ходів`;
        }
        if (E.hp > 0 && poison?.stun && !(E.stunned > 0)) {
          const c = ccTry(H, E, poison.stun, "stun", false);
          if (c.ok) { E.stunned = ccLand(E, 1); text += `, «${E.name}» оглушений`; }
          else if (c.resisted) text += `, «${E.name}» встояв`;
        }
      }
      push({ who: "hero", text, crit: false, sound: "weapon:dagger" });
      if (E.hp <= 0 && foes.length > 1) push({ who: "info", text: `«${E.name}» переможений.`, sound: "death" });
      if (E.hp <= 0) { bloodTaste(H); useSkill(H, act.id, 1, true); }
    }
    // «Смак крові» Убивці: герой сам добив ворога — атака +% на кілька раундів (оновлюється з кожним вбивством)
    function bloodTaste(H) {
      for (const [id, lvl] of Object.entries(H.skillLevels)) {
        const sk = RPG.SKILLS?.[id];
        if (sk?.kind !== "passive" || !sk.onKill || lvl < 1 || H.hp <= 0) continue;
        const pct = RPG.skillValue(sk.onKill.attackPct, lvl);
        H.buffs[id] = { effects: { attackPct: pct }, turns: sk.onKill.turns, lvl };
        push({ who: "info", text: `${H.name} — «${sk.name}»: атака +${pct}% на ${RPG.roundsText ? RPG.roundsText(sk.onKill.turns) : sk.onKill.turns}`, actor: null, target: null });
      }
    }

    // Після кожної дії в раунді: лікар, що чекав, перевіряє знову. Хтось поранений — одразу лікує;
    // усі здорові, а інші герої вже походили — лікування пропускається, і лікар робить наступну дію з черги
    function answerWaitingHealers() {
      for (const H of aliveH()) {
        const act = H.healWait;
        if (!act || !going()) continue;
        if (H.mp < act.sk.mp || H.stun > 0) { delete H.healWait; continue; }
        const { targets } = healTargets(H, act);
        if (!targets.some(hurt) && !hurt(H) && !othersActed(H)) continue;   // ще чекає
        delete H.healWait;
        const was = { actor: cur.actor, target: cur.target };
        cur.actor = H; cur.target = null;
        if (heroHeal(H, act) === "skip") { H.qi++; heroAct(H); }
        cur.actor = was.actor; cur.target = was.target;
      }
    }

    // ---------- Друга професія Жреця: порятунок від загибелі ----------
    // Герой H щойно впав (hp 0): спершу оберіг «Відродження» (бафф revive), далі «Мученицький вінець» (свій, раз за прохід:
    // локації чи данжу, хоч скільки там боїв — рішення 2026-12-07; maze.js переносить martyrUsed між зонами).
    // Встає на тій самій клітинці; загибеллю не вважається (у підсумку бою він живий). Хелла (finish) — не рятує.
    function saveFromDeath(H) {
      if (reviveBanned()) return false;            // затяжний бій (LONG): з 80-го раунду відродження неможливе
      const rid = Object.keys(H.buffs).find(id => H.buffs[id].revive);
      let pct = 0, why = "";
      if (rid) {
        pct = H.buffs[rid].revive;
        why = `«${RPG.SKILLS[rid]?.name || rid}»`;
        delete H.buffs[rid];
      } else if (!H.martyrUsed) {
        const m = Object.entries(H.skillLevels).find(([id, l]) => l >= 1 && RPG.SKILLS?.[id]?.martyr);
        if (!m) return false;
        H.martyrUsed = true;
        pct = RPG.skillValue(RPG.SKILLS[m[0]].martyr, m[1]);
        why = `«${RPG.SKILLS[m[0]].name}»`;
      } else return false;
      H.hp = Math.max(1, Math.round(H.base.hp * pct / 100));
      if (rid) H.mp = Math.max(H.mp, Math.round(H.base.mp * pct / 100));
      H.stun = 0;
      push({ who: "info", text: `${H.name} падає, але знову встає — ${why}: ${H.hp} HP${rid ? `, ${Math.round(H.mp)} MP` : ""}`,
             actor: null, target: ref(H), heal: true, sound: "heal" });
      return true;
    }
    // «Ангел-хранитель» Єпископа: раз за бій кожен союзник, у якого після удару лишилось < 25% HP, одразу лікується.
    // Лише поки живий хтось із цією навичкою (найсильніша з них; лікування — з його «Силою навичок»)
    const ANGEL_BELOW = 0.25;
    function guardianAngel(H) {
      if (H.angelUsed || H.hp <= 0 || H.hp >= H.base.hp * ANGEL_BELOW || healNow <= 0) return;   // лікування вже не діє (LONG) — береже на потім
      const { v, from } = bestPassive("angel", heroes.filter(a => a.hp > 0));
      if (!v) return;
      H.angelUsed = true;
      const before = H.hp;
      H.hp = Math.min(H.base.hp, H.hp + Math.round(H.base.hp * v / 100 * skillMul(from) * healNow));
      push({ who: "info", text: `«${RPG.SKILLS.bishop_angel?.name || "Ангел-хранитель"}» (${from.name}) береже ${H.name}: +${H.hp - before} HP`,
             actor: null, target: ref(H), heal: true, sound: "heal" });
    }
    // «Відродження»: кому вішати оберіг — лише іншим героям, не собі (рішення 2026-12-07: соло Патріарх на собі
    // перемагав 98% босів світів 8–9; себе він рятує «Мученицьким вінцем»). Кого б'є найбільше ворогів; якщо таких
    // кілька або нікого не б'ють — ведучому групи (перший у групі), далі — найменше HP (частка). Лише ті, хто в бою,
    // живий, у ланцюжку обзору (лабіринт) і ще без цього оберегу. null — нікому (соло — навичка пропускається)
    function reviveTarget(H, act) {
      const chain = chainOf(H);
      const cand = aliveH().filter(T => T !== H && !T.buffs[act.id] && (!chain || chain.has(T)));
      if (!cand.length) return null;
      const n = new Map(cand.map(T => [T, attackersOf(T)]));
      const top = Math.max(...n.values());
      const most = cand.filter(T => n.get(T) === top);
      if (top > 0 && most.length === 1) return most[0];
      if (cand.includes(heroes[0])) return heroes[0];
      return (top > 0 ? most : cand).sort(byWound)[0];
    }
    // Бафф на всю групу (area "group"): усі в бою, у лабіринті — ланцюжок обзору
    const groupOf = H => { const chain = chainOf(H); return aliveH().filter(a => !chain || chain.has(a)); };
    // Перезарядка в раундах (cdRounds) — від раунду застосування
    const startCdRounds = (H, act) => { if (act.sk.cdRounds) H.cdRound[act.id] = H.roundNo + RPG.skillCdRounds(act.sk, act.lvl); };

    // --- Хід героя ---
    // Прокляття Шамана потойбіччя (kind: "curse"): кривавий ланцюг по площі / зелене полум'я на 3 ворогів
    function castCurse(H, act, target) {
      const sk = act.sk;
      const hit = [];
      if (sk.bleed) {
        const free = [];                                   // хто встояв проти коренів (рятівний кидок, пункт 2) або має імунітет
        for (const T of targetE().filter(T => dist(target, T) <= sk.area)) {
          if (sk.root) {
            if (ccTry(H, T, 100, "root", false).ok) T.rooted = Math.max(T.rooted, ccLand(T, sk.root));
            else free.push(`«${T.name}»`);
          }
          T.bleed = { dmg: Math.max(1, Math.round(T.enemy.stats.hp * sk.bleed.pct / 100 * elemMul(skillEl(H, sk) || "dark", T))), turns: sk.bleed.turns };
          hit.push(`«${T.name}»`);
        }
        return { who: "hero", text: `${H.name} — «${sk.name}» (−${sk.mp} MP): кривавий ланцюг сковує ${hit.join(", ")} — ` +
          `${sk.root} хід без руху, ${sk.bleed.pct}% здоров'я щоходу × ${sk.bleed.turns}` + (free.length ? `; не скуто: ${free.join(", ")}` : ""), crit: false };
      }
      if (sk.magDown) {
        const others = targetE().filter(T => T !== target).sort(() => Math.random() - 0.5).slice(0, sk.magDown.count - 1);
        for (const T of [target, ...others]) {
          T.magDown = { pct: sk.magDown.pct, turns: sk.magDown.turns };
          hit.push(`«${T.name}»`);
        }
        return { who: "hero", text: `${H.name} — «${sk.name}» (−${sk.mp} MP): мертвий вогонь роз'їдає захист ${hit.join(", ")} — ` +
          `маг. захист −${sk.magDown.pct}% на ${sk.magDown.turns} ходи`, crit: false };
      }
      return { who: "hero", text: `${H.name} — «${sk.name}»`, crit: false };
    }

    function heroTurn(H) {
      H.turnNo++;
      H.calling = null;                                    // поклик на допомогу (TACTIC_AI) — до наступного ходу героя
      if (H.ccImmune > 0) H.ccImmune--;                    // імунітет до контролю після оглушення (пункт 2)
      if (H.stun > 0) {
        H.stun--;
        const why = H.stunText;                          // контроль звичайного ворога (foeCc); без нього — слиз Короля слайма
        if (!H.stun) H.stunText = null;
        if (why) push({ who: "hero", text: `${H.name} ${why} ${why.endsWith("кригою") ? "й" : "і"} пропускає хід`, crit: false });
        else push({ who: "hero", text: `${H.name} ${H.g === "f" ? "застрягла" : "застряг"} у слизу й пропускає хід`, crit: false, sound: "squish" });
        return;
      }
      heroAct(H);
    }

    // ---------- Поведінка героя (TACTIC_AI угорі) ----------
    const isTank = U => U.tac?.role === "tank";
    // Натиск: стільки ворогів поруч або стільки різних ворогів, що били героя з його минулого ходу
    const pressOf = H => Math.max(targetE().filter(E => dist(E, H) <= 1).length, H.hitBy?.size || 0);
    // Ціль серед досяжних за «Першою ціллю» героя; null — ні до кого не дістає
    function heroTarget(H, list, reach) {
      const t = H.tac?.target;
      if (!t || t === "near") return nearestInReach(H, list, reach);
      const can = list.filter(T => canHitFrom(H.pos, T, reach));
      if (!can.length) return null;
      const byD = (a, b) => dist(H, a) - dist(H, b);
      if (t === "weak") return can.sort((a, b) => a.hp - b.hp || byD(a, b))[0];
      const dz = T => DANGER[T.enemy.role] || 0;
      return can.sort((a, b) => dz(b) - dz(a) || byD(a, b))[0];
    }
    // «Тримати стрій»: орієнтир — найближчий танк; без танка — союзник, найближчий до ворогів.
    // Орієнтир — лише той, хто сам не тримає стрій (інакше двоє чекали б одне одного); нікого — null («Уперед»)
    function lineAnchor(H) {
      const others = aliveH().filter(a => a !== H && a.tac?.move !== "line");
      const tanks = others.filter(isTank);
      if (tanks.length) return tanks.sort((a, b) => dist(H, a) - dist(H, b))[0];
      const es = awakeE();
      if (!others.length || !es.length) return null;
      const front = a => Math.min(...es.map(E => dist(a, E)));
      return others.sort((a, b) => front(a) - front(b) || dist(H, a) - dist(H, b))[0];
    }
    // Рух у строю: до клітинки, звідки дістає ворога, не далі lineDist від орієнтира; інакше — назад у стрій або чекати
    function holdLine(H, targets, reach) {
      const A = lineAnchor(H);
      if (!A) return false;
      const d = moveToward(H, targets, reach, { at: A.pos, max: TACTIC_AI.lineDist });
      if (d !== null) { push({ who: "hero", move: true, text: `${H.name} просувається, тримаючи стрій (до ворога ${d} кл.)`, crit: false }); return true; }
      if (dist(H, A) > TACTIC_AI.lineDist && moveToward(H, [A], 1) !== null) {
        push({ who: "hero", move: true, text: `${H.name} повертається в стрій до ${A.name}`, crit: false });
        return true;
      }
      push({ who: "hero", move: true, text: `${H.name} тримає стрій`, crit: false });
      return true;
    }
    // «Тримати дистанцію»: ворог поруч — відступ на клітинку, де поруч нікого, а когось ще дістає (як KITE ворогів)
    function heroKite(H, reach) {
      if (reach < 2 || H.turnNo - (H.kiteTurn ?? -99) < TACTIC_AI.kiteEvery) return false;
      const es = targetE();
      const near = p => Math.min(...es.map(E => cellDist(p, E.pos)));
      if (!es.length || near(H.pos) > 1) return false;
      const busy = new Set(bodies().filter(x => x !== H).map(x => keyOf(x.pos)));
      const seen = new Set([keyOf(H.pos)]);
      let layer = [H.pos], best = null, bestD = 1;
      for (let s = 0; s < 2; s++) {
        const next = [];
        for (const p of layer) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const q = { r: p.r + dr, c: p.c + dc }, k = keyOf(q);
          if (!inField(q) || seen.has(k) || walls.has(k) || busy.has(k)) continue;
          seen.add(k);
          next.push(q);
          const d = near(q);
          if (d > bestD && d <= reach && es.some(E => canHitFrom(q, E, reach))) { best = q; bestD = d; }
        }
        layer = next;
      }
      if (!best) return false;
      H.pos = { r: best.r, c: best.c };
      H.kiteTurn = H.turnNo;
      push({ who: "hero", move: true, text: `${H.name} відступає й тримає дистанцію (до ворога ${bestD} кл.)`, crit: false });
      return true;
    }
    // «Відступити до танка» під натиском: хід руху до танка (без танка — до союзника з найбільшим HP)
    function retreatToTank(H) {
      if (isTank(H) || H.turnNo - (H.retreatTurn ?? -99) < TACTIC_AI.retreatEvery) return false;
      const others = aliveH().filter(a => a !== H);
      const tanks = others.filter(isTank);
      const T = tanks.length ? tanks.sort((a, b) => dist(H, a) - dist(H, b))[0]
        : others.sort((a, b) => b.base.hp - a.base.hp || dist(H, a) - dist(H, b))[0];
      if (!T || dist(H, T) <= 1) return false;
      const was = keyOf(H.pos);
      if (moveToward(H, [T], 1) === null || keyOf(H.pos) === was) return false;
      H.retreatTurn = H.turnNo;
      push({ who: "hero", move: true, text: `${H.name} під натиском відступає до ${T.name}`, crit: false });
      return true;
    }
    // «Провокація» має сенс: героя ще не провокують, а поруч є кого (так само перевіряє heroDo)
    const tauntUseful = (H, sk) => !(AI.off || tauntOf(H) ||
      !targetE().some(E => (tauntable(E) || sk.tauntAll) && dist(E, H) <= Math.max(AI.tauntNear, sk.tauntAll ? E.range : 0)));
    // «Відповісти»: захисна навичка (щит, ухильність, провокація, захист поруч) чи удар по площі — що вже не діє на героя
    const answerSkill = (H, a) => a.type === "skill" && (
      (a.sk.kind === "buff" && !a.sk.blink && (a.sk.taunt ? tauntUseful(H, a.sk) : (a.sk.area === "near" || a.sk.area === "guard" ||
        ["defensePct", "magicDefensePct", "dodge"].some(k => a.sk.effects?.[k])) && !H.buffs[a.id])) ||
      (a.sk.kind === "attack" && (a.sk.spread || a.sk.splash)));
    function answerAt(H) {
      for (let k = 0; k < H.queue.length; k++) if (answerSkill(H, resolveAction(H, H.qi + k))) return H.qi + k;
      return null;
    }

    // ---------- Рядки черги з умовами (план «Тактика і друга група», етап 2; data/classes.js → QUEUE_WHEN) ----------
    // Щоходу спершу згори перевіряються рядки з умовою: перший, чия дія готова й має сенс, а умова справджується,
    // іде поза колом (місце в колі — H.qi — не зсувається). Інакше — коло з рядків «Завжди», як до етапу 2
    const HP_WHEN = { ally30: 30, ally50: 50, ally70: 70, me30: 30, me50: 50, me70: 70 };
    // Найближчий ворог з ознакою test, якого дія act дістає зараз; null — нікого
    const ruleFoe = (H, act, test) => {
      const reach = rangeOf(act, H);
      return targetE().filter(E => test(E) && canHitFrom(H.pos, E, reach)).sort((a, b) => dist(H, a) - dist(H, b))[0] || null;
    };
    // Умова when для дії act: true, ворог-ціль (умови з ціллю: бос чи чемпіон, хілер ворога) або false
    function whenHolds(H, when, act) {
      const p = HP_WHEN[when];
      if (p) return when.startsWith("me") ? H.hp < H.base.hp * p / 100 : groupOf(H).some(T => T.hp < T.base.hp * p / 100);
      switch (when) {
        case "start": return H.turnNo <= 2;
        case "press": return (H.pressNow || 0) >= TACTIC_AI.press;
        case "crowd": { const reach = rangeOf(act, H); return targetE().filter(E => canHitFrom(H.pos, E, reach)).length >= 3; }
        case "boss": return ruleFoe(H, act, E => E.enemy.boss || E.champion) || false;
        case "healer": return ruleFoe(H, act, E => E.enemy.role === "healer") || false;
        case "phase": return foes.some(E => E.enemy.boss && E.hp > 0 && E.phaseRound != null && round - E.phaseRound <= 1);
        case "cc": return groupOf(H).some(T => T.stun > 0);
      }
      return false;
    }
    // Чи має дія сенс зараз (як пропуски в колі): лікувати є кого (з «Очищенням» — і оглушених), «Відродження» — є на кого,
    // «Крок крізь тінь» — є куди, «Провокація» — є кого провокувати; бафф на собі ще не діє
    function ruleUseful(H, act) {
      if (act.type !== "skill") return true;
      const sk = act.sk;
      if (sk.kind === "heal") {
        if (healNow <= 0) return false;
        const need = T => hurt(T) || (sk.cleanse && T.hp > 0 && (T.stun > 0 || T.venom?.turns > 0));
        return healTargets(H, act).targets.some(need) || hurt(H);
      }
      if (sk.area === "revive") return !reviveBanned() && !!reviveTarget(H, act);
      if (sk.blink) return !!blinkPlan(H, act);
      if (sk.taunt) return tauntUseful(H, sk);
      if (sk.kind === "buff" && sk.area !== "guard") return !H.buffs[act.id];
      return true;
    }
    // Перший рядок з умовою, що спрацює зараз: { act, when, target } або null
    function pickRule(H) {
      for (const r of H.rules || []) {
        const act = actionOf(H, r.action);
        if (!act || !ruleUseful(H, act)) continue;
        const hit = whenHolds(H, r.when, act);
        if (hit) return { act, when: r.when, target: hit === true ? null : hit };
      }
      return null;
    }
    // Хід за рядком з умовою: без відступу «Тримати дистанцію» (як «Відповісти»), коло черги не зсувається
    function heroRule(H, p) {
      const keep = H.qi;
      p.act.rule = true;
      push({ who: "hero", move: true, text: `${H.name} діє за умовою «${RPG.QUEUE_WHEN?.[p.when]?.name || p.when}»`, crit: false });
      if (p.act.type === "skill" && p.act.sk.kind === "heal") {
        if (heroHeal(H, p.act) !== "done") { H.qi = keep; heroDo(H, false, true); return; }
      } else heroUse(H, p.act, true, p.target);
      H.qi = keep;
    }

    // Хід героя: спершу поведінка під натиском, далі — дія з черги (heroDo)
    function heroAct(H) {
      const T = H.tac;
      H.calling = null;
      const n = pressOf(H);
      H.pressNow = n;                                      // для умови рядка «Під натиском» (whenHolds)
      const by = H.hitBy;
      H.hitBy = null;
      if (!T || n < TACTIC_AI.press) return heroDo(H);
      if (T.press === "call") {
        const help = aliveH().some(a => a !== H && (isTank(a) || a.tac?.role === "healer"));
        if (help) {
          H.calling = [...new Set([...(by || []), ...targetE().filter(E => dist(E, H) <= 1)])].filter(E => E.hp > 0);
          push({ who: "hero", move: true, text: `${H.name} під натиском (${n}) кличе на допомогу`, crit: false });
        }
        return heroDo(H);
      }
      const rule = pickRule(H);                            // рядок з умовою — раніше за відступ до танка й «Відповісти»
      if (rule) return heroRule(H, rule);
      if (T.press === "tank") return retreatToTank(H) ? undefined : heroDo(H);
      const at = answerAt(H);
      if (at === null || at === H.qi) return heroDo(H, at !== null);
      const keep = H.qi;
      H.qi = at;
      push({ who: "hero", move: true, text: `${H.name} під натиском (${n}) відповідає поза чергою`, crit: false });
      heroDo(H, true);
      H.qi = keep;
    }

    // Дія героя з черги. Пропущене лікування (heroHeal → "skip") минає, і береться наступна дія.
    // answer — дія «Відповісти» під натиском (без відступу «Тримати дистанцію»); noRules — без рядків з умовами
    function heroDo(H, answer = false, noRules = false) {
      if (!answer && !noRules) { const p = pickRule(H); if (p) return heroRule(H, p); }
      let act = { type: "attack" };
      for (let i = 0; i < H.queue.length; i++) {
        const a = resolveAction(H);
        if (a.type === "skill" && a.sk.kind === "heal") {
          if (heroHeal(H, a) === "skip") { H.qi++; continue; }
          return;
        }
        if (a.type === "skill" && a.sk.area === "revive" && (reviveBanned() || !reviveTarget(H, a))) { H.qi++; continue; }   // оберіг уже на всіх або відродження вже неможливе
        if (a.type === "skill" && a.sk.blink && !blinkPlan(H, a)) { H.qi++; continue; }                  // нікого поруч — далі з черги
        if (a.type === "skill" && a.sk.taunt && !tauntUseful(H, a.sk)) { H.qi++; continue; }
        act = a;
        break;
      }
      heroUse(H, act, answer);
    }
    // Виконати дію act (не лікування): бафф, удар чи рух до цілі. forced — ціль, яку обрала умова рядка (бос, хілер ворога)
    function heroUse(H, act, answer = false, forced = null) {
      if (act.type === "skill" && act.sk.kind === "buff") { if (heroBuff(H, act)) useSkill(H, act.id); return; }
      const reach = rangeOf(act, H);
      const tac = H.tac;
      if (tac?.move === "range" && !answer && heroKite(H, reach)) return;
      // танк іде на поклик: б'є тих, хто тисне на союзника (TACTIC_AI → «Покликати на допомогу»)
      const called = isTank(H) ? [...new Set(aliveH().filter(a => a !== H && a.calling).flatMap(a => a.calling))]
        .filter(E => targetE().includes(E)) : [];
      let target = (forced && targetE().includes(forced) && canHitFrom(H.pos, forced, reach) ? forced : null) ||
        (called.length ? nearestInReach(H, called, reach) : null) || heroTarget(H, targetE(), reach);
      if (!target && reach > 1) target = nearestInReach(H, aliveE().filter(f => f.asleep && !(f.frozen > 0) && sees(H, f)), reach);
      if (!target) {
        if (!targetE().length) { push({ who: "hero", move: true, text: `${H.name} чекає, поки розтане крига`, crit: false }); return; }
        let goal = targetE();
        if (called.length) goal = called;
        else if (tac?.target === "danger" && tac.move === "advance") {
          const dz = goal.filter(E => DANGER[E.enemy.role]);
          if (dz.length) goal = dz;
        }
        if (!called.length && (tac?.move === "line" || (tac?.move === "range" && reach < 2)) && holdLine(H, goal, reach)) return;
        let d = moveToward(H, goal, reach);
        if (d === null && goal.length < targetE().length) d = moveToward(H, targetE(), reach);
        if (d !== null) push({ who: "hero", move: true, text: `${H.name} просувається вперед (до ворога ${d} кл.)`, crit: false });
        else push({ who: "hero", move: true, text: `${H.name} чекає — шлях уперед зайнятий`, crit: false });
        return;
      }
      cur.target = target;
      H.qi++;
      const before = new Set(aliveE());
      if (act.type === "skill" && act.sk.cooldown) H.cdUntil[act.id] = H.turnNo + act.sk.cooldown + 1;
      if (act.type === "skill") startCdRounds(H, act);
      if (act.type === "skill" && act.sk.kind === "curse") {
        H.mp -= act.sk.mp;
        push(Object.assign(castCurse(H, act, target), { sound: "dark" }));
        useSkill(H, act.id);
        return;
      }
      if (act.type === "skill") {
        H.mp -= act.sk.mp;
        const sk = act.sk;
        const pool = sk.spread === "adjacent" ? targetE().filter(T => dist(H, T) <= (sk.reach || 1))   // розвилка «Широкий вихор» — до 2 кл.
          : (sk.spread === "target" || sk.splash) ? targetE().filter(T => dist(target, T) <= (sk.splash || 1))
          : [target];
        // Розвилка «+1 ворог поруч» (chain): вороги до 1 кл. від цілі, спершу найслабші
        const chained = sk.chain ? targetE().filter(T => T !== target && !pool.includes(T) && dist(target, T) <= 1)
          .sort((a, b) => a.hp - b.hp).slice(0, sk.chain.n) : [];
        const ev = skillAttack(H, target, sk, act.lvl, pool, chained);
        if (sk.healShare && ev.dealt > 0) {
          // «Кара й милість»: частка завданої шкоди лікує найпораненішого союзника (у лабіринті — з ланцюжка обзору)
          const W = groupOf(H).filter(hurt).sort(byWound)[0];
          if (W) {
            const before = W.hp;
            W.hp = Math.min(W.base.hp, W.hp + Math.round(ev.dealt * sk.healShare / 100 * healNow));
            ev.text += `; милість: ${W === H ? "собі" : W.name} +${W.hp - before} HP`;
          }
        }
        delete ev.dealt;
        push(Object.assign(ev, { sound: "skill:" + act.id }));
        useSkill(H, act.id, [...before].filter(T => T.hp <= 0).length);
      }
      else if (act.type === "spell") push(spellAttack(H, target));
      else push(basicAttack(H, target));
      if (foes.length > 1) for (const T of before) if (T.hp <= 0) push({ who: "info", text: `«${T.name}» переможений.`, sound: "death" });
      if ([...before].some(T => T.hp <= 0)) bloodTaste(H);
    }

    // --- Хід ворога ---
    // ---------- Загрози ворогів (THREAT_AI угорі) ----------
    // Перший раунд бою: які загрози тут є — рядок журналу на кожну (значки з підказками — в описі локації й данжу)
    function threatIntro() {
      const seen = new Map();
      for (const f of foes) for (const t of f.threats || []) if (!seen.has(t)) seen.set(t, f.name);
      const T = RPG.THREATS || {};
      for (const [t, who] of seen) push({ who: "info", text: `Загроза: ${T[t]?.icon || "⚠"} ${T[t]?.name || t} — «${who}».` });
    }
    // «Стихійна аура»: хвиля стихії ворога E по всіх героях у бою — mult × сила (більша з атаки й магії) × опір стихії,
    //   проти магічного захисту; не добиває (лишає 1 HP)
    function auraPulse(E) {
      const es = E.enemy.stats;
      const power = Math.max(es.magic || 0, es.attack || 0) * THREAT_AI.aura.mult * foeDmgMul(E, true);
      const parts = [];
      for (const H of aliveH()) {
        const raw = Math.max(1, Math.round(mitigate(power * heroElemTake(H, E) * variance(), heroNow(H).magicDefense)));
        const dmg = Math.min(H.hp - 1, heroTakes(H, raw, true));
        if (dmg <= 0) continue;
        H.hp -= dmg;
        parts.push(`${H.name} −${dmg}`);
      }
      const el = RPG.ELEMENTS?.[E.element];
      if (parts.length) push({ who: "enemy", text: `${E.name} — «Стихійна аура»${el ? ` (${el.icon} ${el.name})` : ""}: ${parts.join(", ")}`, crit: false, sound: "dark" });
    }
    // Вільна клітинка для піднятого ворога: його власна або найближча вільна в радіусі 3; null — немає
    function freeCellNear(p) {
      const busy = new Set(bodies().map(x => keyOf(x.pos)));
      for (let r = 0; r <= 3; r++) for (let dr = -r; dr <= r; dr++) for (let dc = -r; dc <= r; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== r) continue;
        const q = { r: p.r + dr, c: p.c + dc }, k = keyOf(q);
        if (inField(q) && !walls.has(k) && !busy.has(k)) return q;
      }
      return null;
    }
    // «Цілитель ворога»: підняти полеглого союзника (не приспішника; кожного — раз за бій) або полікувати найпораненішого
    //   (і себе); false — нікого (тоді звичайний хід). Отрута Отруйника й затяжний бій слабять, як і лікування хілерів
    function menderAct(E) {
      const M = THREAT_AI.mender;
      if (healNow <= 0) return false;
      const mender = f => !!f.threats?.has("mender");     // себе й інших цілителів не лікує й не піднімає: убитий першим — не встане
      const fallen = foes.find(f => f !== E && f.hp <= 0 && !f.minion && !f.revived && !mender(f));
      const at = fallen ? freeCellNear(fallen.pos) : null;
      if (fallen && at) {
        Object.assign(fallen, { revived: true, pos: at, dot: null, bleed: null, vstacks: [], stunned: 0, frozen: 0, rooted: 0 });
        if (fallen.asleep) fallen.asleep = false;
        fallen.hp = Math.max(1, Math.round(fallen.enemy.stats.hp * M.revive * healNow));
        push({ who: "enemy", text: `${E.name} піднімає полеглого «${fallen.name}»: +${fallen.hp} HP`, crit: false, sound: "heal" });
        return true;
      }
      const ally = aliveE().filter(A => A !== E && !mender(A) && A.hp < A.enemy.stats.hp * 0.9)
        .sort((x, y) => x.hp / x.enemy.stats.hp - y.hp / y.enemy.stats.hp)[0];
      if (!ally) return false;
      const max = ally.enemy.stats.hp, before = ally.hp;
      ally.hp = Math.min(max, ally.hp + Math.max(1, Math.round(max * (ally.enemy.boss ? M.bossHeal : M.heal) * healMulOf(ally) * healNow)));
      push({ who: "enemy", text: `${E.name} лікує «${ally.name}»: +${ally.hp - before} HP`, crit: false, sound: "heal" });
      return true;
    }
    // «Отрута й прокляття»: удар ворога, що влучив по живому героєві H, отруює його (строк — заново)
    function venomHit(H, ev) {
      if (H.hp <= 0 || ev.sound === "miss" || H.venomGuard > 0) return;   // щойно очищений — не чіпляється
      const V = THREAT_AI.venom;
      H.venom = { turns: V.turns, pct: V.pct, cut: V.healCut };
      ev.text += `; ${H.name} ${H.g === "f" ? "отруєна" : "отруєний"}`;
    }

    function enemyTurn(E, firstInRound) {
      if (E.asleep) return;
      if (E.ccImmune > 0) E.ccImmune--;                    // імунітет до контролю після нього (пункт 2)
      if (E.stunned > 0) {
        E.stunned--;
        push({ who: "enemy", text: `«${E.name}» оглушений і пропускає хід`, crit: false });
        return;
      }
      if (E.frozen > 0) {
        E.frozen--;
        push({ who: "enemy", text: E.frozen > 0 ? `«${E.name}» скутий кригою й пропускає хід`
                                                : `«${E.name}» пропускає хід — крига починає танути`, crit: false });
        return;
      }
      if (firstInRound && E.dot && E.dot.turns > 0) {
        E.hp = Math.max(0, E.hp - E.dot.dmg);
        E.dot.turns--;
        push({ who: "hero", text: `Отрута / вогонь: ${E.dot.dmg} шкоди «${E.name}»`, crit: false, sound: "hit" });
        if (E.hp <= 0) { if (foes.length > 1) push({ who: "info", text: `«${E.name}» переможений.`, sound: "death" }); return; }
      }
      if (firstInRound && E.bleed && E.bleed.turns > 0) {
        E.hp = Math.max(0, E.hp - E.bleed.dmg);
        E.bleed.turns--;
        push({ who: "hero", text: `Кривавий ланцюг: ${E.bleed.dmg} шкоди «${E.name}»`, crit: false, sound: "hit" });
        if (E.hp <= 0) { if (foes.length > 1) push({ who: "info", text: `«${E.name}» переможений.`, sound: "death" }); return; }
      }
      if (firstInRound && E.vstacks?.length) {
        // Стаки отрути Отруйника: кожен — % макс. здоров'я (бос і чемпіон боса — VENOM.boss, решта — VENOM.normal) × «Чаша Сігюн» того, хто наклав
        const V = RPG.VENOM || { normal: 3, boss: 1 }, pct = E.enemy.boss ? V.boss : V.normal, n = E.vstacks.length;
        let sum = 0;
        for (const st of E.vstacks) sum += Math.max(1, Math.round(E.enemy.stats.hp * pct / 100 * (st.mul || 1)));
        E.vstacks = E.vstacks.filter(st => --st.turns > 0);
        E.hp = Math.max(0, E.hp - sum);
        push({ who: "hero", text: `Отрута (×${n}): ${sum} шкоди «${E.name}»`, crit: false, sound: "hit" });
        if (E.hp <= 0) { if (foes.length > 1) push({ who: "info", text: `«${E.name}» переможений.`, sound: "death" }); return; }
      }
      const rootedNow = E.rooted > 0;                    // «Зв'язані кров'ю»: цей хід без руху
      if (rootedNow) E.rooted--;
      E.turn++;
      const inReach = () => pickTarget(E);           // ціль за роллю (пункт 4)
      const hit = E.threats?.has("venom") ? (H, ev) => { venomHit(H, ev); foeHit(H, ev); } : foeHit;
      if (E.threats) {                               // загрози «Тактика» (THREAT_AI): аура й цілитель — поза ходом (на додачу)
        const A = THREAT_AI.aura;
        if (E.threats.has("aura") && E.turn % A.every === A.at % A.every) auraPulse(E);
        if (E.threats.has("mender") && E.turn % THREAT_AI.mender.every === 0) menderAct(E);
        if (E.threats.has("crush") && E.turn % THREAT_AI.crush.every === 0) E.crushReady = true;
      }

      // Хілер (data/enemies.js → role: "healer"): кожен 3-й свій хід лікує найпораненішого монстра групи (і себе)
      if (E.enemy.role === "healer" && E.turn % 3 === 0) {
        const cost = Math.max(1, Math.round((E.enemy.stats.mp || 0) * ENEMY_HEAL.mpPct));
        const ally = aliveE().filter(A => A.hp < A.enemy.stats.hp * ENEMY_HEAL.below)
          .sort((x, y) => x.hp / x.enemy.stats.hp - y.hp / y.enemy.stats.hp)[0];
        if (ally && E.mp >= cost && healNow > 0) {
          E.mp -= cost;
          const before = ally.hp;
          const cut = healMulOf(ally) < 1;
          ally.hp = Math.min(ally.enemy.stats.hp, ally.hp + Math.round(ally.enemy.stats.hp * ENEMY_HEAL.pct * healMulOf(ally) * healNow));
          push({ who: "enemy", text: `${E.name} лікує ${ally === E ? "себе" : `«${ally.name}»`} (−${cost} MP): +${ally.hp - before} HP${cut ? " (отрута заважає)" : ""}`, crit: false, sound: "heal" });
          return;
        }
      }

      // Навички боса: кожен 3-й власний хід (з першої фази — кожен 2-й, BOSS), по черзі
      const skills = E.enemy.skills || [];
      if (skills.length && E.turn % (E.phase > 0 && !BOSS.off ? BOSS.phaseEvery : BOSS.every) === 0) {
        E.skillNo = (E.skillNo || 0) + 1;                // котра це черга навичок (щоразу наступна — як раніше за E.turn / 3)
        const sk = skills[(E.skillNo - 1) % skills.length];
        if (E.mp >= sk.mp && !(sk.kind === "heal" && healNow <= 0)) {   // лікування вже не діє (LONG) — звичайна атака
          if (sk.kind === "heal") {
            E.mp -= sk.mp;
            const before = E.hp;
            const cut = healMulOf(E) < 1;
            E.hp = Math.min(E.enemy.stats.hp, E.hp + Math.round(E.enemy.stats.hp * sk.healPct * healMulOf(E) * healNow));
            push({ who: "enemy", text: `${E.name} — «${sk.name}» (−${sk.mp} MP): відновлює ${E.hp - before} HP${cut ? " (отрута заважає)" : ""}`, crit: false, sound: "heal" });
            return;
          }
          const H = inReach();
          if (H) {
            const ev = enemyMagicHit(E, H, sk.name, sk.mp, sk.mult || 1);
            if (sk.kind === "stun" && H.hp > 0) {
              // рятівний кидок героя (пункт 2): навчальний бос світу 1 — без кидка
              const c = RPG.enemyWorld?.[E.id] === 0 ? { ok: !(H.ccImmune > 0) } : ccTry(E, H, 100, "skill:stun", false);
              if (c.ok) { H.stun = ccLand(H, 1); H.stunText = null; ev.text += `, ${H.name} ${H.g === "f" ? "застрягла" : "застряг"} у слизу й пропустить хід`; }
              else if (c.resisted) ev.text += `, але ${H.name} опирається оглушенню${c.lucky ? ` — ${LUCK_B.tag}!` : ""}`;
            }
            hit(H, ev);
            return;
          }
        }
      }

      // Дальник чи маг поруч із героєм — відступає (KITE)
      if (!rootedNow) {
        const d = kiteStep(E);
        if (d !== null) { push({ who: "enemy", move: true, text: `${E.name} відступає (до героя ${d} кл.)`, crit: false }); return; }
      }
      // Вбивця: своя ціль (лікар / маг / дальник з найменшим HP), іде до неї в обхід
      let H = null;
      if (isAssassin(E)) {
        const T = assassinPrey(E);
        if (T && canHitFrom(E.pos, T, E.range || 1)) H = T;
        else if (T && !rootedNow) {
          const jump = E.threats?.has("ambush") && !E.leapt ? leapTo(E, T) : null;   // «Засідка»: уперше — стрибок до цілі
          if (jump) {
            E.leapt = true;
            E.pos = jump;
            push({ who: "enemy", move: true, text: `${E.name} вистрибує із засідки до ${T.name}`, crit: false });
            return;
          }
          const d = moveToward(E, [T], E.range || 1);
          if (d !== null) { push({ who: "enemy", move: true, text: `${E.name} крадеться до ${T.name} (${d} кл.)`, crit: false }); return; }
        }
      }
      if (!H) H = inReach();
      if (!H && rootedNow) {
        push({ who: "enemy", text: `«${E.name}» скутий кривавим ланцюгом і не може зрушити з місця`, crit: false });
        return;
      }
      if (!H) {
        const d = moveToward(E, aliveH(), E.range || 1);
        if (d !== null) push({ who: "enemy", move: true, text: `${E.name} наближається (до героя ${d} кл.)`, crit: false });
        return;
      }
      // «Нищівний удар» (THREAT_AI): готовий — замість звичайного удару; «Провокація» забирає його від будь-якого ворога
      if (E.crushReady) {
        E.crushReady = false;
        const T = aliveH().filter(X => tauntOf(X) && canHitFrom(E.pos, X, E.range || 1)).sort((a, b) => dist(E, a) - dist(E, b))[0] || H;
        hit(T, foeCc(E, T, enemyPhysHit(E, T, "Нищівний удар", THREAT_AI.crush.mult)));
        return;
      }
      // «Засідка»: удар по задньому ряду ×mult; танк чи вбивця поруч із ціллю перехоплює його (звичайної сили)
      let k = 1, cover = "";
      if (E.threats?.has("ambush") && backLine(H)) {
        const G = ambushGuard(H);
        if (G) { cover = `${G.name} прикриває ${H.name}: `; H = G; } else k = THREAT_AI.ambush.mult;
      }
      const lead = ev => {
        if (cover) ev.text = cover + ev.text;
        if (k > 1 && ev.sound !== "miss") ev.text += ` (удар із засідки ×${String(k).replace(".", ",")})`;
        return ev;
      };
      const sp = E.enemy.spell;
      if (sp && E.mp >= sp.mp && roll((sp.chance ?? 0.4) * 100, E, "spell")) { hit(H, foeCc(E, H, lead(enemyMagicHit(E, H, sp.name, sp.mp, sp.mult * k)))); return; }
      const mv = E.move;
      if (mv && roll((mv.chance || 0) * 100, E, "move")) { hit(H, foeCc(E, H, lead(enemyPhysHit(E, H, mv.name, mv.mult * k)))); return; }
      hit(H, foeCc(E, H, lead(enemyPhysHit(E, H, null, k))));
    }

    // Удар ворога по герою H (подія ev): у журнал; якщо герой упав — порятунок від загибелі, інакше «Ангел-хранитель»
    function foeHit(H, ev) {
      cur.target = H;
      if (cur.actor?.side === "enemy") (H.hitBy ||= new Set()).add(cur.actor);   // натиск (TACTIC_AI)
      push(ev);
      if (H.hp <= 0) { if (!saveFromDeath(H) && multi && aliveH().length) push({ who: "info", text: `${H.name} падає без сил…` }); }
      else guardianAngel(H);
    }

    // ---------- Фази боса, реакції, лють і затяжний бій (BOSS, LONG — угорі файлу; пункт 5 плану) ----------
    const reviveBanned = () => !LONG.off && round >= LONG.noReviveFrom;
    const PHASE_WORD = ["", "другу", "третю", "четверту", "п'яту"];
    // Початок раунду: лікування слабшає (LONG), боси лютують (BOSS.enrage)
    function longRound() {
      healNow = 1 - healCutAt(round) / 100;
      if (!LONG.off) {
        const cut = LONG.healCut.find(([from]) => round === from);
        if (cut) push({ who: "info", text: cut[1] >= 100 ? "Бій затягнувся: лікування більше не діє, відродження неможливе."
                                                         : `Бій затягнувся: лікування слабшає на ${cut[1]}%.` });
      }
      if (BOSS.off || calm) return;   // Легкий режим — без люті
      const R = BOSS.enrage, pct = round < R.from ? 0 : Math.min(R.max, Math.floor(round / R.every) * R.step);
      for (const E of foes) {
        if (!E.enemy.boss || E.hp <= 0 || pct <= (E.enrage || 0)) continue;
        E.enrage = pct;
        if (!E.asleep) push({ who: "enemy", text: `${E.name} лютує: +${pct}% атаки й магії`, crit: false, actor: ref(E), target: null });
      }
    }
    // Бос E може відповісти поза чергою: живий, не спить, не оглушений і не скутий, цього раунду ще не відповідав (Легкий режим — ніколи)
    const canReact = E => !calm && E.enemy.boss && E.hp > 0 && !E.asleep && !(E.stunned > 0) && !(E.frozen > 0) && E.reactRound !== round;
    // Після кожного ходу (u — хто ходив): переходи фаз, помста за союзника, кругова атака
    function bossAfterSlot(u) {
      if (BOSS.off || !going()) return;
      for (const E of foes) {
        if (!E.enemy.boss || E.hp <= 0) continue;
        const ph = RPG.bossPhases ? RPG.bossPhases(E.id) : [];
        const n = ph.filter(p => E.hp <= E.enemy.stats.hp * p / 100).length;
        if (n <= (E.phase || 0)) continue;
        const first = !E.phase;
        E.phase = n;
        E.phaseRound = round;                                // умова рядка черги «Бос у новій фазі» (whenHolds)
        push({ who: "enemy", text: `${E.name} входить у ${PHASE_WORD[n] || n + 1 + "-у"} фазу: +${n * BOSS.phasePct}% атаки й магії${first ? ", навички частіше" : ""}`,
               crit: false, actor: ref(E), target: null, sound: "dark" });
      }
      const fallen = foes.filter(f => f.hp <= 0 && !f.fallen && !f.enemy.boss);
      for (const f of fallen) {
        f.fallen = true;
        const E = foes.find(canReact);
        if (!E) continue;
        E.reactRound = round;
        E.revengeTill = E.turn + BOSS.revenge.turns;
        push({ who: "enemy", text: `${E.name} мститься за «${f.name}»: +${BOSS.revenge.pct}% атаки на ${BOSS.revenge.turns} ходи`, crit: false, actor: ref(E), target: null });
      }
      if (u.side !== "hero" || !going()) return;
      for (const E of foes) {
        if (!canReact(E)) continue;
        const near = aliveH().filter(H => dist(H, E) <= 1);
        if (near.length < BOSS.sweep.near) continue;
        E.reactRound = round;
        push({ who: "enemy", text: `${E.name} відповідає круговою атакою: поруч ${near.length} героїв`, crit: false, actor: ref(E), target: null });
        cur.actor = E;
        for (const H of near) if (H.hp > 0) foeHit(H, enemyPhysHit(E, H, "Кругова атака", BOSS.sweep.mult));
        cur.actor = cur.target = null;
        if (!going()) return;
      }
    }

    let round = 0;
    let queue = null, nowT = 0, roundLow = 1;     // черга слотів поточного раунду (null — між раундами)
    // Герой i, що був поза зоною (opts.away), вступає в бій (pos — його клітинка). Посеред раунду
    // отримує решту своїх ходів цього раунду (ходів за смугою — як у roundSchedule, лише ті, що ще попереду)
    function join(i, pos) {
      const H = heroes[i];
      if (!H || !H.away || H.hp <= 0) return false;
      H.away = false;
      if (pos) H.pos = { r: pos.r, c: pos.c };
      push({ who: "info", text: `${H.name} вступає в бій`, actor: null, target: null });
      if (queue) {
        const speed = speedOf(H), turns = Math.min(MAX_TURNS, Math.max(1, speedBand(speed) - roundLow + 1));
        for (let n = 1; n <= turns; n++) if (n / turns >= nowT) queue.push({ u: H, t: n / turns, n, hero: true, idx: 100 + i, speed });
        queue.sort(slotOrder);
      }
      if (opts.asleep) wakeByHeroes();
      return true;
    }
    // Один раунд бою
    function runRound() {
      round++;
      for (const h of heroes) h.roundNo = round;
      push({ who: "round", text: `Раунд ${round} · до найближчого ворога ${minDist()} кл.` });
      if (round === 1) threatIntro();      // загрози «Тактика» в цьому бою (THREAT_AI)
      longRound();                         // затяжний бій і лють босів (пункт 5)
      const acted = new Set();
      roundActed = acted;
      queue = roundSchedule([...aliveH(), ...awakeE()]);
      roundLow = Math.min(...queue.map(x => speedBand(x.speed)));
      while (queue.length) {
        const slot = queue.shift();
        if (!going()) break;
        const u = slot.u;
        if (u.hp <= 0 || u.away) continue;
        nowT = slot.t;
        const sleepers = opts.asleep ? foes.filter(x => x.asleep).map(x => [x, x.hp]) : null;
        cur.actor = u; cur.target = null;
        const bossHp = u.side === "hero" ? foes.map(f => (f.enemy.boss && f.hp > 0 ? f.hp : null)) : null;   // правило босів (пункт 4)
        if (u.side === "hero") heroTurn(u);
        else enemyTurn(u, !acted.has(u));
        if (bossHp) foes.forEach((f, i) => { const d = bossHp[i] == null ? 0 : bossHp[i] - Math.max(0, f.hp); if (d > 0) (f.dmgBy ||= new Map()).set(u, (f.dmgBy.get(u) || 0) + d); });
        const hitNow = cur.target;
        cur.actor = cur.target = null;
        acted.add(u);
        if (sleepers) {                    // атакований сплячий будить свою зону; герой у зоні — теж
          for (const [x, hp] of sleepers) if (x.asleep && (x.hp < hp || hitNow === x)) wake(x, "атака");
          wakeByHeroes();
        }
        bossAfterSlot(u);                  // фази, помста, кругова атака босів (пункт 5)
        answerWaitingHealers();            // лікар, що чекав, перевіряє поранених знову
        if (opts.afterSlot) opts.afterSlot(api);
      }
      queue = null;
      // Отрута «Отрути й прокляття» (THREAT_AI): pct% макс. HP героя за раунд, не добиває
      if (going()) for (const h of heroes) {
        if (h.venomGuard > 0) h.venomGuard--;
        if (!(h.venom?.turns > 0) || h.hp <= 0 || h.away) continue;
        const before = h.hp;
        h.hp = Math.max(1, h.hp - Math.max(1, Math.round(h.base.hp * h.venom.pct / 100)));
        if (--h.venom.turns <= 0) h.venom = null;
        if (h.hp < before) push({ who: "enemy", text: `Отрута: ${h.name} −${before - h.hp} HP`, crit: false, sound: "hit" });
      }
      // Відновлення HP / MP героїв: 1 раунд = 1 секунда (character.js → regenPerSecond); дробові частки накопичуються
      if (going()) for (const h of heroes) {
        if (h.hp <= 0 || h.away) continue;
        const rg = h.regen || (h.regen = RPG.regenPerSecond ? RPG.regenPerSecond(h.base) : { hp: 0, mp: 0 });
        h.rgHp = (h.rgHp || 0) + rg.hp * healNow * venomMul(h); h.rgMp = (h.rgMp || 0) + rg.mp * (RPG.MANA?.battleRegen ?? 1);   // затяжний бій (LONG) — HP слабше; мана в бою — частка MANA.battleRegen
        const dh = Math.floor(h.rgHp), dm = Math.floor(h.rgMp);
        if (dh > 0) { h.hp = Math.min(h.base.hp, h.hp + dh); h.rgHp -= dh; }
        if (dm > 0) { h.mp = Math.min(h.base.mp, h.mp + dm); h.rgMp -= dm; }
      }
      // …і живих ворогів: stats.hpRegen / mpRegen — від атрибутів прихованих речей (monstergear.js → applyGear) + % від максимуму
      if (going()) for (const E of foes) {
        if (E.hp <= 0) continue;
        const st = E.enemy.stats;
        E.rgHp = (E.rgHp || 0) + ((st.hpRegen || 0) + st.hp * (st.hpRegenPct || 0) / 100) * healMulOf(E) * healNow;   // «Чаша Сігюн», затяжний бій — слабше
        E.rgMp = (E.rgMp || 0) + (st.mpRegen || 0) + (st.mp || 0) * (st.mpRegenPct || 0) / 100;
        const dh = Math.floor(E.rgHp), dm = Math.floor(E.rgMp);
        if (dh > 0) { E.hp = Math.min(st.hp, E.hp + dh); E.rgHp -= dh; }
        if (dm > 0) { E.mp = Math.min(st.mp || 0, E.mp + dm); E.rgMp -= dm; }
      }
      // Лікування бафами (regen — «Піднесення» Єпископа): у кінці раунду, поки бафф висить
      if (going() && healNow > 0) {
        const healed = new Map();                  // id бафа → ["Ім'я +N HP"]
        for (const h of heroes) {
          if (h.hp <= 0 || h.away) continue;
          for (const [id, b] of Object.entries(h.buffs)) {
            if (!b.regen || h.hp >= h.base.hp) continue;
            const before = h.hp;
            h.hp = Math.min(h.base.hp, h.hp + Math.round(h.base.hp * b.regen / 100 * healNow * venomMul(h)));
            if (!healed.has(id)) healed.set(id, []);
            healed.get(id).push(`${h.name} +${h.hp - before} HP`);
          }
        }
        for (const [id, list] of healed) push({ who: "info", text: `«${RPG.SKILLS[id]?.name || id}» лікує: ${list.join(", ")}`, actor: null, target: null, heal: true });
      }
      // Кінець раунду — бафи й послаблення слабшають; лікар, що так і не дочекався, перестає чекати
      for (const h of heroes) {
        delete h.healWait;
        for (const [id, b] of Object.entries(h.buffs)) {
          if (--b.turns <= 0) {
            delete h.buffs[id];
            if (going() && h.hp > 0) push({ who: "info", text: `${multi ? h.name + ": " : ""}дія «${RPG.SKILLS[id].name}» закінчилась.` });
          }
        }
      }
      for (const f of foes) {
        if (f.atkDown.turns > 0) f.atkDown.turns--;
        if (f.curse > 0) f.curse--;
        if (f.magDown.turns > 0) f.magDown.turns--;
      }
    }

    // Кінець бою: переможець, технічна межа раундів, підсумок
    function finish() {
      const win = awakeE().length === 0;
      // Технічна межа (MAX_ROUNDS) без переможця: ніхто нікого не може здолати — звичайна поразка
      // (до 11.12.2026: 100 раундів і «Хелла добиває героїв»)
      const stall = !win && aliveH().length > 0;
      if (stall) {
        for (const h of heroes) h.hp = 0;
        push({ who: "info", text: `Бій тривав ${round} раундів — ніхто не здолав іншого, виснажені герої гинуть.` });
      }
      const draw = false;
      const many = foes.length > 1;
      if (win) push({ who: "info", text: `${many ? "Усіх ворогів" : `«${foes[0].enemy.name}»`} переможено за ${round} раунд(ів).` });
      else if (heroes.some(h => h.away && h.hp > 0)) push({ who: "info", text: "Герої в зоні бою загинули…" });
      else push({ who: "info", text: multi ? "Уся група загинула…" : `${heroes[0].name} ${heroes[0].g === "f" ? "загинула" : "загинув"}…` });

      return {
        win, draw, stall, rounds: round, events,
        heroes: heroes.map(h => ({ hp: h.hp, mp: h.mp, dead: h.hp <= 0, ...(h.martyrUsed ? { martyrUsed: true } : {}),
                                   ...(win ? { sxp: heroSkillExp(h) } : {}) })),   // досвід навичок — лише за виграний бій (пункт 16)
        // приспішники «Натовпу» (THREAT_AI) — не в списку переможених: без досвіду, здобичі й записів
        enemies: foes.filter(f => !f.minion).map(f => ({ id: f.id, champion: f.champion, name: f.enemy.name, exp: f.enemy.exp,
                                  maxHp: f.enemy.stats.hp, maxMp: f.enemy.stats.mp || 0 })),   // (bestiary.js — здоров'я й мана в боях)
        enemyIds: foes.filter(f => !f.minion).map(f => f.id),
        heroHp: heroes[0].hp, heroMp: heroes[0].mp,
        champion: foes.some(f => f.champion),
        heroPos, foePos, corner, obstacles, foeSpread,
        ...(opts.asleep ? { asleep: foes.map(f => !!f.asleep && f.hp > 0) } : {}),
        ...(opts.away ? { away: heroes.map(h => !!h.away) } : {})
      };
    }

    const api = { heroes, foes, events, push, going, runRound, finish, join, wake, sees, chainOf, zoneAt, get round() { return round; } };
    return api;
  }

  function simulatePartyBattle(members, enemySpecs, opts = {}) {
    const battle = createBattle(members, enemySpecs, opts);
    while (battle.going() && battle.round < MAX_ROUNDS) battle.runRound();
    return battle.finish();
  }

  // Бій одного героя з одним ворогом
  function simulateBattle(save, enemyId, champion = false) {
    const specs = [{ id: enemyId, champion }];
    if (RPG.equipFoes) RPG.equipFoes(specs, [save]);
    const r = simulatePartyBattle([save], specs);
    return Object.assign(r, { enemyId });
  }

  // Скільки ворогів може вийти проти групи (звичайні бої, не данж):
  // не менше, ніж героїв — рівно розмір групи (соло — 1), але не більше 6.
  const MAX_FOES = 6;
  // Ворогів — не менше, ніж героїв: рівно стільки, скільки героїв у бою (не більше 6)
  function enemyGroupRange(members) {
    const n = Math.max(1, Math.min(MAX_FOES, members.length));
    return { min: n, max: n };
  }
  // Сумісність: верхня межа діапазону
  function enemyGroupCap(members) { return enemyGroupRange(members).max; }

  // Ворогів у бою: від min до max (випадково), бос — не більше одного.
  // groupSize — число героїв (або { min, max }).
  // Якщо випав другий бос — замість нього звичайний ворог локації, щоб кількість не зменшувалась.
  // members — герої групи: під їхній GS гуманоїди й боси отримують спорядження (monstergear.js)
  // opts.novice — навчальна локація під «Благословінням Перуна» (character.js → noviceGuard): без чемпіонів і ворогів вище рівня +1
  // opts.power — множник сили звичайних ворогів (не босів) проходу локації (maze.js → mazePower → spec.power)
  function rollEnemyGroup(locationId, heroLevel, groupSize, members = null, opts = {}) {
    const range = typeof groupSize === "object" && groupSize
      ? groupSize
      : enemyGroupRange({ length: groupSize || 1 });
    const min = Math.max(1, range.min), max = Math.max(min, range.max);
    const n = min + Math.floor(Math.random() * (max - min + 1));
    const specs = [];
    let boss = false;
    for (let i = 0; i < n; i++) {
      const novice = !!opts.novice;
      let id = RPG.pickEnemy(locationId, heroLevel, boss ? { noBoss: true, novice } : { novice });
      if (!id) continue;
      if (RPG.ENEMIES[id]?.boss) boss = true;
      const spec = { id, champion: !novice && RPG.rollChampion(id) };
      if (opts.power && opts.power !== 1 && !RPG.ENEMIES[id]?.boss) spec.power = opts.power;
      specs.push(spec);
    }
    if (members && RPG.equipFoes) RPG.equipFoes(specs, members);
    return specs;
  }

  // Стихії героя для сторінки «Персонаж»: { weapon: стихія зброї | null, resist: { стихія: опір у % } }
  const heroElements = ms => ({ weapon: weaponElementOf(ms), resist: heroResists(ms) });
  Object.assign(RPG, { BATTLE_THREAT: THREAT_AI, hordeSpecs, heroElements, BATTLE_AI: AI, BATTLE_TACTIC: TACTIC_AI, BATTLE_CRIT_RES: CRIT_RES, BATTLE_BOSS: BOSS, BATTLE_LONG: LONG, healCutAt, bossPct, critMul, foeCritMul, BATTLE_FOE_CC: FOE_CC, BATTLE_KITE: KITE, BATTLE_ACC: ACC, effDodge, BATTLE_CC: CC, ccMult, heroCcRes, simulateBattle, simulatePartyBattle, createBattle, HERO_VISION, ENEMY_VISION, visionOf, rollEnemyGroup, enemyGroupCap, enemyGroupRange, roundSchedule, speedBand, SPEED_BANDS, BATTLE_START_DISTANCE: START_DISTANCE, BATTLE_MAX_TURNS: MAX_TURNS, BATTLE_MAX_ROUNDS: MAX_ROUNDS, applyDifficulty, enemyWithDifficulty, BATTLE_LUCK: LUCK_B, luckTry, luckCurse,
    BATTLE_FIELD: FIELD, placeHeroes, placeFoes, placeFoesLocal, fieldPos, zoneCells, randomCorner, oppositeCorner,
    makeObstacles, hasSight, OBSTACLE_KINDS, placeFoesFree, cellDist, inHeroZone: inZone });
})(window.RPG);
