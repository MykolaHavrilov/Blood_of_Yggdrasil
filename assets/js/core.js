// ============================================================
// core.js — спільний простір імен RPG та допоміжні функції.
// Підключається ПЕРШИМ на кожній сторінці.
//
// Усі файли гри — звичайні скрипти (не модулі), тому гра працює
// і при відкритті HTML подвійним кліком, і через Live Server.
// Кожен файл додає свої функції в об'єкт window.RPG.
// ============================================================

window.RPG = window.RPG || {};

(function (RPG) {
  // Корінь гри (папка з index.html) — рахується від цього файлу,
  // тому шляхи правильні і з index.html, і з pages/*.html
  const src = document.currentScript ? document.currentScript.src : location.href;
  RPG.ROOT = new URL("../../", src).href;

  RPG.asset = function (path) {
    return RPG.ROOT + path;
  };

  RPG.randInt = function (min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  };
  // Випадковий елемент масиву (спільне для rarity, monstergear, dungeon, party)
  RPG.pick = arr => arr[Math.floor(Math.random() * arr.length)];

  // ---------- Псевдовипадковий шанс (план бойових механік, пункт 3; рішення користувача 2026-12-11) ----------
  // Шанс стартує з C, після кожної невдачі росте ще на C, після успіху — знову C. Середній відсоток той самий,
  // що номінальний, але без довгих серій: 50% — не більше 3 невдач поспіль, 25% — 11, 10% — 67.
  // prdC(p) — C для номінального шансу p (0…1): бісекція, кеш із кроком 0,01%.
  const PRD_CACHE = new Map();
  // Середня частка успіхів при C: 1 / (середня кількість спроб до успіху)
  function prdRate(c) {
    let surv = 1, trials = 0;
    for (let n = 1; surv > 1e-12; n++) { trials += surv; surv *= Math.max(0, 1 - n * c); }
    return 1 / trials;
  }
  RPG.prdC = function (p) {
    if (!(p > 0)) return 0;
    if (p >= 1) return 1;
    const key = Math.max(1, Math.round(p * 10000));
    let c = PRD_CACHE.get(key);
    if (c === undefined) {
      const target = key / 10000;
      let lo = 0, hi = target;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (prdRate(mid) > target) hi = mid; else lo = mid; }
      c = (lo + hi) / 2;
      PRD_CACHE.set(key, c);
    }
    return c;
  };
  // Кидок pct% (0…100). store — лічильники невдач (об'єкт), key — вид кидку; без store — звичайний незалежний кидок
  RPG.prdRoll = function (pct, store, key, rnd = Math.random) {
    if (!(pct > 0)) return false;
    if (pct >= 100) return true;
    if (!store) return rnd() * 100 < pct;
    const p = pct / 100, c = RPG.prdC(p);
    let was = Number(store[key]);
    // Новий лічильник (новий ворог, перший бій героя, перший ключ) стартує з випадкової «фази» серії, а не з нуля:
    // інакше перші кидки кожного бою мали б шанс C замість номінального (крит 30% → 11,9%) і середнє зсувалось би
    if (store[key] === undefined) {
      const u = rnd();
      let surv = 1, cum = 0, k = 0;
      for (; k < 100000; k++) { cum += p * surv; if (cum >= u) break; surv *= Math.max(0, 1 - (k + 1) * c); if (surv <= 0) break; }
      was = k;
    }
    const n = (Number.isFinite(was) && was > 0 ? Math.floor(was) : 0) + 1;   // яка це спроба після останнього успіху (зіпсоване — як 0)
    const ok = rnd() < Math.min(1, c * n);
    store[key] = ok ? 0 : n;
    return ok;
  };
  // Число з пробілами між тисячами: 1 500 000 (спільне для логіки й екранів)
  RPG.fmtNum = n => Number(n).toLocaleString("uk-UA");

  // Створити DOM-елемент: el("p", "note", "текст") — спільний для game.js, journal.js та інших сторінок
  RPG.el = function (tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  // ---------- Глобальні налаштування (не залежать від сейву) ----------
  const SETTINGS_KEY = "rpg_settings";
  const DEFAULT_SETTINGS = { battleView: "stepByStep", volume: 70, musicVolume: 60, sfxVolume: 80, muted: false };

  // Сховище на пристрої (localStorage): без доступу (приватний режим, заблоковано) — тихо, без помилок
  RPG.storage = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* без сховища */ } },
  };

  RPG.getSettings = function () {
    try {
      const raw = RPG.storage.get(SETTINGS_KEY);
      return Object.assign({}, DEFAULT_SETTINGS, raw ? JSON.parse(raw) : {});
    } catch (e) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  };

  RPG.setSettings = function (patch) {
    const next = Object.assign(RPG.getSettings(), patch);
    RPG.storage.set(SETTINGS_KEY, JSON.stringify(next));
    return next;
  };

  // ---------- Мова гри (Налаштування → «Мова / Language», i18n.js) ----------
  // Не обрана в налаштуваннях — за мовою браузера: українська → "uk", будь-яка інша → "en".
  // ---------- Версія гри (головне меню, праворуч унизу) ----------
  // Піднімати при КОЖНОМУ оновленні гри: VERSION — третя цифра +1 (друга — кількість відкритих світів),
  // CACHE_VERSION — те саме число, що в sw.js → CACHE ("rpg-game-vN").
  RPG.VERSION = "0.9.62";
  RPG.CACHE_VERSION = 302;

  RPG.LANGS = { uk: "Українська", en: "English" };
  // Мову вже обрав lang.js (він же підключив словник); тут — запасний шлях, якщо його на сторінці немає
  RPG.lang = RPG.LANGS[RPG.lang] ? RPG.lang : (function () {
    const s = RPG.getSettings().lang;
    if (s && RPG.LANGS[s]) return s;
    const nav = (navigator.languages && navigator.languages[0]) || navigator.language || "uk";
    return /^uk\b/i.test(nav) ? "uk" : "en";
  })();
  // Заглушка перекладу (i18n.js замінює її, коли обрано не українську)
  RPG.t = RPG.t || (s => s);

  // ---------- Автозілля (сторінка «Налаштування» → «Автозілля», character.js → autoPotion) ----------
  // Зберігається на пристрої разом з іншими налаштуваннями (localStorage), у сейв НЕ потрапляє,
  // тож діє для всіх збережень на цьому пристрої.
  //   hp / mp: on — увімкнено; below — пити, коли нижче below% (5…95);
  //            upTo — пити, поки не стане upTo% або більше (≥ below, до 100);
  //            size — "auto" | "small" | "medium" | "large"; fallback — якщо обраного розміру немає, брати інший;
  //            maxPer — не більше стількох зілль цього виду за одну перевірку для одного героя (1…20);
  //            magic — дозволити Чарівне зілля (лише коли звичайних цього виду немає).
  //   Усі параметри — окремо для здоров'я (hp) і мани (mp).
  const AUTO_POTION_DEFAULTS = {
    hp: { on: false, below: 40, upTo: 80, size: "auto", fallback: true, maxPer: 10, magic: false },
    mp: { on: false, below: 40, upTo: 80, size: "auto", fallback: true, maxPer: 10, magic: false }
  };
  const clampInt = (v, min, max, def) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  // Налаштування автозілля з перевіркою меж (збережене могло бути неповним чи зіпсованим)
  RPG.getAutoPotion = function () {
    const raw = RPG.getSettings().autoPotion || {};
    const side = key => {
      const d = AUTO_POTION_DEFAULTS[key], r = raw[key] || {};
      const below = clampInt(r.below, 5, 95, d.below);
      return {
        on: !!r.on,
        below,
        upTo: clampInt(r.upTo, below, 100, Math.max(below, d.upTo)),
        size: ["auto", "small", "medium", "large"].includes(r.size) ? r.size : d.size,
        fallback: r.fallback !== undefined ? !!r.fallback : d.fallback,
        // (ранні налаштування мали maxPer / magic спільні — беруться як стартові для обох)
        maxPer: clampInt(r.maxPer !== undefined ? r.maxPer : raw.maxPer, 1, 20, d.maxPer),
        magic: r.magic !== undefined ? !!r.magic : !!raw.magic
      };
    };
    return { hp: side("hp"), mp: side("mp") };
  };
  RPG.AUTO_POTION_DEFAULTS = AUTO_POTION_DEFAULTS;

  // ---------- Журнал помилок (аудит 2026-12-05) ----------
  // Останні ERROR_LOG_MAX помилок гри — у localStorage цього пристрою. НІКУДИ не надсилаються:
  // «Налаштування» → «Скопіювати звіт про помилку» (page-menu.js) — гравець сам вирішує, кому віддати звіт.
  // Пишуться: неперехоплені помилки (error), відхилені обіцянки (unhandledrejection) і перехоплені,
  // які код гри виводить через console.error(помилка) — напр., невдалий запис сейву.
  // Та сама помилка поспіль не множиться: у записі росте лічильник n.
  const ERROR_LOG_KEY = "rpg_errors";
  RPG.ERROR_LOG_MAX = 20;
  // Адреси файлів гри — коротко: «http://…/game/assets/js/x.js» → «assets/js/x.js»
  const shortUrls = s => String(s || "").replace(/(?:https?|file):\/\/[^\s()]*?\/(assets|pages)\//g, "$1/");
  RPG.errorLog = function () {
    try {
      const list = JSON.parse(RPG.storage.get(ERROR_LOG_KEY) || "[]");
      return Array.isArray(list) ? list.filter(r => r && typeof r === "object" && r.msg) : [];
    } catch (e) { return []; }
  };
  RPG.clearErrorLog = function () { RPG.storage.set(ERROR_LOG_KEY, "[]"); };
  let logging = false;
  RPG.logError = function (err, info = {}) {
    if (logging) return null;                          // помилка всередині самого журналу — не зациклюватись
    logging = true;
    try {
      const msg = String((err && err.message) || err || "невідома помилка").slice(0, 300);
      const stack = shortUrls(err && err.stack).split("\n").map(l => l.trim()).filter(l => /^at |@/.test(l)).slice(0, 6);
      const where = info.file ? `${shortUrls(info.file)}:${info.line || 0}:${info.col || 0}` : (stack[0] || "").replace(/^at /, "");
      const page = (typeof document !== "undefined" && document.body?.dataset?.page) || "";
      const list = RPG.errorLog();
      const last = list[list.length - 1];
      let rec;
      if (last && last.msg === msg && last.where === where && last.v === RPG.VERSION) { rec = last; rec.n = (rec.n || 1) + 1; rec.at = Date.now(); }
      else { rec = { at: Date.now(), msg, where, stack, kind: info.kind || "error", page, v: RPG.VERSION, n: 1 }; list.push(rec); }
      RPG.storage.set(ERROR_LOG_KEY, JSON.stringify(list.slice(-RPG.ERROR_LOG_MAX)));
      return rec;
    } catch (e) { return null; }
    finally { logging = false; }
  };
  // Текст звіту для буфера обміну
  RPG.errorReport = function () {
    const list = RPG.errorLog();
    const nav = typeof navigator !== "undefined" ? navigator : {};
    const head = [
      "Кров Іггдрасиля — звіт про помилки",
      `Версія гри: ${RPG.VERSION} (кеш v${RPG.CACHE_VERSION}), мова: ${RPG.lang || "uk"}`,
      `Пристрій: ${nav.userAgent || "—"}`,
      `Звіт створено: ${new Date().toISOString()}`,
      `Помилок у журналі: ${list.length}`
    ];
    const body = list.slice().reverse().map((r, i) => [
      "",
      `#${i + 1} · ${new Date(r.at).toISOString()} · екран: ${r.page || "—"} · версія ${r.v || "?"} · ${r.kind || "error"}${r.n > 1 ? ` · повторів: ${r.n}` : ""}`,
      r.msg,
      r.where ? "  місце: " + r.where : "",
      ...(r.stack || []).map(l => "  " + l)
    ].filter(Boolean).join("\n"));
    return head.join("\n") + (body.length ? "\n" + body.join("\n") : "\n\nПомилок не записано.");
  };
  if (typeof window.addEventListener === "function") {
    window.addEventListener("error", e => {
      const file = e.filename || "";
      if (/^(chrome|moz|safari)-extension:/.test(file)) return;            // розширення браузера — не гра
      if (!file && !e.error && /^Script error\.?$/.test(e.message || "")) return;   // чужий скрипт без подробиць
      RPG.logError(e.error || e.message, { file, line: e.lineno, col: e.colno, kind: "error" });
    });
    window.addEventListener("unhandledrejection", e => RPG.logError(e.reason, { kind: "promise" }));
  }
  if (typeof console !== "undefined" && typeof console.error === "function") {
    const consoleError = console.error;
    console.error = function (...args) {
      consoleError.apply(console, args);
      const err = args.find(a => a && typeof a === "object" && typeof a.stack === "string" && "message" in a);   // помилка (і з іншого вікна)
      if (err) RPG.logError(err, { kind: "caught" });
    };
  }
})(window.RPG);
