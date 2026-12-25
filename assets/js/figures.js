// ============================================================
// figures.js — анімовані фігури героїв на полі бою (прототип, гілка battle-3d-preview).
// Підключається ПІСЛЯ ui.js і ДО page-game.js (лише pages/game.html).
//
// Фігури — спрайт-листи assets/images/heroes3d/hero3d_<клас>_<стать>_<дія>.webp: кадри 160×160 px в один рядок.
// Відрендерені з 3D-моделей Meshy (спрощені до 20 000 трикутників, ріґ Mixamo, анімації бібліотеки Meshy:
// Combat Stance, Left Slash, Hit Reaction, Dead); меч додано в праву руку під час рендеру.
// Камера — ортографічна, 3/4 згори (35°), фігура дивиться праворуч; ліворуч — дзеркально (transform).
// Ноги стоять на 72 % висоти кадру — CSS (.bf-fig) ставить цю точку на низ клітинки.
//
// RPG.figure.has(classId, gender)      — чи є фігура для класу й статі
// RPG.figure.attach(token, classId, g) — додати фігуру до іконки поля (.bf-unit); повертає true, якщо додано
// RPG.figure.play(token, name)         — "idle" | "attack" | "hit" | "dead" (dead лишає останній кадр)
// RPG.figure.face(token, dx)           — dx < 0 — повернути ліворуч, dx > 0 — праворуч
// ============================================================
(function (RPG) {
  "use strict";

  // Які класи й статі мають фігури (інші герої — як раніше, портретом)
  const FIGURES = { peasant: { m: true, f: true } };
  // Дії: кадрів у листі, тривалість показу (мс). Удар і поранення стиснуті під паузу події бою (MAZE_PAUSE.hit = 550 мс).
  const ACTIONS = {
    idle:   { n: 12, ms: 1667, loop: true },
    attack: { n: 10, ms: 520 },
    hit:    { n: 8,  ms: 440 },
    dead:   { n: 12, ms: 900, hold: true }
  };
  const sheet = (cls, g, a) => RPG.asset(`assets/images/heroes3d/hero3d_${cls}_${g}_${a}.webp`);
  const loaded = new Set();
  function preload(cls, g) {
    const key = cls + "_" + g;
    if (loaded.has(key)) return;
    loaded.add(key);
    for (const a in ACTIONS) { const img = new Image(); img.src = sheet(cls, g, a); }
  }

  const has = (cls, g) => !!FIGURES[cls]?.[g === "f" ? "f" : "m"];

  function attach(token, cls, g) {
    g = g === "f" ? "f" : "m";
    if (!token || !has(cls, g)) return false;
    preload(cls, g);
    const fig = document.createElement("span");
    fig.className = "bf-fig";
    fig.setAttribute("aria-hidden", "true");
    token.prepend(fig);
    token.classList.add("has-fig");
    token.bfFig = { el: fig, cls, g, now: null };
    play(token, "idle");
    return true;
  }

  function play(token, name) {
    const f = token?.bfFig;
    const A = ACTIONS[name];
    if (!f || !A) return;
    if (f.now === "dead" && name !== "idle") return;          // полеглий лежить, доки не встане (idle — відродження)
    if (f.now === name && A.loop) return;
    const el = f.el;
    f.now = name;
    el.style.animation = "none";
    el.style.backgroundImage = `url("${sheet(f.cls, f.g, name)}")`;
    el.style.backgroundSize = `${A.n * 100}% 100%`;
    el.style.backgroundPosition = "0% 0";
    void el.offsetWidth;                                         // перезапуск CSS-анімації
    // steps(n, jump-none): n кадрів від 0 % до 100 % background-position — рівно кадри 0…n−1
    const delay = A.loop ? `-${Math.round(Math.random() * A.ms)}ms` : "0ms";   // стійки різних героїв не в такт
    el.style.animation = `bf-fig ${A.ms}ms steps(${A.n}, jump-none) ${delay} ${A.loop ? "infinite" : "1"} both`;
    el.onanimationend = A.loop || A.hold ? null : () => { if (f.now === name) play(token, "idle"); };
  }

  function face(token, dx) {
    if (!token?.bfFig || !dx) return;
    token.classList.toggle("fig-left", dx < 0);
  }

  RPG.figure = { has, attach, play, face, ACTIONS };
})(window.RPG);
