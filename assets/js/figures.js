// ============================================================
// figures.js — анімовані фігури героїв: поле бою і картка героя («Локація», «Персонаж», «Інвентар»).
// Підключається ПІСЛЯ ui.js і ДО game-common.js (pages/game.html, character.html, inventory.html);
// без нього (інші сторінки) game-common.js → renderHeroDoll малює героя, як раніше, лялькою з іконками зброї.
//
// Фігури відрендерені з 3D-моделей Meshy (спрощені до 20 000 трикутників, ріґ Mixamo, анімації бібліотеки Meshy):
// Combat Stance, Left Slash, Hit Reaction, Dead, Archery Shot (лук), Charged Spell Cast (посох).
// Кожна фігура — шари з однаковою розкладкою кадрів: тіло без речей + окремо кожна річ у руках
// (тіло лише закриває її частини, що за ним), тож зброя на фігурці — та, що вдягнена.
//   Поле бою:  assets/images/heroes3d/hero3d_<клас>_<стать>.webp і …_w_<річ>.webp — кадри 160×160, 12 у рядку,
//              рядки — дії ROWS; камера 3/4 згори (35°), фігура дивиться праворуч, ліворуч — дзеркально (CSS).
//   Картка:    …_card.webp і …_card_w_<річ>.webp — стійка, 12 кадрів 300×450 (камера майже збоку, 12°).
// Тір речі — відтінок шару (CSS .fig-t1 … .fig-t7: дерево, камінь, залізо, сталь, двергська, асгардська, Іггдрасилева).
//
// RPG.figure.has(classId, gender)           — чи є фігура для класу й статі
// RPG.figure.attach(token, classId, g, eq)  — додати фігуру до іконки поля (.bf-unit); true, якщо додано
// RPG.figure.play(token, name)              — "idle" | "attack" | "hit" | "dead" (удар — за зброєю: лук, посох, інше)
// RPG.figure.face(token, dx)                — dx < 0 — повернути ліворуч, dx > 0 — праворуч
// RPG.figure.card(box, save)                — фігурка в картці героя (#hero-img); false — фігури немає (тоді лялька).
//                                             Ті самі клас, стать і речі — анімацію не перезапускає (оновлення смужок, клік по речі)
// ============================================================
(function (RPG) {
  "use strict";

  // Які класи й статі мають фігури (інші герої — як раніше, портретом)
  const FIGURES = { peasant: { m: true, f: true } };
  // Речі, для яких є шари: права рука (вид зброї) і ліва (offType; друга сокира — axe2, інша зброя — knife)
  const MAIN = ["sword", "dagger", "axe", "staff", "bow"];
  const OFF = ["shield", "quiver", "orb", "knife"];
  const COLS = 12;                       // кадрів у рядку листа
  // Рядки листа поля бою: кадрів, тривалість показу (мс). Удари стиснуті під паузу події бою (MAZE_PAUSE.hit = 550 мс).
  const ROWS = {
    idle:   { row: 0, n: 12, ms: 1667, loop: true },
    attack: { row: 1, n: 10, ms: 520 },
    hit:    { row: 2, n: 8,  ms: 440 },
    dead:   { row: 3, n: 12, ms: 900, hold: true },
    shoot:  { row: 4, n: 10, ms: 600 },
    cast:   { row: 5, n: 10, ms: 600 }
  };
  const ROW_COUNT = 6;
  const CARD = { n: 12, ms: 1667 };
  const TINT_SKIP = { quiver: true, orb: true };   // колчан і сфера — свого кольору за будь-якого тіру

  const still = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const gOf = g => (g === "f" ? "f" : "m");
  const has = (cls, g) => !!FIGURES[cls]?.[gOf(g)];
  const file = (cls, g, part) => RPG.asset(`assets/images/heroes3d/hero3d_${cls}_${gOf(g)}${part}.webp`);

  // Що в руках: [{ kind, tier }] — спершу права рука, потім ліва
  function gear(eq) {
    const out = [];
    const item = ref => (ref ? RPG.ITEMS[RPG.refId(ref)] : null);
    const main = item(eq?.mainHand), off = item(eq?.offHand);
    if (main && MAIN.includes(main.weaponType)) out.push({ kind: main.weaponType, tier: main.tier || 1 });
    if (off) {
      const kind = OFF.includes(off.offType) ? off.offType : off.weaponType === "axe" ? "axe2" : off.weaponType ? "knife" : null;
      if (kind) out.push({ kind, tier: off.tier || 1 });
    }
    return out;
  }
  const attackOf = items => (items[0]?.kind === "bow" ? "shoot" : items[0]?.kind === "staff" ? "cast" : "attack");

  // Шар: span із листом; kind і tier — відтінок речі (тіло без них)
  function layer(url, kind, tier) {
    const s = document.createElement("span");
    s.className = "fig-l" + (kind ? ` fig-${kind}` : "") + (kind && !TINT_SKIP[kind] ? ` fig-t${Math.min(7, Math.max(1, tier || 1))}` : "");
    s.style.backgroundImage = `url("${url}")`;
    return s;
  }

  // Анімація всіх шарів разом (Web Animations: кадри — кроки background-position-x); повертає анімацію першого шару
  function run(layers, rowPct, n, ms, loop, size) {
    const endX = n > 1 ? (n - 1) / (COLS - 1) * 100 : 0;
    const offset = loop ? Math.random() * ms : 0;               // стійки різних героїв не в такт
    let first = null;
    for (const l of layers) {
      for (const a of l.getAnimations?.() || []) a.cancel();
      l.style.backgroundSize = size;
      l.style.backgroundPositionY = rowPct + "%";
      l.style.backgroundPositionX = "0%";
      if ((loop && still()) || !l.animate) continue;            // менше руху: стійка — перший кадр
      const a = l.animate([{ backgroundPositionX: "0%" }, { backgroundPositionX: endX + "%" }],
        { duration: ms, easing: `steps(${n}, jump-none)`, iterations: loop ? Infinity : 1, fill: "forwards" });
      if (offset) a.currentTime = offset;
      first = first || a;
    }
    return first;
  }

  // ---------- Поле бою ----------
  function attach(token, cls, g, eq) {
    if (!token || !has(cls, g)) return false;
    const items = gear(eq);
    const fig = document.createElement("span");
    fig.className = "bf-fig";
    fig.setAttribute("aria-hidden", "true");
    const layers = [layer(file(cls, g, ""))];
    for (const it of items) layers.push(layer(file(cls, g, "_w_" + it.kind), it.kind, it.tier));
    fig.append(...layers);
    token.prepend(fig);
    token.classList.add("has-fig");
    token.bfFig = { el: fig, layers, atk: attackOf(items), now: null };
    play(token, "idle");
    return true;
  }

  function play(token, name) {
    const f = token?.bfFig;
    if (!f) return;
    if (name === "attack") name = f.atk;
    const A = ROWS[name];
    if (!A) return;
    if (f.now === "dead" && name !== "idle") return;          // полеглий лежить, доки не встане (idle — відродження)
    if (f.now === name && A.loop) return;
    f.now = name;
    const a = run(f.layers, A.row / (ROW_COUNT - 1) * 100, A.n, A.ms, A.loop, `${COLS * 100}% ${ROW_COUNT * 100}%`);
    if (A.loop || A.hold) return;
    if (a) a.onfinish = () => { if (f.now === name) play(token, "idle"); };
    else f.now = "idle";
  }

  function face(token, dx) {
    if (!token?.bfFig || !dx) return;
    token.classList.toggle("fig-left", dx < 0);
  }

  // ---------- Картка героя (#hero-img) ----------
  function card(box, save) {
    const cls = save?.character?.classId, g = RPG.heroGender ? RPG.heroGender(save) : "m";
    if (!box || !has(cls, g)) {
      if (box?.classList.contains("has-card-fig")) { box.classList.remove("has-card-fig"); delete box.dataset.fig; box.textContent = ""; }
      return false;
    }
    const items = gear(save.equipment);
    const key = [cls, gOf(g), ...items.map(i => i.kind + i.tier)].join("|");
    if (box.dataset.fig === key && box.classList.contains("has-card-fig")) return true;   // те саме — не перезапускати анімацію
    box.textContent = "";
    box.removeAttribute("style");
    box.classList.add("has-card-fig");
    box.dataset.fig = key;
    const fig = document.createElement("span");
    fig.className = "hero-fig";
    const layers = [layer(file(cls, g, "_card"))];
    for (const it of items) layers.push(layer(file(cls, g, "_card_w_" + it.kind), it.kind, it.tier));
    fig.append(...layers);
    box.append(fig);
    run(layers, 0, CARD.n, CARD.ms, true, `${COLS * 100}% 100%`);
    return true;
  }

  RPG.figure = { has, attach, play, face, card, gear, ROWS };
})(window.RPG);
