// ============================================================
// ПРОФЕСІЇ ПЕРСОНАЖА
// baseStats  — бойові характеристики на 1 рівні цієї професії
// growth     — скільки додається за КОЖЕН новий рівень
// baseAttrs  — стартові атрибути (Сила, Спритність, Інтелект,
//              Витривалість, Дух) — див. stats.js
// levelAttrs — СТАЛІ бонуси атрибутів за КОЖЕН новий рівень у цій професії
//              (додаються автоматично, окрім 3 вільних очок на вибір)
// carryLevel — (Селянин) до якого рівня здобуте в цій професії переходить у наступну:
//              сталі атрибути за рівні (levelAttrs) і вільні очки (3 за рівень). Рівні понад нього
//              при зміні професії нічого не дають: очки за них знімаються (character.js → changeClass),
//              тож герой з 20 чи 30 рівня Селянина отримує професію таким самим, як з 15-го.
//              Разового бонусу атрибутів за перехід на професію немає.
// levelTable — яку таблицю досвіду використовує (levels.js)
// tier       — ранг професії: 1 — стартова, 2 — перша зміна і т.д.
// requires   — умови, щоб отримати цю професію:
//              from  — з яких професій можна перейти
//              level — мінімальний рівень у попередній професії
//              attrs — мінімум ВКЛАДЕНИХ гравцем очок атрибутів (без стартових,
//                      без автобонусів за рівні й без речей), напр. { str: 10, vit: 5 }
// weapons    — яку основну зброю може вдягати професія (інша заборонена)
// offHand    — що професія може тримати в лівій руці (shield, quiver, orb, knife, axe — друга сокира)
//
// Підсумкові характеристики = baseStats + growth × (рівень − 1)
//                            + бонуси атрибутів + вдягнені речі
//
// При зміні професії рівень і досвід професії скидаються,
// а характеристики рахуються вже з нової професії.
// ============================================================

(function (RPG) {
  const DEFAULT_CLASS = "peasant";
  const PROFESSION_LEVEL = 15;      // з якого рівня Селянина доступний квест «Шлях професії»

  // Професія 2 рангу: перехід лише з Селянина через квест (data → quests.js → PROFESSION)
  // need — { attrs: {...}, weapons: [...], offHand: [...] }
  function prof(name, description, baseStats, growth, levelAttrs, need) {
    return { name, description, tier: 2, levelTable: "standard",
             requires: { from: ["peasant"], level: PROFESSION_LEVEL, quest: "profession", attrs: need.attrs },
             weapons: need.weapons, offHand: need.offHand,
             baseStats, growth, levelAttrs };
  }
  // Ліва рука: ближній бій — щит або малий кинджал; лук — лише колчан; маги — сфера або малий кинджал
  const MELEE_OFF = ["shield", "knife"];
  const MAGE_OFF = ["orb", "knife"];
  const MAGE_NEED = { attrs: { int: 15, spi: 5 }, weapons: ["staff"], offHand: MAGE_OFF };

  const CLASSES = {
    peasant: {
      name: "Селянин",
      description: "Звичайний мешканець села, що вирушив назустріч пригодам. Вміє потроху все: меч, кинджал, сокиру, лук і посох.",
      tier: 1,
      levelTable: "standard",
      baseStats: { hp: 100, mp: 30, attack: 5, magic: 2, defense: 3, magicDefense: 1, speed: 5, crit: 5 },
      growth:    { hp: 12,  mp: 4,  attack: 2, magic: 1, defense: 1, magicDefense: 0.5, speed: 0.5, crit: 0.2 },
      baseAttrs: { str: 1, agi: 1, int: 1, vit: 1, spi: 1 },
      levelAttrs: { str: 1, agi: 1, int: 1, vit: 1, spi: 1 },   // +1 до кожного з 5 атрибутів за рівень автоматично
      carryLevel: PROFESSION_LEVEL,   // у професію переходить лише здобуте до 15 рівня (див. вище)
      startItems: [
        { id: "sword_t1", equip: true },
        { id: "linen_chest", equip: true },
        { id: "linen_legs", equip: true },
        { id: "shield_t1", qty: 1 },       // лежить в інвентарі — можна вдягнути
        { id: "linen_feet", qty: 1 },      // лежить в інвентарі — можна вдягнути
        { id: "potion_hp_small", qty: 3 },
        { id: "potion_mp_small", qty: 1 }
      ],
      startGold: 50,
      startLocation: "home"
    },

    // ---------- ПРОФЕСІЇ 2 РАНГУ (з 15 рівня Селянина, через квест «Шлях професії») ----------
    // Яку саме професію отримає гравець — вирішують ПРИХОВАНІ критерії (pickProfession нижче):
    // найбільший і другий за величиною атрибут, вкладений самим гравцем (save.character.attrs).
    warrior: prof("Воїн", "Надійний боєць з мечем або сокирою.",
      { hp: 280, mp: 50, attack: 34, magic: 8, defense: 18, magicDefense: 9, speed: 12, crit: 7 },
      { hp: 18, mp: 3, attack: 3, magic: 0.5, defense: 1.6, magicDefense: 0.8, speed: 0.5, crit: 0.25 },
      { str: 2, agi: 1, vit: 2 }, { attrs: { str: 10, vit: 5, agi: 5 }, weapons: ["sword", "axe"], offHand: MELEE_OFF }),
    knight: prof("Лицар", "Важка броня, меч і щит — живий мур між друзями й ворогом.",
      { hp: 320, mp: 45, attack: 30, magic: 8, defense: 24, magicDefense: 12, speed: 10, crit: 6 },
      { hp: 22, mp: 3, attack: 2.5, magic: 0.5, defense: 2.2, magicDefense: 1, speed: 0.4, crit: 0.2 },
      { str: 2, vit: 3 }, { attrs: { str: 10, vit: 10 }, weapons: ["sword"], offHand: MELEE_OFF }),
    berserker: prof("Берсерк", "Шалений рубака: сокира в кожній руці й жодної думки про захист.",
      { hp: 290, mp: 40, attack: 40, magic: 6, defense: 14, magicDefense: 7, speed: 13, crit: 9 },
      { hp: 18, mp: 2, attack: 3.6, magic: 0.3, defense: 1.2, magicDefense: 0.6, speed: 0.6, crit: 0.35 },
      { str: 3, agi: 1, vit: 1 }, { attrs: { str: 10, agi: 10 }, weapons: ["axe"], offHand: ["axe", "shield"] }),
    rogue: prof("Розбійник", "Кинджал, тінь і удар у найвразливіше місце.",
      { hp: 240, mp: 55, attack: 34, magic: 10, defense: 13, magicDefense: 9, speed: 16, crit: 12 },
      { hp: 14, mp: 4, attack: 3, magic: 0.6, defense: 1, magicDefense: 0.8, speed: 0.8, crit: 0.45 },
      { agi: 3, str: 1, int: 1 }, { attrs: { agi: 8, str: 10, vit: 4 }, weapons: ["dagger"], offHand: MELEE_OFF }),
    hunter: prof("Мисливець", "Лучник, що влучає здалеку, поки ворог ще біжить.",
      { hp: 240, mp: 55, attack: 36, magic: 10, defense: 13, magicDefense: 9, speed: 15, crit: 10 },
      { hp: 14, mp: 4, attack: 3.3, magic: 0.6, defense: 1, magicDefense: 0.8, speed: 0.7, crit: 0.4 },
      { agi: 3, str: 1, vit: 1 }, { attrs: { agi: 10, str: 5, vit: 5 }, weapons: ["bow"], offHand: ["quiver"] }),
    mage_fire: prof("Маг вогню", "Школа Вогню: найбільша шкода й підпал.",
      { hp: 220, mp: 130, attack: 12, magic: 40, defense: 11, magicDefense: 18, speed: 12, crit: 8 },
      { hp: 12, mp: 11, attack: 0.8, magic: 4, defense: 0.9, magicDefense: 1.6, speed: 0.5, crit: 0.3 },
      { int: 3, str: 1, spi: 1 }, MAGE_NEED),
    mage_water: prof("Маг води", "Школа Води: холод, лікування і щити.",
      { hp: 230, mp: 150, attack: 12, magic: 34, defense: 12, magicDefense: 22, speed: 12, crit: 7 },
      { hp: 13, mp: 13, attack: 0.8, magic: 3.4, defense: 1, magicDefense: 2, speed: 0.5, crit: 0.25 },
      { int: 3, spi: 2 }, MAGE_NEED),
    mage_wind: prof("Маг вітру", "Школа Вітру: швидкі серії ударів і ухильність.",
      { hp: 210, mp: 130, attack: 12, magic: 35, defense: 10, magicDefense: 17, speed: 16, crit: 9 },
      { hp: 11, mp: 11, attack: 0.8, magic: 3.5, defense: 0.8, magicDefense: 1.5, speed: 0.8, crit: 0.35 },
      { int: 3, agi: 2 }, MAGE_NEED),
    mage_earth: prof("Маг землі", "Школа Землі: камінь, міцність і руйнування броні.",
      { hp: 260, mp: 125, attack: 14, magic: 34, defense: 15, magicDefense: 18, speed: 11, crit: 6 },
      { hp: 15, mp: 10, attack: 0.9, magic: 3.4, defense: 1.3, magicDefense: 1.6, speed: 0.4, crit: 0.25 },
      { int: 3, vit: 2 }, MAGE_NEED),
    paladin: prof("Паладин", "Воїн світла: меч, святі удари й лікування.",
      { hp: 300, mp: 80, attack: 30, magic: 22, defense: 20, magicDefense: 16, speed: 10, crit: 6 },
      { hp: 20, mp: 6, attack: 2.4, magic: 2, defense: 1.8, magicDefense: 1.4, speed: 0.4, crit: 0.2 },
      { vit: 2, spi: 2, str: 1 }, { attrs: { vit: 10, str: 5, spi: 5 }, weapons: ["sword"], offHand: MELEE_OFF }),
    priest: prof("Жрець", "Служитель Храму: світло, молитви й багато мани.",
      { hp: 230, mp: 140, attack: 12, magic: 32, defense: 12, magicDefense: 22, speed: 11, crit: 6 },
      { hp: 13, mp: 12, attack: 0.8, magic: 3.2, defense: 1, magicDefense: 2, speed: 0.5, crit: 0.25 },
      { spi: 3, int: 2 }, { attrs: { int: 10, spi: 10 }, weapons: ["staff"], offHand: MAGE_OFF }),
    monk: prof("Монах", "Посох як продовження тіла: швидкі удари й самозцілення.",
      { hp: 270, mp: 70, attack: 32, magic: 14, defense: 16, magicDefense: 14, speed: 15, crit: 9 },
      { hp: 17, mp: 5, attack: 3, magic: 1, defense: 1.4, magicDefense: 1.2, speed: 0.7, crit: 0.35 },
      { spi: 2, agi: 2, str: 1 }, { attrs: { agi: 6, spi: 4, int: 4, str: 6 }, weapons: ["staff"], offHand: MELEE_OFF }),

    // ---------- Секретна професія ----------
    // Для Селянина без професії: квест «Шлях відреченого» з 16 рівня, 18 доручень, обряд — на 20 рівні (quests.js → SHAMAN).
    // Не з'являється в «Шляху професії», у порадах Остапа й Захара (requires.quest — не "profession").
    shaman: {
      name: "Шаман потойбіччя",
      description: "Один з тих, хто колись відрікся від усіх шляхів. Побачивши, скільки горя принесла війна, повернувся до " +
        "своїх коренів — але вже заплямований магією мертвих, тож лікувати не може. Кров, прокляття й тінь предків.",
      tier: 2, secret: true, levelTable: "standard",
      requires: { from: ["peasant"], level: 20, quest: "shaman" },
      weapons: ["sword"], offHand: ["orb", "knife"],
      baseStats: { hp: 310, mp: 120, attack: 26, magic: 26, defense: 17, magicDefense: 20, speed: 12, crit: 7 },
      growth:    { hp: 17, mp: 9, attack: 2.4, magic: 2.4, defense: 1.3, magicDefense: 1.6, speed: 0.55, crit: 0.3 },
      levelAttrs: { int: 3, agi: 1, vit: 1 }
    }
  };

  // ---------- Друга професія (tier 3) ----------
  // Гілка першої професії (parent). Рівень і досвід при переході НЕ скидаються (герой іде далі з 50 рівня до межі 60),
  // характеристики, зброя й атрибути за рівні — як у батьківської. Своє — навички (data/skills.js, cls — id гілки).
  // Для решти гра вважає гілку батьківською професією (classLine / classIs / classBase): комплект і зброя професії,
  // артефакти, навички Тренера (їх треба вчити заново), обзір у бою, умови древа.
  // Отримати: обмін знаків в Ульфа Сто Клинків на 50 рівні (prof2.js) або адмінка «Змінити професію».
  // emblem — чий значок показувати, доки своїх картинок немає (спрайт героя бере батьківський сам — heroSpriteId).
  const SECOND_LEVEL = 50;
  function second(parent, name, description) {
    const p = CLASSES[parent];
    return { name, description, tier: 3, parent, emblem: parent, levelTable: p.levelTable,
             requires: { from: [parent], level: SECOND_LEVEL, quest: "second" },
             weapons: p.weapons, offHand: p.offHand, baseStats: p.baseStats, growth: p.growth, levelAttrs: p.levelAttrs };
  }
  Object.assign(CLASSES, {
    patriarch: second("priest", "Патріарх", "Хіл і атака: тримає групу живою, піднімає полеглих просто в бою і карає ворогів святою магією."),
    bishop:    second("priest", "Єпископ", "Хіл і бафер: посилює й лікує всю групу та зменшує шкоду, що їй завдають."),
    // Друга професія Розбійника (рішення користувача 2026-12-09: гілки 1 і 2, у кожній ще й «Спритні руки»)
    assassin:  second("rogue", "Убивця", "Шкода по одній цілі: знаходить найслабшого, з'являється з тіні й добиває."),
    poisoner:  second("rogue", "Отруйник", "Шкода в часі по кількох ворогах: отрути, що складаються, і вороги, які від них слабшають.")
  });
  // Гілки, що вже мають свій значок ui/cls_<id>.webp, — без підміни батьківським
  for (const id of ["patriarch", "bishop"]) delete CLASSES[id].emblem;

  // Шлях професії вгору від гілки: classLine("patriarch") → ["patriarch", "priest"]; першої професії — [id]
  function classLine(id) {
    const out = [];
    for (let c = id; c && CLASSES[c] && !out.includes(c); c = CLASSES[c].parent) out.push(c);
    return out.length ? out : [id];
  }
  const classIs = (id, base) => classLine(id).includes(base);     // Патріарх — теж Жрець
  const classBase = id => classLine(id).at(-1);                   // перша професія гілки (Патріарх → Жрець)
  const childClasses = id => Object.keys(CLASSES).filter(c => CLASSES[c].parent === id);   // гілки професії (у порядку оголошення)

  // ---------- Які атрибути дають шкоду (stats.js → attrBonuses) ----------
  // Частка від 1: 1 = 100% = +2 Атаки (Сили магії) за 1 очко атрибута (stats.js → DMG_PER_POINT), 0,5 = +1, 0,25 = +0,5.
  // attack — фізична Атака (звичайний удар, фізичні навички), magic — Сила магії (заклинання, магічні навички).
  // Не вказано — як було в усіх: Атака — Сила 100% + Спритність 25%, Сила магії — Інтелект 100% + Дух 25%.
  const DMG_ATTRS = {
    peasant:    { attack: { str: 1, agi: 0.5 } },
    warrior:    { attack: { str: 1, agi: 0.5 } },
    knight:     { attack: { str: 1, vit: 0.25 } },
    berserker:  { attack: { str: 0.75, agi: 0.75 } },
    rogue:      { attack: { agi: 0.75, str: 0.25 } },
    hunter:     { attack: { agi: 0.75, str: 0.25 } },
    monk:       { attack: { agi: 0.5, int: 0.5 } },
    paladin:    { attack: { str: 0.75, int: 0.75 }, magic: { int: 0.75, spi: 0.75 } },
    mage_fire:  { attack: { str: 0.5 }, magic: { int: 1, spi: 0.5 } },
    mage_water: { attack: { str: 0.5 }, magic: { int: 1, spi: 0.5 } },
    mage_wind:  { attack: { str: 0.5 }, magic: { int: 1, spi: 0.5 } },
    mage_earth: { attack: { str: 0.5 }, magic: { int: 1, spi: 0.5 } },
    priest:     { attack: { str: 0.5 }, magic: { spi: 0.75, int: 0.75 } },
    shaman:     { attack: { int: 1, agi: 0.25 }, magic: { int: 1, agi: 0.25 } }   // Інтелект 100%, Спритність 25% — і фіз., і маг.
  };
  for (const [id, d] of Object.entries(DMG_ATTRS)) if (CLASSES[id]) CLASSES[id].dmgAttrs = d;
  for (const c of Object.values(CLASSES)) if (c.parent && !c.dmgAttrs) c.dmgAttrs = CLASSES[classBase(c.parent)].dmgAttrs;

  // Що посилює «Піднесення» Єпископа (data/skills.js → power): сила магії — магам і жерцям,
  // обидва — гібридам (паладин, шаман), атака — решті (і Селянину). Гілки — як їхня перша професія.
  const POWER_KIND = { mage_fire: "magic", mage_water: "magic", mage_wind: "magic", mage_earth: "magic", priest: "magic",
                       paladin: "both", shaman: "both" };
  const classPowerKind = id => POWER_KIND[classBase(id)] || "attack";

  function getClass(id) {
    return CLASSES[id] || CLASSES[DEFAULT_CLASS];
  }

  // ---------- ВИГЛЯД ГЕРОЯ: «ПАПЕРОВА ЛЯЛЬКА» ----------
  // Основа — герой з порожніми руками (кадр 0 листа Heroes_start, 256×256).
  // Поверх у кисті кладуться іконки зброї з листів предметів (data/items.js),
  // а над руків'ям ще раз малюється кулак — ніби герой тримає річ.
  // Усі координати — у пікселях кадру 256×256:
  //   HERO_HANDS — центри кулаків (main — права рука героя, на картинці зліва).
  //   size  — розмір іконки (сторона квадрата), rot — поворот за годинниковою, градуси,
  //   grip  — точка хвату в іконці (частки 0…1 від її сторони), off — зсув від кулака,
  //   behind: true — річ за спиною (колчан), fist: true — домалювати кулак поверх.
  const HERO_EXT = ".webp";
  const HERO_BASE = { sheet: "assets/images/Heroes_start", cols: 3, rows: 2, size: 256, gap: 2, index: 0 };
  const HERO_HANDS = { main: [82, 130], off: [168, 131] };
  const HERO_FIST_R = 13;
  const DOLL_MAIN = {                       // ключ — weaponType (нові іконки: руків'я внизу зліва, вістря вгорі справа)
    sword:  { size: 92,  rot: -90, grip: [0.20, 0.80], fist: true },
    dagger: { size: 80,  rot: -90, grip: [0.22, 0.78], fist: true },
    axe:    { size: 92,  rot: -90, grip: [0.18, 0.84], fist: true },
    bow:    { size: 128, rot: -45, grip: [0.50, 0.50], fist: true },
    staff:  { size: 150, rot: 45,  grip: [0.60, 0.60], fist: true }
  };

  const DOLL_OFF = {                        // ключ — offType
    shield: { size: 72, rot: 0,  grip: [0.5, 0.5],  off: [4, -8] },
    quiver: { size: 84, rot: 15, grip: [0.5, 0.5],  off: [-22, -62], behind: true },
    orb:    { size: 44, rot: 0,  grip: [0.5, 0.62], off: [0, -6] },
    axe:    { size: 88, rot: 0,  grip: [0.18, 0.84], fist: true },     // друга сокира Берсерка
    knife:  { size: 66, rot: 0,  grip: [0.22, 0.78], fist: true }
  };

  const pct = v => `${(v / 256) * 100}%`;

  // Опис шарів героя: { base, layers: [{ ref, behind, style, fist }], fists: [[x, y]] }
  function heroDoll(save) {
    const eq = save.equipment || {};
    const base = heroBaseStyle(save.character?.classId, RPG.heroGender ? RPG.heroGender(save) : "m");
    const layers = [];
    const fists = [];
    const add = (slot, hand, cfg) => {
      const ref = eq[slot];
      const icon = ref && RPG.itemIconStyle(RPG.refId(ref));
      if (!cfg || !icon) return;
      const [hx, hy] = HERO_HANDS[hand];
      const [dx, dy] = cfg.off || [0, 0];
      const [gx, gy] = cfg.grip;
      layers.push({
        ref, behind: !!cfg.behind,
        style: Object.assign({}, icon, {
          left: pct(hx + dx - gx * cfg.size),
          top: pct(hy + dy - gy * cfg.size),
          width: pct(cfg.size),
          height: pct(cfg.size),
          transformOrigin: `${gx * 100}% ${gy * 100}%`,
          transform: `rotate(${cfg.rot}deg)`
        })
      });
      if (cfg.fist && !cfg.behind) fists.push([hx, hy]);
    };
    const main = RPG.ITEMS[RPG.refId(eq.mainHand)];
    const off = RPG.ITEMS[RPG.refId(eq.offHand)];
    add("offHand", "off", off && DOLL_OFF[off.offType || off.weaponType]);
    add("mainHand", "main", main && DOLL_MAIN[main.weaponType]);
    return { base, layers, fists };
  }

  // Кулак поверх руків'я: копія основи, обрізана колом навколо кисті
  function heroFistStyle(base, x, y) {
    return Object.assign({}, base, { clipPath: `circle(${pct(HERO_FIST_R)} at ${pct(x)} ${pct(y)})` });
  }

  // CSS-стиль основи (герой з порожніми руками) — для простих місць без шарів; gender — "m" | "f"
  function heroSpriteStyle(classId, gender) {
    return heroBaseStyle(classId, gender);
  }

  // Список професій, на які персонаж може перейти зараз «вручну».
  // Професії з requires.quest видаються лише квестом (pickProfession).
  function availableClassChanges(currentClassId, currentLevel) {
    return Object.keys(CLASSES).filter(id => {
      const req = CLASSES[id].requires;
      if (!req || req.quest) return false;
      return req.from.includes(currentClassId) && currentLevel >= req.level;
    });
  }

  // ---------- УМОВИ ПРОФЕСІЙ 2 РАНГУ ----------
  // Рахуються лише очки, які гравець ВКЛАВ сам: save.character.attrs мінус стартові атрибути
  // першої професії (без автобонусів за рівні й без речей). Порогові значення — requires.attrs.
  // Якщо герой підходить під кілька професій — гравець обирає сам (маги: стихію — теж сам).
  const ATTR_ORDER = ["str", "agi", "int", "vit", "spi"];
  function investedAttrPoints(save) {
    const ch = save.character;
    const base = getClass(ch.classHistory?.[0]?.classId || ch.classId).baseAttrs || {};
    const out = {};
    for (const k of ATTR_ORDER) out[k] = Math.max(0, (ch.attrs?.[k] || 0) - (base[k] || 0));
    return out;
  }
  // Чого бракує для професії: { str: 3, ... } (порожньо — умови виконані)
  function professionLack(save, classId) {
    const need = CLASSES[classId]?.requires?.attrs || {};
    const have = investedAttrPoints(save);
    const lack = {};
    for (const [k, v] of Object.entries(need)) if ((have[k] || 0) < v) lack[k] = v - (have[k] || 0);
    return lack;
  }
  // Професії, які видає квест «Шлях професії», і під які герой зараз підходить
  function eligibleProfessions(save) {
    return Object.keys(CLASSES).filter(id => {
      const req = CLASSES[id].requires;
      return req?.quest === "profession" && req.from.includes(save.character.classId) &&
             !Object.keys(professionLack(save, id)).length;
    });
  }
  // Сумісність: перша професія, під яку герой підходить (або null)
  function pickProfession(save) {
    return eligibleProfessions(save)[0] || null;
  }
  // Чи може професія тримати основну зброю type / річ лівої руки offType (без обмежень — Селянин)
  function classAllowsWeapon(classId, type) {
    const w = CLASSES[classId]?.weapons;
    return !w || !type || w.includes(type);
  }
  function classAllowsOffHand(classId, offType) {
    const o = CLASSES[classId]?.offHand;
    return !o || o.includes(offType);
  }

  // ---------- Свій вигляд для кожної професії ----------
  // assets/images/heroes/hero_<id>.webp (чоловік) і hero_<id>_f.webp (жінка) — 512×512, герой з порожніми руками
  // у тій самій позі й масштабі, що й Селянин (кулаки — у точках HERO_HANDS). Стать — character.js → heroGender.
  // Немає жіночого файлу — показується чоловічий тієї ж професії; немає професії в списку — Селянин.
  const HERO_SPRITE_FILES = new Set([
    "peasant", "peasant_f",
    "warrior", "warrior_f", "knight", "knight_f", "berserker", "berserker_f", "rogue", "rogue_f", "hunter", "hunter_f",
    "mage_fire", "mage_fire_f", "mage_water", "mage_water_f", "mage_wind", "mage_wind_f", "mage_earth", "mage_earth_f",
    "paladin", "paladin_f", "priest", "priest_f", "monk", "monk_f",
    "shaman", "shaman_f",
    // друга професія (гілка без свого файлу бере батьківську — heroSpriteId → classLine)
    "patriarch", "patriarch_f", "bishop", "bishop_f"
  ]);
  // Гілка без своєї картинки — картинка батьківської професії (Патріарх → Жрець)
  function heroSpriteId(classId, gender) {
    const cls = classLine(classId).find(c => HERO_SPRITE_FILES.has(c)) || DEFAULT_CLASS;
    return gender === "f" && HERO_SPRITE_FILES.has(cls + "_f") ? cls + "_f" : cls;
  }
  function heroBaseStyle(classId, gender) {
    const id = heroSpriteId(classId, gender);
    if (HERO_SPRITE_FILES.has(id)) {
      return { backgroundImage: `url("${RPG.asset(`assets/images/heroes/hero_${id}.webp`)}")`,
               backgroundSize: "100% 100%", backgroundPosition: "0 0", backgroundRepeat: "no-repeat" };
    }
    return RPG.spriteStyle(RPG.asset(HERO_BASE.sheet + HERO_EXT), HERO_BASE.cols, HERO_BASE.rows,
                           HERO_BASE.size, HERO_BASE.gap, HERO_BASE.index);
  }

  // ---------- Ролі в групі (лише підказка гравцю, на бій не впливають) ----------
  // tank — тримає ворогів і захищає; damage — завдає шкоди; healer — лікує.
  // Перша роль — головна; друга — для змішаних професій (Паладин, Монах).
  const ROLES = {
    tank:   { name: "Танк" },
    damage: { name: "Дамагер" },
    healer: { name: "Хілер" }
  };
  const CLASS_ROLES = {
    warrior: ["damage"], knight: ["tank"], berserker: ["damage"], rogue: ["damage"], hunter: ["damage"],
    mage_fire: ["damage"], mage_water: ["healer"], mage_wind: ["damage"], mage_earth: ["damage"],
    paladin: ["tank", "healer"], priest: ["healer"], monk: ["damage", "healer"],
    shaman: ["damage"],
    patriarch: ["healer", "damage"], bishop: ["healer"],
    assassin: ["damage"], poisoner: ["damage"]
  };
  for (const [id, roles] of Object.entries(CLASS_ROLES)) if (CLASSES[id]) CLASSES[id].roles = roles;
  // Ролі професії: ["tank", ...] (Селянин — порожньо)
  const classRoles = id => CLASSES[id]?.roles || [];

  // ---------- Тактика: ролі в бою й поведінка героїв (план «Тактика і друга група», етап 1; рішення користувача 2026-12-13) ----------
  // Роль задає пресет поведінки героя (battle.js → TACTIC_AI). Змішані професії мають дві ролі — гравець обирає одну
  // в «Розстановці»; решта — одна. Селянин — «Новобранець». Поведінка: рух, перша ціль і що робити під натиском
  // (3+ ворогів поруч або 3+ різних ворогів, що били героя з його минулого ходу). Діє в усіх режимах складності.
  const TACTIC_ROLES = {
    tank:     { name: "Танк" },
    melee:    { name: "Ближній дамагер" },
    assassin: { name: "Асасин" },
    ranged:   { name: "Дальній дамагер" },
    mage:     { name: "Маг" },
    healer:   { name: "Хілер" },
    buffer:   { name: "Бафер" },
    recruit:  { name: "Новобранець" }
  };
  const CLASS_TACTIC = {
    peasant: ["recruit"],
    warrior: ["melee"], knight: ["tank"], berserker: ["melee"], rogue: ["assassin"], hunter: ["ranged"],
    mage_fire: ["mage"], mage_water: ["healer"], mage_wind: ["mage", "buffer"], mage_earth: ["mage"],
    paladin: ["tank", "buffer"], priest: ["healer"], monk: ["buffer", "healer"], shaman: ["melee", "buffer"],
    patriarch: ["healer", "mage"], bishop: ["healer"], assassin: ["assassin"], poisoner: ["assassin"]
  };
  // Варіанти поведінки (по 3) і набори: «Локації» й «Свій» — для звичайних боїв (який — save.tacticUse), «Боси» — бій із босом
  const TACTIC = {
    move: {
      advance: { name: "Уперед", hint: "іде до найближчого ворога" },
      line:    { name: "Тримати стрій", hint: "не далі 2 клітинок від танка (без танка — від того, хто попереду), б'є тих, хто підійшов" },
      range:   { name: "Тримати дистанцію", hint: "стоїть на відстані своєї атаки й відступає, коли ворог поруч (ближній бій — як «Тримати стрій»)" }
    },
    target: {
      near:   { name: "Найближчий", hint: "б'є найближчого ворога" },
      weak:   { name: "Найслабший", hint: "добиває того, у кого найменше здоров'я" },
      danger: { name: "Небезпечні першими", hint: "спершу хілер, маг і стрілець ворога" }
    },
    press: {
      tank:   { name: "Відступити до танка", hint: "крок до танка (без танка — до найміцнішого союзника), вороги підуть за героєм" },
      answer: { name: "Відповісти", hint: "захисна навичка чи удар по площі з черги — поза її порядком" },
      call:   { name: "Покликати на допомогу", hint: "танк б'є й провокує тих, хто б'є героя, а хілер лікує його першим" }
    },
    sets: { loc: "Локації", boss: "Боси", own: "Свій" }
  };
  const TACTIC_PRESETS = {
    tank:     { move: "advance", target: "near",   press: "answer" },
    melee:    { move: "advance", target: "weak",   press: "answer" },
    assassin: { move: "advance", target: "danger", press: "tank" },
    ranged:   { move: "range",   target: "danger", press: "tank" },
    mage:     { move: "range",   target: "danger", press: "tank" },
    healer:   { move: "line",    target: "near",   press: "call" },
    buffer:   { move: "line",    target: "near",   press: "call" },
    recruit:  { move: "line",    target: "near",   press: "call" }
  };
  // Ролі професії в бою: ["tank", "buffer"] (перша — за замовчуванням); невідома професія — «Новобранець»
  const tacticRoles = id => CLASS_TACTIC[id] || ["recruit"];

  // ---------- Умови черги дій (план «Тактика і друга група», етап 2; рішення користувача 2026-12-13) ----------
  // Кожен рядок черги має умову (character.js → queueRule). «Завжди» — рядки йдуть по колу, як раніше.
  // Рядок з іншою умовою — поза колом: щоходу спершу згори перевіряються такі рядки, і перший, чия умова справджується,
  // а навичка готова (мана, перезарядка, зброя) й має сенс, іде замість черги кола (battle.js → pickRule).
  // target — умова сама обирає ціль навички. Поріг HP — на вибір гравця (30 / 50 / 70%). short — назва в клітинці черги.
  const QUEUE_WHEN = {
    always: { name: "Завжди", short: "Завжди", hint: "по колу з іншими рядками «Завжди»" },
    start:  { name: "Початок бою", short: "Початок бою", hint: "перші 2 ходи героя" },
    ally30: { name: "Союзник < 30% HP", short: "Союзник < 30%", hint: "хтось із групи (і сам герой) має менше 30% здоров'я" },
    ally50: { name: "Союзник < 50% HP", short: "Союзник < 50%", hint: "хтось із групи (і сам герой) має менше 50% здоров'я" },
    ally70: { name: "Союзник < 70% HP", short: "Союзник < 70%", hint: "хтось із групи (і сам герой) має менше 70% здоров'я" },
    me30:   { name: "Мій HP < 30%", short: "Мій HP < 30%", hint: "герой сам має менше 30% здоров'я" },
    me50:   { name: "Мій HP < 50%", short: "Мій HP < 50%", hint: "герой сам має менше 50% здоров'я" },
    me70:   { name: "Мій HP < 70%", short: "Мій HP < 70%", hint: "герой сам має менше 70% здоров'я" },
    press:  { name: "Під натиском", short: "Під натиском", hint: "3+ ворогів поруч або 3+ різних ворогів били героя з його минулого ходу" },
    crowd:  { name: "Ворогів у досяжності ≥ 3", short: "Ворогів ≥ 3", hint: "навичка дістає щонайменше 3 ворогів" },
    boss:   { name: "Бос чи чемпіон у досяжності", short: "Бос / чемпіон", hint: "навичка б'є боса чи чемпіона, хай яка «Перша ціль» героя", target: true },
    phase:  { name: "Бос у новій фазі", short: "Нова фаза боса", hint: "бос щойно перейшов у нову фазу (цей і наступний раунд)" },
    healer: { name: "Ворог-хілер у досяжності", short: "Хілер ворога", hint: "навичка б'є хілера ворога, хай яка «Перша ціль» героя", target: true },
    cc:     { name: "Союзник під контролем", short: "Союзник оглушений", hint: "хтось із групи оглушений чи скутий кригою" }
  };

  // ---------- Номер професії для показу гравцю ----------
  // У коді ранги лишаються tier 1, 2, 3…; гравцю показується на одиницю менше:
  // tier 1 (Селянин) — «професія відсутня», tier 2 — «1 професія», tier 3 — «2 професія» і т.д.
  function classRankLabel(id) {
    const n = (getClass(id).tier || 1) - 1;
    return n > 0 ? `${n} професія` : "професія відсутня";
  }

  // ---------- Древо професій (вікно «Древо професій», game-common.js → showClassTree) ----------
  // Напрямки — порядок кнопок і порядок гілок за годинниковою стрілкою на загальному древі.
  // Під кожною «1 професією» — CLASS_TREE_NEXT вузлів «2 професії»: гілки, що вже є в грі (childClasses), решта — закриті.
  // secret — напрямок прихованої професії: доки герой про неї не дізнався, замість значка — «?».
  const CLASS_TREE = [
    { id: "martial", name: "Ратники",   classes: ["warrior", "knight", "berserker", "paladin"] },
    { id: "shadow",  name: "Тіні",      classes: ["rogue", "hunter"] },
    { id: "magic",   name: "Маги",      classes: ["mage_fire", "mage_water", "mage_wind", "mage_earth"] },
    { id: "light",   name: "Світло",    classes: ["priest", "monk"] },
    { id: "hidden",  name: "Прихована", classes: ["shaman"], secret: true }
  ];
  const CLASS_TREE_NEXT = 2;
  // Що бачить герой на древі: { current — його професія, known(id) — чи показувати професію (а не «?») }
  // Приховану видно, якщо герой нею став або Відречений уже заговорив з ним (save.story.shaman.stage ≥ 1).
  function classTreeState(save) {
    const ch = save.character;
    const had = new Set([...classLine(ch.classId), ...(ch.classHistory || []).map(h => h.classId)]);   // гілка — уже й Жрець
    const met = (save.story?.shaman?.stage || 0) >= 1;
    const secret = new Set(CLASS_TREE.filter(g => g.secret).flatMap(g => g.classes));
    // fits(id) — чи може цей герой відкрити професію: уже нею був, або з його нинішньої професії до неї є шлях
    // і вистачає вкладених очок атрибутів (рівень не враховується — він лише відкриває квест). Решта на древі сіра.
    const fits = id => {
      if (had.has(id)) return true;
      const req = CLASSES[id]?.requires;
      return !!req && req.from.includes(ch.classId) && !Object.keys(professionLack(save, id)).length;
    };
    return { save, current: ch.classId, classId: ch.classId, had: id => had.has(id),
             known: id => !secret.has(id) || had.has(id) || met, fits };
  }

  // ---------- Коли видно кнопку «Древо професій» ----------
  // save.story.profTree: (немає) → "ostap" — шинкар Остап на питання «Ким я можу стати?» відіслав до Артеміди →
  // "open" — Артеміда пояснила шляхи (одноразова кнопка в Гільдії, page-game-guild.js → renderProfTalk).
  // Герой, що вже має професію (сейви до цієї зміни), бачить древо й так.
  function classTreeOpen(save) {
    if (save.story?.profTree === "open") return true;
    const heroes = RPG.partyMembers?.(save) || [save];
    return heroes.some(ms => (getClass(ms.character.classId).tier || 1) > 1 || (ms.character.classHistory || []).length > 0);
  }
  // Умови професій словами (requires.attrs): «Воїн — Сила 10, Витривалість 5; Лицар — …»
  const profNeedText = ids => ids.map(id => {
    const c = CLASSES[id];
    return `${c.name} — ` + Object.entries(c.requires.attrs).map(([k, v]) => `${RPG.ATTRS[k]} ${v}`).join(", ");
  }).join("; ");

  // ---------- Колір і значок професії ----------
  // Значок — зброя правої й лівої руки професії, зафарбована її кольором: assets/images/ui/cls_<id>.webp (96×96).
  // Колір запечено в картинку. Змінили колір тут — перефарбувати значки (з H:\Game_NEW):
  //   node tools/cut-sheet.js new_assets\new_assets\ui\class_emblems.png --grid 7x2 --out assets/images/ui --prefix cls_ --mask --tint classes --replace
  //     --names peasant,warrior,knight,berserker,rogue,hunter,mage_fire,mage_water,mage_wind,mage_earth,paladin,priest,monk,shaman
  const CLASS_COLORS = {
    peasant: "#b9a26a", warrior: "#d23b2e", knight: "#5b8fd6", berserker: "#8c1d2f", rogue: "#8b5fd0", hunter: "#3fa34d",
    mage_fire: "#ff7a1a", mage_water: "#22a7f0", mage_wind: "#9fe8dc", mage_earth: "#a8782f",
    paladin: "#f2c230", priest: "#f3ecd2", monk: "#1fa68a", shaman: "#7bd934",
    patriarch: "#ffd36b", bishop: "#b9a3ff",
    assassin: "#c23a5a", poisoner: "#8fbf2f"
  };
  for (const [id, color] of Object.entries(CLASS_COLORS)) if (CLASSES[id]) CLASSES[id].color = color;
  // Адреса картинки значка (невідома професія — значок Селянина; гілка без свого значка — emblem, значок батьківської)
  const classEmblemUrl = id => RPG.asset(`assets/images/ui/cls_${CLASSES[id] ? CLASSES[id].emblem || id : DEFAULT_CLASS}.webp`);

  Object.assign(RPG, { DEFAULT_CLASS, CLASSES, ROLES, classRoles, TACTIC_ROLES, CLASS_TACTIC, TACTIC, TACTIC_PRESETS, tacticRoles, QUEUE_WHEN, classRankLabel, CLASS_TREE, CLASS_TREE_NEXT, classTreeState, classTreeOpen, profNeedText,classEmblemUrl, PROFESSION_LEVEL, getClass, heroDoll, heroFistStyle, heroSpriteStyle, heroSpriteId,
                       availableClassChanges, pickProfession,
                       investedAttrPoints, professionLack, eligibleProfessions, classAllowsWeapon, classAllowsOffHand,
                       SECOND_LEVEL, classLine, classIs, classBase, childClasses, classPowerKind });
})(window.RPG);
