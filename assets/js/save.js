// ============================================================
// ЗБЕРЕЖЕННЯ: IndexedDB + експорт/імпорт JSON
// Якщо IndexedDB недоступна (деякі браузери при відкритті файлу
// подвійним кліком або в приватному режимі) — сейви пишуться
// в localStorage, щоб гра все одно працювала.
// Усі функції доступні як RPG.saveGame(...), RPG.loadGame(...) і т.д.
// ============================================================

(function (RPG) {
  const DB_NAME = "rpg_game";
  const DB_VERSION = 1;          // версія СТРУКТУРИ бази (сховищ)
  const STORE = "saves";
  const LS_PREFIX = "rpg_save_"; // запасне сховище в localStorage

  const SAVE_VERSION = 11;        // версія ФОРМАТУ сейву (полів усередині)
  const CURRENT_SLOT_KEY = "rpg_current_slot";

  // ---------- Відкриття бази ----------

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error("IndexedDB недоступна")); return; }
      let req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); }
      catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error("База заблокована іншою вкладкою"));
    });
    return dbPromise;
  }

  function idbRequest(mode, action) {
    return openDB().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }

  // ---------- Запасне сховище: localStorage ----------

  const lsStore = {
    put(save) { localStorage.setItem(LS_PREFIX + save.id, JSON.stringify(save)); },
    get(id) {
      const raw = localStorage.getItem(LS_PREFIX + id);
      return raw ? JSON.parse(raw) : null;
    },
    getAll() {
      const out = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(LS_PREFIX)) {
          try { out.push(JSON.parse(localStorage.getItem(key))); } catch (e) {}
        }
      }
      return out;
    },
    delete(id) { localStorage.removeItem(LS_PREFIX + id); }
  };

  // Пробує IndexedDB; якщо не вийшло — localStorage
  async function withStore(idbAction, lsAction) {
    try {
      return await idbAction();
    } catch (e) {
      console.warn("[save] IndexedDB не спрацювала, використовую localStorage:", e);
      return lsAction();
    }
  }

  // ---------- Основні операції ----------

  async function saveGame(save) {
    // «Вигляд» героя групи (party.js → memberSave) — зберігаємо справжній спільний сейв
    while (save && save.memberIndex && Object.getPrototypeOf(save) !== Object.prototype) save = Object.getPrototypeOf(save);
    save.savedAt = Date.now();
    save.saveVersion = SAVE_VERSION;
    // зберігаємо «чисту» копію, без посилань на щось стороннє
    const copy = JSON.parse(JSON.stringify(save));
    await withStore(
      () => idbRequest("readwrite", store => store.put(copy)),
      () => lsStore.put(copy)
    );
    return save;
  }

  async function loadGame(slotId) {
    if (!slotId) return null;
    let save = await withStore(
      () => idbRequest("readonly", store => store.get(slotId)),
      () => lsStore.get(slotId)
    );
    // сейв міг потрапити в localStorage раніше, коли IndexedDB не працювала
    if (!save) { try { save = lsStore.get(slotId); } catch (e) {} }
    return save ? migrateSave(save) : null;
  }

  async function listSaves() {
    const fromDb = (await withStore(
      () => idbRequest("readonly", store => store.getAll()),
      () => []
    )) || [];
    let fromLs = [];
    try { fromLs = lsStore.getAll(); } catch (e) {}

    // об'єднуємо без дублікатів
    const map = new Map();
    for (const s of [...fromLs, ...fromDb]) if (s && s.id) map.set(s.id, s);
    return [...map.values()].sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)); // найновіші першими
  }

  async function deleteSave(slotId) {
    await withStore(
      () => idbRequest("readwrite", store => store.delete(slotId)),
      () => {}
    );
    try { lsStore.delete(slotId); } catch (e) {}
    if (getCurrentSlot() === slotId) setCurrentSlot(null);
  }

  // ---------- Поточний слот (яку гру зараз граємо) ----------
  // Зберігається в localStorage, щоб сторінки pages/*.html знали, що завантажити

  function setCurrentSlot(slotId) {
    try {
      if (slotId) localStorage.setItem(CURRENT_SLOT_KEY, slotId);
      else localStorage.removeItem(CURRENT_SLOT_KEY);
    } catch (e) {}
  }

  function getCurrentSlot() {
    return RPG.storage.get(CURRENT_SLOT_KEY);
  }

  async function loadCurrentGame() {
    const save = await loadGame(getCurrentSlot());
    // гнізда під руни видно лише після прочитання книги «Руни Небесної Кузні» (rarity.js → SOCKETS)
    RPG.uiRunesSeen = !!save?.books?.runesRead;
    return save;
  }

  // Новий унікальний слот: "slot_1760797200000"
  function newSlotId() {
    return "slot_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
  }

  // ---------- Міграція та перевірка сейву ----------
  // Викликається при КОЖНОМУ завантаженні. Коли змінюєш формат сейву,
  // збільш SAVE_VERSION і додай сюди блок "if (save.saveVersion < N)".

  // Зводить неповні стопки однакових предметів докупи (напр. після
  // збільшення maxStack дві клітинки по 99 хвостів стають однією на 198)
  // maxOf — ліміт стопки (для скрині — свій, RPG.chestStackMax)
  function compactStacks(list, maxOf = null) {
    const out = [];
    for (const entry of list) {
      if (RPG.ITEMS[entry.id]?.stackable) {
        RPG.addToList(out, entry.id, entry.qty, maxOf);
        // замок стопки (character.js → isItemLocked) не губиться при зведенні: закритий, якщо закрита хоч одна
        if (typeof entry.lock === "boolean") for (const e of out) if (e.id === entry.id) e.lock = e.lock === true || entry.lock;
      }
      else out.push(entry);
    }
    return out;
  }

  // ---------- Ремонт типів (аудит 2026-12-05) ----------
  // migrateSave заповнює поля через «??=», тобто лише ВІДСУТНІ. Поле неправильного типу (рядок замість масиву,
  // null у списку, число замість об'єкта) раніше «клало» гру. Тут таке поле прибирається, а далі migrateSave
  // чи функція-доступ (quests.js → state, party.js → partyState, …) ставить значення за замовчуванням.
  // Перевіряє tools/test.js → «сейв: фаззинг».
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const isRef = v => typeof v === "string" || (isObj(v) && typeof v.id === "string");
  // Поля save.story, що мають бути об'єктами (решта — позначки true/false), і лічильники в них (quests.js)
  const STORY_OBJ = ["blueprints", "board", "coal", "comm", "craftOrders", "explore", "gate", "hearts", "houseQuest", "orders", "potionOrders", "profession", "scrooge", "second", "shaman", "veles"];
  const STORY_NUM = { gate: ["part", "kills"], explore: ["part", "kills"], profession: ["part", "kills"], coal: ["part"],
    shaman: ["stage", "kills"], veles: ["stage"] };
  const QUEST_KINDS = ["kill", "bring"];
  const dropIf = (o, k, bad) => { if (k in o && bad(o[k])) delete o[k]; };
  const needObj = (o, k) => dropIf(o, k, v => !isObj(v));
  const needArr = (o, k) => dropIf(o, k, v => !Array.isArray(v));
  const needNum = (o, k, min = 0) => dropIf(o, k, v => !Number.isFinite(v) || v < min);
  // Розвилки навичок (пункт 15: { id: { 5: 0|1, 10: 0|1 } }) і досвід навичок (пункт 16: { id: очки }); старі сейви — порожні (досвід з 0)
  function repairSkillProgress(ch) {
    if (!isObj(ch.forks)) ch.forks = {};
    if (!isObj(ch.skillExp)) ch.skillExp = {};
    for (const id of Object.keys(ch.forks)) {
      const f = ch.forks[id];
      if (!RPG.FORKS?.[id] || !isObj(f)) { delete ch.forks[id]; continue; }
      for (const t of Object.keys(f)) if (!RPG.FORKS[id][t] || (f[t] !== 0 && f[t] !== 1)) delete f[t];
    }
    for (const id of Object.keys(ch.skillExp)) if (!RPG.SKILLS?.[id] || !Number.isFinite(ch.skillExp[id]) || ch.skillExp[id] < 0) delete ch.skillExp[id];
  }
  // Річ: слоти характеристик ref.sl — пари [ключ, число]; зіпсовані пари прибираються
  const ELEMENT_IDS = ["fire", "earth", "water", "wind", "light", "dark"];   // data/enemies.js → ELEMENTS
  function repairRef(ref) {
    if (!isObj(ref)) return ref;
    needObj(ref, "aff");
    if ("el" in ref && !ELEMENT_IDS.includes(ref.el)) delete ref.el;          // стихія речі (rarity.js → rollDropElement)
    if ("sl" in ref) {
      if (!Array.isArray(ref.sl)) delete ref.sl;
      else ref.sl = ref.sl.filter(p => Array.isArray(p) && typeof p[0] === "string" && Number.isFinite(p[1]));
    }
    return ref;
  }
  const repairList = list => list.filter(isRef).map(repairRef);
  // Стан сюжетного завдання: лічильники — невід'ємні числа, нагороди — масив
  function repairProgress(st, fields) {
    for (const f of fields) if (!Number.isFinite(st[f]) || st[f] < 0) st[f] = 0;
    needArr(st, "rewards");
  }
  function repairHero(ch, equipment) {
    for (const k of ["exp", "totalExp", "gold", "kills", "deaths", "freePoints", "hp", "mp", "regenAt"]) needNum(ch, k);
    needNum(ch, "level", 1);
    needArr(ch, "classHistory");
    for (const k of ["attrs", "mastery", "skills", "profQuest", "perun", "forks", "skillExp", "know"]) needObj(ch, k);
    if (ch.profQuest) repairProgress(ch.profQuest, ["part", "kills"]);   // шлях професії напарника (quests.js → professionState)
    // Умови черги дій (character.js → queueRule): масив до 6 рядків, кожен — null або { when, off }
    if (ch.queueRules !== undefined) {
      if (!Array.isArray(ch.queueRules)) delete ch.queueRules;
      else ch.queueRules = ch.queueRules.slice(0, RPG.QUEUE_SIZE || 6).map(r => (isObj(r) ? r : null));
    }
    if (isObj(equipment)) for (const slot in equipment) {
      if (isRef(equipment[slot])) repairRef(equipment[slot]); else delete equipment[slot];
    }
  }
  // ---------- Дві групи (groups.js; етап 6 плану «Тактика і друга група», v0.9.73) ----------
  // Поля активної групи лежать у корені сейву, неактивної — у save.groups.other (той самий вигляд + no: 1|2).
  // swapGroupFields міняє їх місцями; спільне героя (золото, знання й майстерність ремесла, алхімія) лишається з активним героєм.
  const GROUP_KEYS = ["character", "equipment", "battleQueue", "party", "inventory", "location", "travel", "dungeon", "belt", "fieldLoot",
    "formation", "formationAt", "walkOrder", "expeditions", "expedition", "keys", "runePouch", "runes", "embers", "logLoc"];
  const GROUP_SHARED_CHAR = ["gold", "know", "craft", "alchemy"];
  function swapGroupFields(save) {
    const g = save.groups, o = isObj(g) ? g.other : null;
    if (!isObj(o)) return false;
    const out = {};
    for (const k of GROUP_KEYS) {
      if (k in save) out[k] = save[k];
      delete save[k];
      if (o[k] !== undefined) save[k] = o[k];
    }
    const from = out.character, to = save.character;
    if (isObj(from) && isObj(to)) for (const k of GROUP_SHARED_CHAR) {
      if (k in from) { to[k] = from[k]; delete from[k]; } else delete to[k];
    }
    out.no = g.active === 2 ? 2 : 1;
    g.active = out.no === 2 ? 1 : 2;
    g.other = out;
    return true;
  }
  // Напарник групи, гість кімнати чи герой, що чекає в гільдії: { id, character, equipment, battleQueue }
  const isMember = m => isObj(m) && isObj(m.character) && isObj(m.equipment);
  function repairGroups(save) {
    if (!("groups" in save)) return;
    const g = save.groups;
    if (!isObj(g)) { delete save.groups; return; }
    if (g.active !== 1 && g.active !== 2) g.active = 1;
    if (g.other != null && !(isObj(g.other) && isObj(g.other.character))) g.other = null;
    if (!g.other) { g.other = null; g.active = 1; }   // неактивної групи немає — чинні поля й є групою 1
    else g.other.no = g.active === 2 ? 1 : 2;
    g.waiting = Array.isArray(g.waiting) ? g.waiting.filter(isMember) : [];
    for (const m of g.waiting) { repairHero(m.character, m.equipment); needArr(m, "battleQueue"); }
    if (g.notice !== undefined && typeof g.notice !== "string") delete g.notice;
  }

  function repairTypes(save) {
    repairGroups(save);
    for (const k of ["character", "equipment", "quests", "story", "settings", "location", "lootLuck", "keys"]) needObj(save, k);
    for (const k of ["inventory", "party", "battleQueue", "belt"]) needArr(save, k);
    if (save.character) repairHero(save.character, save.equipment);
    if (save.inventory) save.inventory = repairList(save.inventory);
    if (isObj(save.chests)) for (const sid in save.chests) if (Array.isArray(save.chests[sid])) save.chests[sid] = repairList(save.chests[sid]);
    if (save.party) {
      save.party = save.party.filter(m => isObj(m) && isObj(m.character) && isObj(m.equipment));
      for (const m of save.party) { repairHero(m.character, m.equipment); needArr(m, "battleQueue"); }
    }
    // Гостьова кімната дому (party.js → house.guests): напарники того ж вигляду, що в save.party; soloIds — масив id
    if (Array.isArray(save.houses)) for (const h of save.houses) {
      if (!isObj(h)) continue;
      if (h.guests !== undefined) {
        h.guests = Array.isArray(h.guests) ? h.guests.filter(m => isObj(m) && isObj(m.character) && isObj(m.equipment)) : [];
        for (const m of h.guests) { repairHero(m.character, m.equipment); needArr(m, "battleQueue"); }
      }
      if (h.soloIds !== undefined && !Array.isArray(h.soloIds)) delete h.soloIds;
      if (h.soloIds2 !== undefined && !Array.isArray(h.soloIds2)) delete h.soloIds2;   // «самотужки» групи 2 (party.js → soloKey)
    }
    // Завдання гільдії: списки — масиви об'єктів; у взятих і запропонованих є вид і нагорода { exp, gold, items: [] }
    const q = save.quests;
    if (q) {
      for (const k of ["offers", "active", "bounties"]) needArr(q, k);
      needNum(q, "done"); needNum(q, "nextId", 1);
      if (q.bounties) q.bounties = q.bounties.filter(isObj);
      for (const k of ["offers", "active"]) {
        if (!q[k]) continue;
        q[k] = q[k].filter(x => isObj(x) && QUEST_KINDS.includes(x.kind));
        for (const x of q[k]) {
          if (!isObj(x.reward)) x.reward = {};
          const r = x.reward;
          r.items = Array.isArray(r.items) ? r.items.filter(i => isObj(i) && typeof i.id === "string") : [];
          if (!Number.isFinite(r.exp)) r.exp = 0;
          if (!Number.isFinite(r.gold)) r.gold = 0;
        }
      }
    }
    if (save.story) {
      for (const k of STORY_OBJ) needObj(save.story, k);
      if (save.story.board && !Array.isArray(save.story.board.cards)) delete save.story.board;   // party.js → boardState роздасть нові
      for (const [k, fields] of Object.entries(STORY_NUM)) if (save.story[k]) repairProgress(save.story[k], fields);
    }
  }

  // inner — повторний прохід для неактивної групи (поля підставлено swapGroupFields)
  function migrateSave(save, inner = false) {
    const ITEMS = RPG.ITEMS;
    repairTypes(save);
    // Заповнюємо поля, яких могло не бути у старих сейвах
    save.character ??= {};
    save.character.name ??= "Герой";
    save.character.classId = RPG.CLASSES[save.character.classId] ? save.character.classId : RPG.DEFAULT_CLASS;
    save.character.level ??= 1;
    save.character.exp ??= 0;
    save.character.totalExp ??= save.character.exp;
    save.character.classHistory ??= [];
    save.character.gold ??= 0;
    save.character.kills ??= 0;
    save.equipment ??= {};
    save.inventory ??= [];
    // Версія 7: власні доми (character.js → HOUSES) — список, бо згодом будуть доми в інших містах
    if (!Array.isArray(save.houses)) save.houses = [];
    // Версія 10: гнізда під руни (ref.sockets / ref.runes) — розігруються в RPG.normalizeRef для речей, у яких їх ще немає
    // Версія 9: пояс з 5 слотами для мішечків (character.js → BELT_SLOTS)
    if (!Array.isArray(save.belt)) save.belt = [];
    save.belt = save.belt.slice(0, RPG.BELT_SLOTS || 5).map(id => (ITEMS[id]?.type === "pouch" ? id : null));
    while (save.belt.length < (RPG.BELT_SLOTS || 5)) save.belt.push(null);
    // Версія 8: куплені книги (data/books.js) — { forge: true }
    if (!save.books || typeof save.books !== "object" || Array.isArray(save.books)) save.books = {};
    // Версія 6: скрині — окремі сховища save.chests = { main: [...] } (пов'язані скрині ділять одне сховище).
    // Стара скриня Домівки (save.chest) переїжджає в сховище "main".
    save.chests = (save.chests && typeof save.chests === "object" && !Array.isArray(save.chests)) ? save.chests : {};
    if (Array.isArray(save.chest)) save.chests.main = (save.chests.main || []).concat(save.chest);
    delete save.chest;
    save.chests.main ??= [];
    for (const sid in save.chests) if (!Array.isArray(save.chests[sid])) save.chests[sid] = [];
    // Кишеня для ключів від данжів (dungeon.js): ключі з інвентаря/скринь переїжджають туди
    if (RPG.migrateKeys) RPG.migrateKeys(save); else save.keys ??= {};
    RPG.migrateRunePouch?.(save);                        // мішечок для рун: руни, що опинились в інвентарі, — у мішечок
    RPG.tickEmbers?.(save);                              // жарини Небесного горна, що встигли згаснути (character.js → EMBER)
    RPG.scroogeTick?.(save);                             // доручення Скруджа: година минула — корони зникають (quests.js → SCROOGE)
    RPG.commTick?.(save);                                // особливі доручення NPC: строки, «тане», смерті (commissions.js)
    save.location ??= { map: RPG.DEFAULT_LOCATION, page: "game" };
    const loc = RPG.LOCATIONS[save.location.map];
    if (!loc || loc.locked) save.location.map = RPG.DEFAULT_LOCATION;
    save.settings ??= { battleView: "stepByStep" };
    // Журнали (journal.js): журнал подій (500) і журнал бою (100 боїв); старий спільний журнал ділиться на два
    save.battleLog = Array.isArray(save.battleLog) ? save.battleLog.filter(r => r && Array.isArray(r.lines)) : [];
    if (RPG.migrateJournal) RPG.migrateJournal(save);
    else if (!Array.isArray(save.eventLog)) save.battleLog = save.battleLog.slice(-100);   // сторінка без journal.js — поділить пізніше
    if (Array.isArray(save.eventLog)) {
      save.eventLog = save.eventLog.filter(r => r && Array.isArray(r.lines)).slice(-(RPG.EVENT_LOG_MAX || 500));
      save.battleLog = save.battleLog.slice(-(RPG.BATTLE_LOG_MAX || 100));
    }
    save.battleQueue ??= ["attack"];
    save.battleQueue = save.battleQueue.slice(0, RPG.QUEUE_SIZE || 6);
    if (!save.battleQueue.some(Boolean)) save.battleQueue = ["attack"];

    // Версія 2: атрибути, вільні очки, відновлення з часом, скриня, смерті
    if ((save.saveVersion || 1) < 2) {
      const cls = RPG.getClass(save.character.classId);
      save.character.attrs ??= { ...cls.baseAttrs };
      // очки за вже здобуті рівні — щоб старий герой не втратив розвиток
      save.character.freePoints ??= (save.character.level - 1) * RPG.POINTS_PER_LEVEL;
    }
    save.character.attrs ??= { ...RPG.getClass(save.character.classId).baseAttrs };
    save.character.freePoints ??= 0;
    save.character.deaths ??= 0;
    save.character.regenAt ??= Date.now();
    // «Благословіння Перуна» (character.js → PERUN): головному героєві нижче 5 рівня — один раз (нова гра — при першому
    // завантаженні; наявні сейви — при першому запуску оновленої гри). Найманим героям не дається.
    if (save.character.perun === undefined && (save.character.level || 1) < (RPG.PERUN?.untilLevel || 5)) RPG.grantPerun?.(save);
    // Бестіарій (bestiary.js): у старих сейвах, де вже були перемоги, книга знайдеться після першої будь-якої перемоги
    if (save.bestiary === undefined) { save.bestiary = {}; if ((save.character.kills || 0) > 0 && !save.books?.bestiary) save.bestiaryLegacy = true; }
    for (const m of save.party || []) if (m?.character && m.character.hireLevels == null && RPG.heroLevels) m.character.hireLevels = RPG.heroLevels(m.character);   // рахунок гри
    if (save.hardcore && !save.hcKey) save.hcKey = "hc_" + save.id + "_" + (save.createdAt || 0);   // смертельний режим (save.js → hcBuried)
    // Режим складності (character.js → DIFFICULTY, з v0.9.61): наявні сейви — «Звичайний»; незнайомий запис — теж
    if (!["easy", "normal", "tactic", "custom"].includes(save.difficulty)) { save.difficulty = "normal"; save.difficultyMin = Math.min(save.difficultyMin ?? 1, 1); }
    if (typeof save.difficultyMin !== "number") save.difficultyMin = save.difficulty === "easy" || save.difficulty === "custom" ? 0 : 1;
    if (save.difficulty === "custom" && RPG.difficultyCustom) save.difficultyCustom = RPG.difficultyCustom(save.difficultyCustom);

    // Версія 4: новий список предметів — старі ID замінюються новими (рідкість зберігається),
    // слоти «ring» → «ring1». Плюс володіння зброєю, навички, завдання.
    const REN = RPG.ITEM_RENAMES || {};
    const renameRef = ref => {
      if (typeof ref === "string") return REN[ref] || ref;
      if (ref && REN[ref.id]) ref.id = REN[ref.id];
      return ref;
    };
    if (save.equipment.ring && !save.equipment.ring1) save.equipment.ring1 = save.equipment.ring;
    delete save.equipment.ring;
    for (const slot in save.equipment) save.equipment[slot] = renameRef(save.equipment[slot]);
    save.inventory = save.inventory.map(renameRef);
    for (const sid in save.chests) save.chests[sid] = save.chests[sid].map(renameRef);
    save.character.mastery ??= {};
    save.character.skills ??= {};
    repairSkillProgress(save.character);

    // Версія 3: рідкість речей. Старі речі (рядок-ID) стають білими (common)
    for (const slot in save.equipment) save.equipment[slot] = RPG.normalizeRef(save.equipment[slot]);
    save.inventory = save.inventory.map(RPG.normalizeRef).filter(Boolean);
    for (const sid in save.chests) save.chests[sid] = save.chests[sid].map(RPG.normalizeRef).filter(Boolean);
    save.lootLuck = Object.assign(RPG.newLuck(), save.lootLuck || {});
    RPG.lootFilter(save);   // фільтр здобичі за рідкістю (старі сейви — вимкнено)

    // Прибираємо предмети, яких більше немає в довіднику
    for (const slot in save.equipment) {
      if (!ITEMS[save.equipment[slot]?.id] || !RPG.SLOTS[slot]) delete save.equipment[slot];
    }
    save.inventory = compactStacks(save.inventory.filter(entry => ITEMS[entry.id] && entry.qty > 0));
    // Стопки в скрині зводяться під її ліміти (матеріали 1000, зілля 500). Якщо клітинок
    // більше, ніж місткість скрині, — нічого не губиться, просто нових речей не покласти.
    for (const sid in save.chests) {
      save.chests[sid] = compactStacks(save.chests[sid].filter(entry => ITEMS[entry.id] && entry.qty > 0),
        id => RPG.chestStackMax(id, sid));
    }

    // Версія 5: група героїв (save.party), сюжет (save.story: «Час дослідити», дошка оголошень)
    save.party = (Array.isArray(save.party) ? save.party : []).filter(m => m && m.character && m.equipment);
    save.story ??= {};
    // Напарник групи чи гість кімнати дому (party.js → house.guests) — ті самі виправлення
    const fixMember = m => {
      const ch = m.character;
      ch.classId = RPG.CLASSES[ch.classId] ? ch.classId : RPG.DEFAULT_CLASS;
      ch.level ??= 1; ch.exp ??= 0; ch.totalExp ??= ch.exp; ch.classHistory ??= [];
      ch.attrs ??= { ...RPG.getClass(ch.classId).baseAttrs };
      ch.freePoints ??= 0; ch.kills ??= 0; ch.deaths ??= 0; ch.regenAt ??= Date.now();
      ch.mastery ??= {}; ch.skills ??= {};
      // Розвилки навичок (пункт 15) і досвід навичок (пункт 16): { id: { 5: 0|1, 10: 0|1 } } і { id: очки }; старі сейви — порожні (досвід з 0)
      repairSkillProgress(ch);
      delete ch.gold;                                  // золото групи спільне
      for (const slot in m.equipment) {
        m.equipment[slot] = RPG.normalizeRef(renameRef(m.equipment[slot]));
        if (!ITEMS[m.equipment[slot]?.id] || !RPG.SLOTS[slot]) delete m.equipment[slot];
      }
      m.battleQueue = Array.isArray(m.battleQueue) ? m.battleQueue.slice(0, RPG.QUEUE_SIZE || 6) : [];
      if (!m.battleQueue.some(Boolean)) m.battleQueue = ["attack"];
      if (typeof ch.hp !== "number" || typeof ch.mp !== "number") {
        const st = RPG.calcStats({ ...save, character: ch, equipment: m.equipment });
        ch.hp = st.hp; ch.mp = st.mp;
      }
    };
    for (const m of save.party) fixMember(m);
    for (const h of save.houses) for (const m of (Array.isArray(h?.guests) ? h.guests : [])) fixMember(m);
    for (const m of save.groups?.waiting || []) fixMember(m);   // напарники розпущеної групи 2 чекають у гільдії Свартгарда (groups.js)

    // HP/MP мають бути числами (у старих сейвах могло бути 0 «до підрахунку»)
    if (typeof save.character.hp !== "number" || typeof save.character.mp !== "number") {
      RPG.fullHeal(save);
    }

    // Версія 11: рецепти тіру 4 — лише за кресленнями (data/profsets.js → T4_BLUEPRINT). Хто вже дійшов до Ванагейму — має всі.
    if ((save.saveVersion || 0) < 11 && RPG.isVanaheimOpen?.(save)) RPG.learnAllT4?.(save);
    // Креслення тірів 3, 5, 6, 7 (v0.7.0): рецепти — теж лише за кресленнями (data/profsets.js → TIER_BLUEPRINTS).
    // Тір, який гравець уже міг кувати, — вивчений: тір 3 — майстерність виду 20+ у будь-кого з групи або відкритий Альвгейм;
    // тіри 5–7 — відкритий світ ресурсів тіру (data/recipes.js → CRAFT_TIER_WORLD).
    // Позначка в сейві, а не saveVersion: на сторінках без data/worlds.js чи data/profsets.js міграцію треба відкласти.
    if (!save.story?.tierBp12 && RPG.learnAllTier && RPG.isWorldOpen) {
      (save.story ||= {}).tierBp12 = true;
      const heroes = [save.character, ...(save.party || []).map(m => m?.character)].filter(Boolean);
      const t3 = heroes.some(ch => Object.values(ch.craft?.cats || {}).some(c => (c?.level || 0) >= 20)) || RPG.isWorldOpen?.(save, 3)?.ok;
      if (t3) RPG.learnAllTier(save, 3);
      for (const t of [5, 6, 7]) {
        const w = RPG.CRAFT_TIER_WORLD?.[t] || { 5: 5, 6: 8, 7: 9 }[t];
        if (w && RPG.isWorldOpen?.(save, w)?.ok) RPG.learnAllTier(save, t);
      }
    }

    // Гартування до +25 (v0.9.24, rarity.js → retemperRef): віхи тепер кожні 4 рівні (+4, +8, …, +24), а не +3 / +6 / +10.
    // Рішення користувача 2026-11-28 — перерахувати: у кожної загартованої речі старі віхи прибираються й розігруються заново.
    // Позначка в сейві (як tierBp12), бо rarity.js є не на кожній сторінці.
    if (!save.story?.temper25 && RPG.retemperRef) {
      (save.story ||= {}).temper25 = true;
      const fix = ref => { if (ref && typeof ref === "object" && (ref.up || ref.upB)) RPG.retemperRef(ref); };
      for (const slot in save.equipment) fix(save.equipment[slot]);
      for (const m of save.party || []) for (const slot in m.equipment || {}) fix(m.equipment[slot]);
      save.inventory.forEach(fix);
      for (const sid in save.chests) save.chests[sid].forEach(fix);
      for (const e of save.expeditions || []) (e.bag?.items || []).forEach(fix);
      for (const d of save.deathBag || []) fix(d?.ref);
    }
    // Віхи гартування — не більше 4 влучань в одну характеристику (v0.9.25, rarity.js → capTemperRef):
    // надлишок (міг випасти при перерахунку v0.9.24) переходить в інші характеристики речі
    if (!save.story?.temperCap4 && RPG.capTemperRef) {
      (save.story ||= {}).temperCap4 = true;
      const fix = ref => { if (ref && typeof ref === "object" && ref.upB) RPG.capTemperRef(ref); };
      for (const slot in save.equipment) fix(save.equipment[slot]);
      for (const m of save.party || []) for (const slot in m.equipment || {}) fix(m.equipment[slot]);
      save.inventory.forEach(fix);
      for (const sid in save.chests) save.chests[sid].forEach(fix);
      for (const e of save.expeditions || []) (e.bag?.items || []).forEach(fix);
      for (const d of save.deathBag || []) fix(d?.ref);
    }
    // Віхи гартування — за позицією, а не за характеристикою (v0.9.30, rarity.js → posTemperRef):
    // у речей зі слотами ref.upB → ref.upP (слот 1 → позиція 0, інша характеристика → її перша позиція)
    if (!save.story?.temperPos && RPG.posTemperRef) {
      (save.story ||= {}).temperPos = true;
      const fix = ref => { if (ref && typeof ref === "object" && ref.upB) RPG.posTemperRef(ref); };
      for (const slot in save.equipment) fix(save.equipment[slot]);
      for (const m of save.party || []) for (const slot in m.equipment || {}) fix(m.equipment[slot]);
      save.inventory.forEach(fix);
      for (const sid in save.chests) save.chests[sid].forEach(fix);
      for (const e of save.expeditions || []) (e.bag?.items || []).forEach(fix);
      for (const d of save.deathBag || []) fix(d?.ref);
    }

    // Перехід на професію без бонусів (v0.9.44, рішення користувача 2026-12-06): від Селянина переходить лише здобуте
    // до 15 рівня (classes.js → carryLevel). У героїв, що взяли професію пізніше, — зняти вільні очки за рівні понад 15-й
    // (character.js → trimCarryPoints: спершу невкладені, далі вкладені, не нижче умов професії). Сталі атрибути за ці рівні
    // й разовий бонус професії рахуються щоразу (stats.js → levelAttrs), тож для них міграція не потрібна.
    // Позначка в сейві (як tierBp12), бо character.js є не на кожній сторінці.
    if (!save.story?.carry15 && RPG.trimCarryPoints) {
      (save.story ||= {}).carry15 = true;
      RPG.trimCarryPoints(save);
      for (const m of save.party || []) {
        if (!m?.character) continue;
        const view = Object.create(save);
        view.character = m.character;
        view.equipment = m.equipment;
        RPG.trimCarryPoints(view);
      }
    }

    // Етап 7 плану бойових механік: знання ремесла (craftknow.js). Старий сейв без поля know отримує знання
    // за вже набуту майстерність (кузня 2 × (рівень − 1), алхімія — рівень); зіпсоване — лагодиться
    RPG.knowState?.(save);

    // Неактивна група (groups.js): ті самі виправлення — її поля на час проходу підставляються в корінь сейву
    if (!inner && save.groups?.other) {
      swapGroupFields(save);
      try { migrateSave(save, true); } finally { swapGroupFields(save); }
    }
    save.saveVersion = SAVE_VERSION;
    return save;
  }

  // ---------- Експорт / імпорт JSON-файлу ----------

  const TRANSLIT = {
    а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z",
    и: "y", і: "i", ї: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p",
    р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh",
    щ: "shch", ь: "", ю: "iu", я: "ia", ы: "y", э: "e", ё: "io", ъ: "", "'": "", "’": ""
  };
  function translit(text) {
    return [...String(text)].map(ch => {
      const low = ch.toLowerCase();
      if (!(low in TRANSLIT)) return ch;
      const t = TRANSLIT[low];
      return ch !== low && t ? t[0].toUpperCase() + t.slice(1) : t;
    }).join("");
  }

  // ---------- Захист файлу збереження ----------
  // Файл містить дані у зашифрованому вигляді + цифровий підпис (HMAC-SHA256).
  // Якщо в файлі змінити хоч один символ — підпис не збігається, і імпорт відхиляється.
  // SHA-256 написано на чистому JS (без crypto.subtle), бо crypto.subtle
  // не працює при відкритті гри з file:// і з http:// у локальній мережі.
  // УВАГА: не змінюй SAVE_SECRET без потреби — усі раніше експортовані файли
  // перестануть імпортуватися.

  const SAVE_SECRET = "Rpg#Game_v2::9fK2-x7Lq!pZ4@wN8-sT1&vB6^hJ3*mC5%dR0~eY";
  const FILE_FORMAT = "rpg-save";
  const FILE_VERSION = 2;          // версія формату ФАЙЛУ (1 = старий відкритий JSON)
  const TAMPERED_MSG = "Файл було змінено. завантаження неможливо. Ми підтримуємо чесну гру =)";

  const SHA_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  // SHA-256 від масиву байтів → Uint8Array(32)
  function sha256(bytes) {
    const len = bytes.length;
    const total = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    const bits = len * 8;
    const view = new DataView(buf.buffer);
    view.setUint32(total - 8, Math.floor(bits / 0x100000000));
    view.setUint32(total - 4, bits >>> 0);

    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + SHA_K[i] + W[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32);
    const ov = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i]);
    return out;
  }

  const utf8 = s => new TextEncoder().encode(s);
  const toHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

  function concatBytes(a, b) {
    const out = new Uint8Array(a.length + b.length);
    out.set(a); out.set(b, a.length);
    return out;
  }

  // HMAC-SHA256(key, message) → hex-рядок
  function hmacSha256(keyStr, msgBytes) {
    let key = utf8(keyStr);
    if (key.length > 64) key = sha256(key);
    const ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      ipad[i] = (key[i] || 0) ^ 0x36;
      opad[i] = (key[i] || 0) ^ 0x5c;
    }
    return toHex(sha256(concatBytes(opad, sha256(concatBytes(ipad, msgBytes)))));
  }

  // Шифрування: XOR з потоком байтів SHA-256(секрет | сіль | лічильник).
  // Те саме перетворення і шифрує, і розшифровує.
  function xorStream(bytes, salt) {
    const out = new Uint8Array(bytes.length);
    let block = null;
    for (let i = 0; i < bytes.length; i++) {
      if (i % 32 === 0) block = sha256(utf8(SAVE_SECRET + "|" + salt + "|" + (i / 32)));
      out[i] = bytes[i] ^ block[i % 32];
    }
    return out;
  }

  function bytesToB64(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }
  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // Порівняння підписів без «раннього виходу»
  function sameSig(a, b) {
    if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  function signedPart(salt, data) {
    return utf8(FILE_FORMAT + "|" + FILE_VERSION + "|" + salt + "|" + data);
  }

  // Об'єкт сейву → текст захищеного файлу
  function packSave(save) {
    const salt = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    const data = bytesToB64(xorStream(utf8(JSON.stringify(save)), salt));
    const sig = hmacSha256(SAVE_SECRET, signedPart(salt, data));
    return JSON.stringify({ format: FILE_FORMAT, v: FILE_VERSION, salt, data, sig });
  }

  // Текст файлу → об'єкт сейву. Будь-яка невідповідність → помилка TAMPERED_MSG
  function unpackSave(text) {
    let file;
    try { file = JSON.parse(text); }
    catch (e) { throw new Error("Файл пошкоджений або це не файл збереження гри."); }
    if (!file || typeof file !== "object") throw new Error("Це не файл збереження гри.");

    // Старий відкритий формат (без підпису) — його можна було вільно редагувати
    if (file.format !== FILE_FORMAT) {
      if (file.character) throw new Error(TAMPERED_MSG);
      throw new Error("Це не файл збереження гри.");
    }
    if (file.v !== FILE_VERSION || typeof file.salt !== "string" || typeof file.data !== "string") {
      throw new Error(TAMPERED_MSG);
    }
    const expected = hmacSha256(SAVE_SECRET, signedPart(file.salt, file.data));
    if (!sameSig(expected, file.sig)) throw new Error(TAMPERED_MSG);

    let save;
    try {
      save = JSON.parse(new TextDecoder().decode(xorStream(b64ToBytes(file.data), file.salt)));
    } catch (e) {
      throw new Error(TAMPERED_MSG);
    }
    if (!save || typeof save !== "object" || !save.character?.name) throw new Error(TAMPERED_MSG);
    checkSaveSanity(save);
    return save;
  }

  // Додаткова перевірка: значення мають бути «можливими» в грі
  function checkSaveSanity(save) {
    const okNum = (n, min = 0) => typeof n === "number" && Number.isFinite(n) && n >= min;
    const og = isObj(save.groups) && isObj(save.groups.other) ? save.groups.other : null;   // неактивна група (groups.js)
    const chars = list => (Array.isArray(list) ? list.map(m => m && m.character) : []);
    const heroes = [save.character, ...chars(save.party),
      ...(Array.isArray(save.houses) ? save.houses.flatMap(h => chars(h?.guests)) : []),
      ...(og ? [og.character, ...chars(og.party)] : []), ...(isObj(save.groups) ? chars(save.groups.waiting) : [])];
    for (const ch of heroes) {
      if (!ch) continue;
      if (ch.level !== undefined && !(Number.isInteger(ch.level) && ch.level >= 1)) throw new Error(TAMPERED_MSG);
      for (const f of ["exp", "totalExp", "gold", "kills", "deaths", "freePoints"]) {
        if (ch[f] !== undefined && !okNum(ch[f])) throw new Error(TAMPERED_MSG);
      }
    }
    const lists = [save.inventory, ...Object.values(save.chests || {}), og?.inventory];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const it of list) {
        if (it && typeof it === "object" && it.qty !== undefined && !(Number.isInteger(it.qty) && it.qty >= 0)) {
          throw new Error(TAMPERED_MSG);
        }
      }
    }
  }

  // Предмети з noExport (Печатка Адміністратора, data/items.js → admin_seal) у файл не потрапляють — ні з інвентаря, ні зі скринь.
  // Зміни, зроблені ними (рівень, професія, місце), лишаються. Сам сейв у грі не змінюється — чиститься копія.
  function stripNoExport(data) {
    const bad = e => !!(e && RPG.ITEMS?.[e.id]?.noExport);
    if (Array.isArray(data.inventory)) data.inventory = data.inventory.filter(e => !bad(e));
    for (const sid in data.chests || {}) if (Array.isArray(data.chests[sid])) data.chests[sid] = data.chests[sid].filter(e => !bad(e));
    return data;
  }

  function exportSave(save) {
    const json = packSave(stripNoExport(JSON.parse(JSON.stringify(save))));
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    // Ім'я файлу — латиницею: деякі браузери відкидають кирилицю й називають файл «download»
    const name = translit(save.character?.name || "hero").replace(/[^A-Za-z0-9_-]/g, "_") || "hero";
    a.href = url;
    a.download = `save_${name}_lvl${save.character?.level || 1}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // невелика затримка, інакше деякі браузери не встигають почати завантаження
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // file — об'єкт File з <input type="file" accept=".json">
  // Імпортований сейв отримує НОВИЙ слот, щоб не затерти існуючий
  // ---------- «Цвинтар» смертельного режиму (v0.3.30) ----------
  // Коли головний герой хардкор-гри гине востаннє (party.js → hardcoreResolve), у браузері лишається запис
  // { key — save.hcKey, name — ім'я героя, party — імена напарників (живих і полеглих), createdAt }.
  // Збереження цього героя, де він ще живий (напр. старий експорт JSON), більше не завантажується:
  // збіг hcKey, або те саме ім'я головного героя і (та сама дата створення гри або ті самі імена напарників).
  const GRAVE_KEY = "rpg-hc-graveyard";
  function graveyard() {
    try { const g = JSON.parse(localStorage.getItem(GRAVE_KEY)); return Array.isArray(g) ? g : []; } catch (e) { return []; }
  }
  function hcNames(save) {
    return [...(save.party || []).map(m => m?.character?.name), ...(save.hcFallen || []).map(f => f?.name)].filter(Boolean);
  }
  function hcBury(save) {
    const g = graveyard();
    if (save.hcKey && g.some(r => r.key === save.hcKey)) return;
    g.push({ key: save.hcKey || null, name: save.character?.name || "", party: hcNames(save), createdAt: save.createdAt || null, at: Date.now() });
    try { localStorage.setItem(GRAVE_KEY, JSON.stringify(g.slice(-500))); } catch (e) { console.warn("[save] цвинтар:", e); }
  }
  // Запис цвинтаря, якщо цей живий хардкор-герой уже загинув в іншій копії гри (інакше null)
  function hcBuried(save) {
    if (!save?.hardcore || save.gameOver) return null;
    const names = hcNames(save);
    return graveyard().find(r => (save.hcKey && r.key === save.hcKey) ||
      (r.name === save.character?.name && ((r.createdAt && r.createdAt === save.createdAt) ||
        (names.length > 0 && names.every(n => (r.party || []).includes(n)))))) || null;
  }
  const BURIED_TEXT = "Цей герой уже загинув назавжди в смертельному режимі — його збереження не можна завантажити.";

  async function importSave(file) {
    const text = await file.text();
    const data = unpackSave(text);   // перевірка підпису; змінений файл → помилка
    if (hcBuried(data)) throw new Error(BURIED_TEXT);
    stripNoExport(data);
    data.id = newSlotId();
    migrateSave(data);
    await saveGame(data);
    return data;
  }

  // Відкриває вікно вибору файлу і повертає File (або null, якщо скасовано)
  function pickJsonFile() {
    return new Promise(resolve => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.style.display = "none";
      input.addEventListener("change", () => {
        resolve(input.files && input.files[0] ? input.files[0] : null);
        input.remove();
      });
      document.body.appendChild(input);
      input.click();
    });
  }

  Object.assign(RPG, {
    SAVE_VERSION, CURRENT_SLOT_KEY, GROUP_KEYS, GROUP_SHARED_CHAR, swapGroupFields,
    saveGame, loadGame, listSaves, deleteSave,
    setCurrentSlot, getCurrentSlot, loadCurrentGame, newSlotId,
    migrateSave, exportSave, importSave, pickJsonFile, hcBury, hcBuried, BURIED_TEXT,
    packSave, unpackSave
  });
})(window.RPG);
