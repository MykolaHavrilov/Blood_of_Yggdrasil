// ============================================================
// stats.js — АТРИБУТИ персонажа та їхній вплив на бій
//   Сила (str), Спритність (agi), Інтелект (int),
//   Витривалість (vit), Дух (spi)
//
// Атрибути зберігаються в сейві: save.character.attrs
// За кожен новий рівень персонаж отримує POINTS_PER_LEVEL вільних очок
// (save.character.freePoints), які гравець вкладає на сторінці «Персонаж».
// Речі теж можуть давати атрибути: stats: { str: 1, agi: 1 }.
//
// Підключається ПІСЛЯ data/classes.js і ДО character.js.
// ============================================================

(function (RPG) {
  const ATTRS = {
    str: "Сила",
    agi: "Спритність",
    int: "Інтелект",
    vit: "Витривалість",
    spi: "Дух"
  };

  // Скільки вільних очок дається за кожен новий рівень
  const POINTS_PER_LEVEL = 3;

  // Верхні межі (у відсотках), щоб не було 100% криту чи блоку
  const CAP = {
    critFromAttr: 30,   // атрибути додають до криту не більше +30%
    blockFromAttr: 25,  // атрибути дають блок не більше 25%
    dodgeFromAttr: 20,  // атрибути дають ухилення не більше 20%
    crit: 100,          // загальний шанс криту — макс. 100% (з легендарними речами теж)
    dodge: 70,          // загальний шанс ухилитися — макс. 70% (рішення користувача 2026-11-25)
    accuracy: 160,      // точність — макс. 160 (і героям, і ворогам): зрізає ухилення цілі щонайбільше на 60 п.
    critRes: 40,        // стійкість до криту (слот тіла, штанів і амулета + артефакти) — макс. 40: крит ворога ×1,5 → не слабший за ×1,1
    ccRes: 50,          // стійкість до контролю (слот броні й щита) — макс. 50%: шанс, що оглушення, заморозка чи корені не ляжуть (battle.js → ccFactor)
    speed: 250,         // максимальна швидкість без професії (з легендарними речами й володінням теж)
    speedProf: 350,     // з професією (тір 2) і від 25 рівня
    speedProf2: 450,    // з другою професією (тір 3, коли з'явиться) і від 51 рівня — character.js → speedCap
    critDmgBase: 150,   // сила критичного удару без бонусів: крит = ×1,5 шкоди
    critDmg: 500,       // сила криту — макс. 500% (×5); бонус — зі слотів речей (rarity.js, data/itemslots.js)
    block: 50,          // загальний шанс блоку фіз. / маг. — макс. 50%
    defReduce: 70       // захист / магічний захист зменшують шкоду не більше ніж на 70% (battle.js → mitigate) — і героям, і ворогам
    // Легендарні речі додають крит, ухилення і швидкість уже ПІСЛЯ першого обмеження,
    // але остаточні межі (100% / 70% / швидкість 250–450) діють і на них (див. calcStats у character.js)
  };

  // «М'яке» зростання: перші очки дають багато, далі все менше,
  // значення ніколи не перевищить cap. k — скільки очок дає половину cap.
  // Точність (план бойових механік, пункт 1; рішення користувача 2026-12-11): основа 100 у героїв і ворогів,
  // +0,3 за очко Спритності, слоти речей (зброя, наручі, кільця), межа CAP.accuracy.
  // Ухилення цілі в бою = ухилення − (точність − 100), але не нижче minDodge (battle.js → effDodge).
  // Вороги (рішення користувача 2026-12-11): точність лише від власних атрибутів (без речей), і зрізають ухилення героя
  // щонайбільше на enemyMaxCut (половину); без цієї межі — лише ролі fullCutRoles (вбивці: тіньові й кинджальники з 3 світу).
  const ACCURACY = { base: 100, perAgi: 0.3, minDodge: 5, enemyMaxCut: 0.5, fullCutRoles: ["assassin"] };

  function soft(points, k, cap) {
    if (points <= 0) return 0;
    return cap * points / (points + k);
  }

  // Що дають атрибути. Результат ДОДАЄТЬСЯ до характеристик професії.
  //   hp/mp            — максимум здоров'я та мани
  //   attack / magic   — фізична шкода / сила заклинань
  //   defense          — зменшує фізичну шкоду, magicDefense — магічну
  //   speed            — хто б'є першим + шанс додаткового швидкого удару
  //   crit, blockPhys, blockMag — шанси у відсотках
  //   hpRegen / mpRegen — скільки відновлюється за 1 секунду (і в бою: 1 раунд = 1 с; поза боєм — тиком раз на 10 с);
  //                       ще + «Відновлення HP / MP, % за 1 с» з речей — відсоток від максимуму (character.js → regenPerSecond)
  // Атака й Сила магії залежать від професії (classes.js → dmgAttrs): частка 1 = DMG_PER_POINT за очко.
  // Без професії (монстри, monstergear.js) — DEFAULT_DMG, як було раніше в усіх.
  const DMG_PER_POINT = 2;
  const DEFAULT_DMG = { attack: { str: 1, agi: 0.25 }, magic: { int: 1, spi: 0.25 } };
  function dmgAttrs(classId) {
    const d = classId && RPG.getClass ? RPG.getClass(classId).dmgAttrs : null;
    return { attack: d?.attack || DEFAULT_DMG.attack, magic: d?.magic || DEFAULT_DMG.magic };
  }
  const dmgFrom = (a, w) => Object.entries(w).reduce((s, [k, v]) => s + (a[k] || 0) * v * DMG_PER_POINT, 0);

  function attrBonuses(a, classId = null) {
    const d = dmgAttrs(classId);
    return {
      hp:           a.vit * 10,
      mp:           a.int * 6 + a.spi * 2,
      attack:       dmgFrom(a, d.attack),
      magic:        dmgFrom(a, d.magic),
      defense:      a.vit * 1 + a.str * 0.5,
      magicDefense: a.spi * 1 + a.int * 0.3,
      speed:        a.agi * 0.5,
      crit:         soft(a.agi, 100, CAP.critFromAttr),
      dodge:        soft(a.agi, 150, CAP.dodgeFromAttr),
      accuracy:     a.agi * ACCURACY.perAgi,           // до основи 100 (character.js); у ворогів — від прихованих речей
      blockPhys:    soft(a.agi * 0.5 + a.str * 0.5, 120, CAP.blockFromAttr),
      blockMag:     soft(a.spi, 120, CAP.blockFromAttr),
      hpRegen:      a.vit * 0.2 + a.str * 0.1,      // за 1 секунду (рішення користувача 2026-11-25)
      mpRegen:      a.spi * 0.2 + a.int * 0.1
    };
  }

  // Що дає кожен атрибут — для підказок «i» на сторінці «Персонаж».
  // ПОВИННО збігатися з attrBonuses вище (коефіцієнти — за 1 очко).
  //   per — лінійні частки: { атрибут: скільки за 1 очко }
  //   soft — «м'яке» зростання (шанс %, що сповільнюється): атрибути, від яких залежить, і межа
  //   base — стале значення без атрибутів
  const ATTR_EFFECTS = {
    hp:           { per: { vit: 10 } },
    mp:           { per: { int: 6, spi: 2 } },
    attack:       { per: { str: 2, agi: 0.5 } },
    magic:        { per: { int: 2, spi: 0.5 } },
    defense:      { per: { vit: 1, str: 0.5 } },
    magicDefense: { per: { spi: 1, int: 0.3 } },
    speed:        { per: { agi: 0.5 } },
    crit:         { soft: ["agi"], cap: CAP.critFromAttr },
    dodge:        { soft: ["agi"], cap: CAP.dodgeFromAttr },
    accuracy:     { per: { agi: ACCURACY.perAgi } },
    blockPhys:    { soft: ["agi", "str"], cap: CAP.blockFromAttr },
    blockMag:     { soft: ["spi"], cap: CAP.blockFromAttr },
    hpRegen:      { per: { vit: 0.2, str: 0.1 } },
    mpRegen:      { per: { spi: 0.2, int: 0.1 } }
  };

  // ATTR_EFFECTS для професії: Атака й Сила магії — з її dmgAttrs
  function attrEffectsFor(classId = null) {
    const d = dmgAttrs(classId);
    const per = w => Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v * DMG_PER_POINT]));
    return { ...ATTR_EFFECTS, attack: { per: per(d.attack) }, magic: { per: per(d.magic) } };
  }

  // Внесок атрибутів у характеристики: { key: [{ label, value }] } — сума дорівнює attrBonuses(a, classId)
  function attrContrib(a, classId = null) {
    const bonus = attrBonuses(a, classId);
    const out = {};
    for (const [key, eff] of Object.entries(attrEffectsFor(classId))) {
      const parts = [];
      if (eff.base) parts.push({ label: "Базове відновлення", value: eff.base });
      for (const [attr, k] of Object.entries(eff.per || {})) {
        if (a[attr]) parts.push({ label: ATTRS[attr], value: a[attr] * k });
      }
      if (eff.soft && bonus[key]) {
        parts.push({ label: eff.soft.map(x => ATTRS[x]).join(", "), value: bonus[key] });
      }
      if (parts.length) out[key] = parts;
    }
    return out;
  }

  // На що впливає атрибут: [{ key, value }] — value: скільки дає зараз (при total очках у цьому атрибуті)
  function attrEffects(attr, a, classId = null) {
    const out = [];
    for (const [key, eff] of Object.entries(attrEffectsFor(classId))) {
      if (eff.per && eff.per[attr]) {
        out.push({ key, value: (a[attr] || 0) * eff.per[attr] });
      } else if (eff.soft && eff.soft.includes(attr)) {
        // скільки дає саме цей атрибут: різниця з ним і без нього
        const without = { ...a, [attr]: 0 };
        const value = attrBonuses(a)[key] - attrBonuses(without)[key];
        out.push({ key, value });
      }
    }
    return out;
  }

  // Сталі бонуси атрибутів за рівні (classes.js → levelAttrs).
  // Рахуються по всьому шляху професій: попередні (classHistory) + поточна.
  // Попередня професія дає лише рівні до своєї carryLevel (Селянин — до 15-го): рівні понад неї
  // після зміни професії нічого не додають. Разового бонусу за перехід на професію немає.
  // Нічого не зберігається в сейві — завжди обчислюється, тож зміна чисел
  // у classes.js одразу застосовується і до старих персонажів.
  function levelAttrs(save) {
    const ch = save.character;
    const out = {};
    for (const key in ATTRS) out[key] = 0;
    const path = [...(ch.classHistory || []), { classId: ch.classId, level: ch.level }];
    path.forEach((step, i) => {
      const cls = RPG.getClass(step.classId);
      const last = i === path.length - 1;
      const top = !last && cls.carryLevel ? Math.min(step.level || 1, cls.carryLevel) : (step.level || 1);
      const levels = Math.max(0, top - 1);
      for (const key in cls.levelAttrs || {}) out[key] += cls.levelAttrs[key] * levels;
    });
    return out;
  }

  // «+1 Сила, +1 Спритність» — для повідомлень
  function describeAttrs(obj, times = 1) {
    return Object.entries(obj || {})
      .filter(([, v]) => v)
      .map(([k, v]) => `+${v * times} ${ATTRS[k] || k}`)
      .join(", ");
  }

  // Атрибути персонажа + сталі бонуси за рівні + бонуси з усіх вдягнених речей
  function totalAttrs(save) {
    const own = save.character.attrs || {};
    const byLevel = levelAttrs(save);
    const total = {};
    for (const key in ATTRS) total[key] = (own[key] || 0) + byLevel[key];
    for (const slot in save.equipment) {
      const st = RPG.itemStats(save.equipment[slot]);   // з урахуванням рідкості
      for (const key in st) {
        if (key in ATTRS) total[key] += st[key];
      }
    }
    // Руни в гніздах вдягнених речей (Уруз, Алатир, Ансуз, Рід — data/runes.js → runeAttrs)
    if (RPG.runeAttrs) { const ra = RPG.runeAttrs(save); for (const key in ra) total[key] += ra[key]; }
    return total;
  }

  // Вкласти одне вільне очко в атрибут
  function addAttrPoint(save, key) {
    const ch = save.character;
    if (!ATTRS[key] || !(ch.freePoints > 0)) return false;
    ch.attrs[key] = (ch.attrs[key] || 0) + 1;
    ch.freePoints--;
    return true;
  }

  Object.assign(RPG, { ACCURACY, ATTRS, POINTS_PER_LEVEL, STAT_CAP: CAP, soft, attrBonuses, levelAttrs, describeAttrs, totalAttrs, addAttrPoint,
    ATTR_EFFECTS, attrEffectsFor, attrContrib, attrEffects, DMG_PER_POINT, dmgAttrs });
})(window.RPG);
