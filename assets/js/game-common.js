// ============================================================
// game-common.js — спільні помічники, вікна, предмети й герой для всіх екранів гри.
// Частина колишнього game.js: спільне беремо з game-common.js (RPG.ui), запуск — game-main.js.
// ============================================================

(function (RPG) {

  // ---------- Допоміжні функції ----------

  function $(id) { return document.getElementById(id); }

  // Створює елемент: el("div", "wf wf-slot", "текст")
  const el = RPG.el;   // спільний помічник (core.js)
  const noteP = text => el("p", "note", text);   // абзац-примітка (клас note)

  // Значки ролей професії: «Танк» «Хілер» (data/classes.js → ROLES; Селянин — порожній span)
  function roleTags(classId) {
    const box = el("span", "role-tags");
    for (const r of RPG.classRoles(classId)) box.append(el("span", `role-tag role-${r}`, RPG.ROLES[r].name));
    return box;
  }
  RPG.roleTags = roleTags;

  function link(text, href, className = "wf wf-link") {
    const a = el("a", className, text);
    a.href = href;
    return a;
  }

  function button(text, className, onClick) {
    const b = el("button", className, text);
    b.type = "button";
    if (onClick) b.addEventListener("click", onClick);
    return b;
  }

  // Встановлює ширину смужки HP / MP / EXP і її підпис.
  function setBar(bar, current, max, label) {
    if (!bar) return;
    current = Math.floor(current);
    const percent = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
    bar.style.setProperty("--value", percent + "%");
    const lbl = bar.querySelector(".bar-label");
    if (lbl) lbl.textContent = label || `${bar.dataset.name} ${current} / ${max}`;
  }

  const fmtNum = RPG.fmtNum;

  function fmtDate(ts) {
    if (!ts) return "—";
    return new Date(ts).toLocaleString("uk-UA", {
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
  }

  function fmtStat(key, value) {
    const pct = RPG.isPctKey ? RPG.isPctKey(key) : ["crit", "dodge", "blockPhys", "blockMag", "skillPct", "critDmg", "attackPct"].includes(key);
    return fmtNum(value) + (pct ? "%" : "");
  }

  // Повідомлення / помилка — у невеликому спливаючому віконці посеред екрана (main.css → .toast).
  // Закривається хрестиком або само через MSG_SEC секунд; кілька повідомлень стають стовпчиком (до MSG_MAX).
  // node — старий параметр (блок #msg унизу сторінки), більше не використовується: виклики showMsg(msg, …) лишились як є.
  // Контейнер — popover: так віконце видно й поверх відкритих діалогів (showModal); без підтримки popover — position: fixed.
  // Поки відкритий модальний діалог, решта сторінки неактивна (inert) — тож віконце кладемо всередину
  // верхнього відкритого діалогу; коли той закривається — повідомлення зникають разом із ним.
  const MSG_SEC = 1.5, MSG_MAX = 1;   // 1,5 с; нове повідомлення замінює попереднє
  let noticeRec = null;               // запис «Сповіщення» поточного відкриття сторінки (журнал бою)
  let toastBox = null;
  function toastParent() {
    const open = [...document.querySelectorAll("dialog")].filter(d => { try { return d.matches(":modal"); } catch (e) { return false; } });
    return open.length ? open[open.length - 1] : document.body;
  }
  function raiseToasts() {   // перемістити до потрібного батька й підняти на самий верх
    const host = toastBox;
    if (!host || !host.children.length) return;
    const parent = toastParent();
    const isPop = !!host.showPopover;
    if (isPop && host.matches(":popover-open")) { try { host.hidePopover(); } catch (e) {} }
    if (host.parentNode !== parent) parent.append(host);
    if (isPop) { try { host.showPopover(); } catch (e) {} }
  }
  function clearToasts() {   // прибрати всі повідомлення й сховати віконце
    const host = toastBox;
    if (!host) return;
    for (const t of [...host.children]) { clearTimeout(t._t); t.remove(); }
    if (host.hidePopover) { try { host.hidePopover(); } catch (e) {} }
    if (host.parentNode !== document.body) document.body.append(host);
  }
  function toastHost() {
    if (toastBox) return toastBox;
    toastBox = el("div", "toast-host");
    toastBox.id = "toast-host";
    if (toastBox.showPopover) toastBox.setAttribute("popover", "manual");
    document.body.append(toastBox);
    // діалог закрився — повідомлення в ньому зникають теж
    document.addEventListener("close", ev => {
      if (ev.target.tagName === "DIALOG" && ev.target.contains(toastBox)) clearToasts();
    }, true);
    // новий діалог відкрився, поки віконце видно, — віконце переходить у нього (інакше опиниться під діалогом)
    const D = window.HTMLDialogElement && HTMLDialogElement.prototype;
    if (D && D.showModal && !D.showModal._toast) {
      const orig = D.showModal;
      D.showModal = function () { const r = orig.apply(this, arguments); raiseToasts(); return r; };
      D.showModal._toast = true;
    }
    return toastBox;
  }
  function showMsg(node, text, isError) {
    if (!text) return;
    const host = toastHost();
    const box = el("div", "toast" + (isError ? " toast-error" : ""));
    box.setAttribute("role", isError ? "alert" : "status");
    const close = el("button", "toast-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Закрити");
    box.append(el("span", "toast-text", text), close);
    const remove = () => {
      clearTimeout(box._t);
      box.remove();
      if (!host.children.length && host.hidePopover) { try { host.hidePopover(); } catch (e) {} }
    };
    close.addEventListener("click", remove);
    box._t = setTimeout(remove, MSG_SEC * 1000);
    host.append(box);
    while (host.children.length > MSG_MAX) { clearTimeout(host.firstChild._t); host.firstChild.remove(); }
    // Текст — і в журнал подій (запис «Сповіщення»; зберігається разом із грою)
    const save = RPG.currentSave;
    if (save && RPG.journalAdd) {
      if (!noticeRec || !(save.eventLog || []).includes(noticeRec)) noticeRec = RPG.journalAdd(save, { kind: "notice", lines: [] });
      noticeRec.lines.push(["info", text, isError ? "m" : ""]);
    }
    raiseToasts();   // показати (або підняти на самий верх, якщо після попереднього повідомлення відкрився діалог)
  }

  // Якщо активної гри немає — замість сторінки показуємо підказку
  function showNoGame() {
    const main = document.querySelector("main");
    main.innerHTML = "";
    const box = el("div", "panel stack narrow");
    box.append(el("h2", null, "Немає активної гри"));
    box.append(el("p", null, "Створіть нового персонажа або завантажте збереження."));
    box.append(link("Нова гра", "new-game.html"), link("Завантажити гру", "load.html"),
               link("Головне меню", "../index.html"));
    main.append(box);
  }

  // ---------- Смертельний режим: кінець гри (party.js → hardcoreResolve, save.gameOver) ----------
  // Підсумок: герої групи (професія, рівень, переможені вороги, GS), полеглі напарники,
  // скільки ворогів переможено групою, найскладніша пройдена локація.
  function gameOverContent(save) {
    const g = save.gameOver || {};
    const main = g.heroes?.[0] || { name: save.character.name, f: RPG.heroGender(save) === "f" };
    const box = el("div", "stack game-over");
    box.append(el("h2", "game-over-title", "Персонаж загинув"));
    box.append(el("p", "game-over-lead", main.f
      ? `${main.name} втратила останнє життя. Смертельний режим: її шлях скінчено, гру завершено.`
      : `${main.name} втратив останнє життя. Смертельний режим: його шлях скінчено, гру завершено.`));
    const row = (k, v) => { const r = el("div", "stat-row"); r.append(el("span", null, k), el("strong", null, String(v))); return r; };
    box.append(el("h3", null, "Група"));
    for (const h of g.heroes || []) {
      const card = el("div", "game-over-hero");
      card.append(el("strong", null, `${h.name} — ${h.cls}, рівень ${h.level}`));
      card.append(el("span", "game-over-sub", `Переможено ворогів: ${fmtNum(h.kills)} · загибелей: ${fmtNum(h.deaths)}` + (typeof h.gs === "number" && h.gs ? ` · GS ${h.gs}` : "")));
      box.append(card);
    }
    if (g.fallen?.length) {
      box.append(el("h3", null, "Полеглі напарники"));
      for (const h of g.fallen) box.append(el("div", "game-over-hero is-fallen", `✝ ${h.name} — ${h.cls}, рівень ${h.level} · переможено ворогів: ${fmtNum(h.kills)}`));
    }
    box.append(el("h3", null, "Підсумок"));
    box.append(row("Переможено ворогів (групою)", fmtNum(g.totalKills || 0)));
    const b = g.best;
    box.append(row("Найскладніша пройдена локація", b ? (b.dungeon ? `Данж «${b.dungeon}» (${b.name})` : b.name) + ` — вороги до ${b.level} рівня` : "—"));
    if (g.days) box.append(row("Днів у грі", fmtNum(g.days)));
    if (g.score) box.append(scoreBox(g.score));
    const nav = el("div", "row game-over-nav");
    nav.append(link("Нова гра", "new-game.html"), link("Головне меню", "../index.html"));
    box.append(nav);
    return box;
  }
  // Рахунок гри (character.js → hardcoreScore): n + b + v + c + x + z, по рядку на кожну частину
  function scoreBox(sc, title = true) {
    const box = el("div", "stack score-box");
    const i = sc.info || {};
    const S = RPG.SCORE || {};
    const row = (k, hint, v, cls = "") => {
      const r = el("div", "stat-row" + cls);
      const name = el("span", null, k);
      if (hint) name.append(el("small", "score-hint", " " + hint));
      r.append(name, el("strong", null, fmtNum(v)));
      return r;
    };
    if (title) box.append(el("h3", null, "Рахунок"));
    box.append(row("Рівні головного героя", `(${i.heroLevels ?? "?"} × ${S.heroLevel})`, sc.n));
    box.append(row("Рівні, прокачані напарниками", `(${i.mercGain ?? 0} × ${S.mercLevel})`, sc.b));
    box.append(row("Найскладніша локація", `(місце ${i.rank ?? 0} × ${S.locRank})`, sc.v));
    box.append(row("Переможені вороги", "(за їхніми рівнями)", sc.c));
    box.append(row("Данжі й експедиції", `(данжів: ${i.dungeons ?? 0}, експедицій: ${i.exps ?? 0})`, sc.x));
    box.append(row("Спорядження й ремесло", `(рівні речей: ${i.items ?? 0} × ${S.itemLevel}, ремесло: ${fmtNum(i.craftPts ?? 0)})`, sc.z));
    box.append(row("Разом", "", sc.total, " score-total"));
    return box;
  }
  // Вікно з рахунком живої хардкор-гри (сторінка «Персонаж»)
  function showScore(save) {
    return showNotice("Рахунок гри", [scoreBox(RPG.hardcoreScore(save), false)], "is-score");
  }
  // Збереження героя, що вже загинув в іншій копії гри (save.js → hcBuried): замість сторінки — пояснення
  function showBuriedPage() {
    const main = document.querySelector("main");
    if (!main) return;
    main.innerHTML = "";
    const box = el("div", "panel stack narrow game-over-panel");
    box.append(el("h2", "game-over-title", "Персонаж загинув"), el("p", "game-over-lead", RPG.BURIED_TEXT));
    const nav = el("div", "row game-over-nav");
    nav.append(link("Нова гра", "new-game.html"), link("Завантажити гру", "load.html"), link("Головне меню", "../index.html"));
    box.append(nav);
    main.append(box);
  }
  // На місці сторінки (гру з save.gameOver далі не продовжити)
  function showGameOverPage(save) {
    const main = document.querySelector("main");
    if (!main) return;
    main.innerHTML = "";
    const panel = el("div", "panel stack narrow game-over-panel");
    panel.append(gameOverContent(save));
    main.append(panel);
  }
  // Вікно одразу після бою (сторінка «Гра»): закривається лише переходом
  function showGameOver(save) {
    return queueDialog(() => {
      const { dlg } = noticeDialog("game-over-dialog");
      dlg.append(gameOverContent(save));
      dlg.addEventListener("cancel", ev => ev.preventDefault());
      document.body.append(dlg);
      dlg.showModal();
      return dlg;
    });
  }
  // ---------- Кінець гри: перша перемога над Хеллою на її троні (світ 9; data/enemies.js → GAME_END_BOSS, ENDING) ----------
  // Епілог, титри (повільно пливуть угору) і перехід у головне меню. Сейв лишається — гру можна продовжити.
  function showEnding(save) {
    const E = RPG.ENDING;
    if (!E) return;
    return queueDialog(() => {
      const { dlg } = noticeDialog("ending-dialog");
      const box = el("div", "stack ending");
      // Картинка епілогу (ui/ending.webp, 16:9; промт — «Фінал - картинка епілогу (промт).txt»)
      const art = el("img", "ending-art");
      Object.assign(art, { src: RPG.asset("assets/images/ui/ending.webp"), alt: "", decoding: "async" });
      art.addEventListener("error", () => art.remove());
      box.append(art, el("h2", "ending-title", E.title));
      const heroes = (RPG.partyMembers ? RPG.partyMembers(save) : [{ character: save.character }]).map(m => m.character.name).join(", ");
      if (heroes) box.append(el("p", "ending-heroes", heroes));
      for (const p of E.epilogue) box.append(el("p", "ending-text", p));
      const roll = el("div", "ending-credits");
      const inner = el("div", "ending-credits-roll");
      inner.append(el("h3", null, E.creditsTitle), el("p", "ending-game", "Кров Іггдрасиля"));
      for (const [role, who] of E.credits) {
        const c = el("div", "ending-credit");
        c.append(el("span", "role", role), el("strong", "who", who));
        inner.append(c);
      }
      inner.append(el("p", "ending-thanks", E.thanks));
      roll.append(inner);
      box.append(roll, el("p", "ending-stay", E.stay));
      const nav = el("div", "row game-over-nav");
      nav.append(link(E.menu, "../index.html"));
      box.append(nav);
      dlg.append(box);
      dlg.addEventListener("cancel", ev => ev.preventDefault());     // закривається лише переходом у меню
      document.body.append(dlg);
      dlg.showModal();
      RPG.audio?.jingle?.("victory");
      return dlg;
    });
  }
  // Напарники, що втратили останнє життя (party.js → hardcoreResolve): коротке вікно
  function showHardcoreLosses(removed) {
    if (!removed?.length) return;
    const lines = [];
    for (const r of removed) {
      lines.push(r.f ? `${r.name} (${r.cls}, ${r.level} рів.) загинула втретє й назавжди покидає групу.`
                     : `${r.name} (${r.cls}, ${r.level} рів.) загинув утретє й назавжди покидає групу.`);
      if (r.toInv || r.toBag) lines.push(`Речі полеглого: в інвентар — ${r.toInv}, у «мішок загиблого» — ${r.toBag}` +
        (r.toBag ? " (забрати протягом 30 хв на сторінці «Інвентар», потім вони пропадуть)." : "."));
    }
    lines.push("Нового напарника можна найняти на Дошці оголошень біля Мерії.");
    return showNotice("Полеглий напарник", lines, "is-fallen");
  }

  // Після боїв експедиції, поки сторінка відкрита: полеглі назавжди / кінець гри (смертельний режим)
  function hardcoreCheck(save) {
    const hc = RPG.hardcoreResolve?.(save);
    if (!hc || (!hc.removed.length && !hc.over)) return false;
    if (hc.over) showGameOver(save);
    else showHardcoreLosses(hc.removed);
    return true;
  }

  // Завантажує поточну гру й одразу нараховує відновлення за час відсутності
  async function requireSave() {
    try {
      const save = await RPG.loadCurrentGame();
      if (!save) { showNoGame(); return null; }
      if (RPG.hcBuried?.(save)) { showBuriedPage(); return null; }   // смертельний режим: цей герой уже загинув в іншій копії
      RPG.currentSave = save;                        // для сповіщень → журнал бою
      setTimeout(() => RPG.bindBestiaryButtons?.(save), 0);   // кнопки «📖 Бестіарій» (bestiary.js)
      // Друга група (groups.js): лідер групи 2 втратив останнє життя — група 2 розпускається, далі грає група 1
      const dissolved = !!RPG.groupPending?.(save)?.dissolved;
      // старий сейв: зайва річ з лівої руки — в інвентар (для кожного героя групи)
      const fixed = RPG.partyMembers(save).map(ms => RPG.fixHands(ms)).some(Boolean);
      const arrived = RPG.finishTravel(save);          // дорога скінчилась, поки гра була закрита
      const expMoved = RPG.expeditionTick ? RPG.expeditionTick(save) : false;   // бої експедиції за час відсутності
      // Смертельний режим: полеглі назавжди, кінець гри; «мішок загиблого» — прибрати прострочене
      const bagWas = save.deathBag?.length || 0;
      const hc = RPG.hardcoreResolve ? RPG.hardcoreResolve(save) : null;
      if (RPG.deathBag && bagWas) RPG.deathBag(save);
      const hcMoved = !!(hc && (hc.removed.length || hc.over)) || (save.deathBag?.length || 0) !== bagWas;
      if (RPG.applyRegenAll(save) || fixed || arrived || expMoved || hcMoved || dissolved) await RPG.saveGame(save);
      if (save.gameOver) { showGameOverPage(save); return null; }
      if (hc?.removed.length) showHardcoreLosses(hc.removed);
      // Друга група: повідомлення про розпуск групи 2 і кнопка «Група 1 / Група 2» у заголовку
      const groupNote = RPG.groupNoticePop?.(save);
      if (groupNote) { await RPG.saveGame(save); showNotice("Друга група", [groupNote]); }
      mountGroupSwitch(save);
      // У дорозі доступні лише «Персонаж», «Інвентар» і «Мапа»
      if (RPG.isTraveling(save)) {
        const page = document.body.dataset.page;
        if (!RPG.TRAVEL_PAGES.includes(page)) { location.replace("maps.html"); return null; }
        lockNavForTravel();
        if (page !== "maps") showTravelBanner(save);
      }
      // Поки експедиція в дорозі — як у дорозі: лише «Персонаж», «Інвентар» і «Мапа» (expedition.js)
      else if (RPG.expeditionActive?.(save)) {
        const page = document.body.dataset.page;
        if (!RPG.TRAVEL_PAGES.includes(page)) { location.replace("maps.html"); return null; }
        lockNavForTravel("Недоступно, поки експедиція в дорозі", EXPEDITION_HREFS);
        showExpeditionBanner(save, page !== "maps");
      }
      return save;
    } catch (e) {
      console.error(e);
      showNoGame();
      return null;
    }
  }

  // ---------- Друга група (groups.js): кнопка перемикання в заголовку кожної сторінки ----------
  // Поза боєм, данжем і лабіринтом (RPG.canSwitch); після перемикання — сторінка «Локація» нової групи
  function mountGroupSwitch(save) {
    const nav = document.querySelector("header nav");
    nav?.querySelector(".group-switch")?.remove();
    if (!nav || !RPG.hasSecondGroup?.(save)) return;
    const now = RPG.activeGroup(save), to = now === 2 ? 1 : 2;
    const b = button(`Група ${now} ⇄ ${to}`, "wf wf-link group-switch", () => {
      const can = RPG.canSwitch(save);
      if (!can.ok) { showNotice("Друга група", [can.reason]); return; }
      const { dlg, closeBtn } = noticeDialog("group-dialog");
      const row = el("div", "row");
      row.append(button(`Перейти до групи ${to}`, "wf wf-button", async () => {
        const r = RPG.switchGroup(save);
        if (!r.ok) { dlg.close(); showNotice("Друга група", [r.reason]); return; }
        await RPG.saveGame(save);
        location.href = "game.html";
      }), button("Скасувати", "wf wf-secondary", () => dlg.close()));
      dlg.append(closeBtn(), el("h3", null, `Група ${to}`),
        el("p", null, `Група ${to} — ${RPG.otherWhere(save) || "—"}. Група ${now} лишиться, де стоїть зараз; її дорога чи експедиція йтиме далі.`),
        row);
      document.body.append(dlg);
      dlg.showModal();
    });
    b.title = `Зараз — група ${now}. Група ${to}: ${RPG.otherWhere(save) || "—"}`;
    nav.prepend(b);
  }

  // ---------- Кишеня для ключів (dungeon.js): вікно зі списком ключів, без картинок ----------
  // Показуються лише ключі, які є: повна назва і кількість n/1000
  function showKeyPocket(save) {
    const keys = RPG.keyPocket(save).filter(k => k.count > 0);
    if (!keys.length) return showNotice("Кишеня для ключів", ["Ключів поки немає."], "is-keys");
    const list = el("ul", "key-pocket");
    for (const k of keys) {
      const li = el("li", "key-row" + (k.count >= RPG.KEY_MAX ? " is-full" : ""));
      // іконка ключа (data/items.js → ICON_FILES); якщо картинки ще немає — маленька заглушка з назвою
      li.append(smallIcon(k.id, "mini-icon key-icon"), el("strong", "key-name", k.name), el("b", "key-count", `${k.count}/${RPG.KEY_MAX}`));
      list.append(li);
    }
    return showNotice("Кишеня для ключів", [list], "is-keys");
  }

  // ---------- Мішечок для рун (character.js → RUNE_POUCH): кожна руна однієї рідкості — своя клітинка ----------
  // Руни розкладені самі: руна за руною (порядок книги рун), у межах руни — від зламаної до легендарної.
  // Натиснути клітинку — під сіткою з'являється назва й дія руни (на телефоні підказка-title не видна).
  function showRunePouch(save) {
    const P = RPG.RUNE_POUCH, list = RPG.runePouchList(save);
    const intro = `Кожна руна однієї рідкості — своя клітинка: до ${P.max} шт., зламаних — до ${P.maxBroken}. Що понад це — пропадає при отриманні.`;
    if (!list.length) return showNotice("Мішечок для рун", [intro, "Мішечок порожній."], "is-runes");
    const info = el("p", "rune-pouch-info", "Натисніть руну, щоб побачити, що вона дає.");
    const grid = el("div", "rune-pouch");
    let total = 0;
    for (const e of list) {
      total += e.qty;
      const it = RPG.ITEMS[e.id];
      const cell = button("", "wf wf-slot rune-pouch-cell g-" + it.grade + (e.qty >= e.cap ? " is-full" : ""), () => {
        info.textContent = "";
        info.append(el("strong", rarityTextClass(e.id).trim() || null, it.name), ` · ${e.qty}/${e.cap} — ${RPG.runeEffectText(e.id)}`);
      });
      fillItemCell(cell, e.id, 1);
      cell.append(el("span", "rune-pouch-qty", `${e.qty}/${e.cap}`));
      cell.title = `${it.name} — ${e.qty}/${e.cap}`;
      grid.append(cell);
    }
    return showNotice("Мішечок для рун", [intro, grid, info, el("p", "rune-pouch-sum", `Клітинок: ${list.length} · рун: ${fmtNum(total)}`)], "is-runes");
  }

  // ---------- Фільтр здобичі (rarity.js → lootFilter): автоматичне викидання речей за рідкістю ----------
  // Зміни зберігаються одразу. onChange — оновити вигляд кнопки-воронки.
  function showLootFilter(save, onChange) {
    const f = RPG.lootFilter(save);
    const store = () => { RPG.saveGame(save).catch(e => console.error(e)); onChange?.(); };

    const power = el("label", "loot-filter-power");
    const onBox = document.createElement("input");
    onBox.type = "checkbox";
    onBox.id = "loot-filter-on";
    onBox.checked = f.on;
    const state = el("b", "loot-filter-state");
    power.append(onBox, el("span", null, "Фільтр увімкнено"), state);

    const list = el("ul", "loot-filter-list");
    const boxes = {};
    for (const r of RPG.RARITY_ORDER) {
      const li = el("li", "loot-filter-row rarity-" + r);
      const lab = el("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.dataset.rarity = r;
      box.checked = f.drop[r];
      boxes[r] = box;
      const name = el("span", "loot-filter-name", RPG.RARITIES[r].name);
      name.style.color = RPG.RARITIES[r].color;
      lab.append(box, name);
      li.append(lab);
      list.append(li);
      box.addEventListener("change", () => { f.drop[r] = box.checked; sync(); store(); });
    }
    function sync() {
      state.textContent = f.on ? (RPG.lootFilterActive(save) ? "Працює" : "Оберіть рідкість") : "Вимкнено";
      state.classList.toggle("is-on", RPG.lootFilterActive(save));
      list.classList.toggle("is-off", !f.on);
    }
    onBox.addEventListener("change", () => { f.on = onBox.checked; sync(); store(); });
    sync();

    const note = noteP("Позначені рідкості зброї та броні, що випадуть у бою, одразу викидаються " +
      "і не займають місця в інвентарі. Речі, які вже лежать в інвентарі, ключі, зілля й матеріали фільтр не чіпає.");
    return showNotice("Фільтр здобичі", [power, list, note], "is-loot-filter");
  }

  // Кнопка-воронка: підсвічена, коли фільтр реально викидає речі
  function renderFilterBtn(btn, save) {
    if (!btn) return;
    const on = RPG.lootFilterActive(save);
    btn.classList.toggle("is-on", on);
    const t = on
      ? "Фільтр здобичі: увімкнено (" + RPG.RARITY_ORDER.filter(r => save.lootFilter.drop[r]).map(r => RPG.RARITIES[r].name).join(", ") + ")"
      : "Фільтр здобичі: вимкнено";
    btn.title = t;
    btn.setAttribute("aria-label", t);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }

  // ---------- Окреме повідомлення (вікно), що закривається лише хрестиком ----------
  // Повертає Promise, який виконується після закриття.
  // Черга вікон: вікна, що з'являються самі (повідомлення, «Увага — чемпіон!»), не відкриваються
  // одне на одне — кожне чекає, доки закриються всі інші відкриті вікна, і показується по черзі.
  // open() — відкриває вікно й повертає його (або null — показувати вже нічого).
  // Повертає проміс, що виконується, коли це вікно закрили.
  let dialogQueue = Promise.resolve();
  function whenNoDialog() {
    return new Promise(resolve => {
      const check = () => (document.querySelector("dialog[open]") ? setTimeout(check, 150) : resolve());
      check();
    });
  }
  function queueDialog(open) {
    const p = dialogQueue.then(whenNoDialog).then(() => new Promise(resolve => {
      const dlg = open();
      if (!dlg || !dlg.open) { resolve(); return; }
      dlg.addEventListener("close", () => resolve(), { once: true });
    }));
    dialogQueue = p.catch(e => console.error(e));
    return p;
  }

  // Хрестик «×» вікна гри (клас notice-close); extraCls — додатковий клас (наприклад chronicle-close)
  function noticeClose(label = "Закрити", onPress, extraCls = "") {
    const c = button("×", "notice-close" + (extraCls ? " " + extraCls : ""), onPress);
    c.setAttribute("aria-label", label);
    return c;
  }

  // Спільний каркас вікон гри: <dialog>, що після закриття видаляється з DOM; onClose — додаткова дія.
  // За замовчуванням клас notice-dialog; opts.base — інший базовий клас ("" — без нього), opts.closeCls — клас хрестика.
  function noticeDialog(cls = "", onClose, opts = {}) {
    const base = opts.base ?? "notice-dialog";
    const dlg = el("dialog", (base ? base + " " : "") + cls);
    dlg.addEventListener("close", () => { dlg.remove(); if (onClose) onClose(); });
    const closeBtn = (label, onPress = () => dlg.close()) => noticeClose(label, onPress, opts.closeCls);
    return { dlg, closeBtn };
  }

  function showNotice(title, lines, cls = "") {
    return queueDialog(() => {
      const { dlg, closeBtn } = noticeDialog(cls);
      dlg.append(closeBtn(), el("h3", null, title));
      for (const l of lines) dlg.append(typeof l === "string" ? el("p", null, l) : l);
      dlg.addEventListener("cancel", ev => ev.preventDefault());     // Esc не закриває — лише хрестик
      document.body.append(dlg);
      dlg.showModal();
      return dlg;
    });
  }

  // ---------- Доручення Скруджа (quests.js → SCROOGE): вікно, коли лічильник дійшов до мети чи час вийшов ----------
  // Забирає відкладене повідомлення зі стану (scroogePopNote) — сейв після цього зберегти. true — вікно показано
  function scroogeNotice(save) {
    const note = RPG.scroogePopNote?.(save);
    if (!note) return false;
    const S = RPG.SCROOGE, f = n => fmtNum(n);
    const pct = Math.round((S.penaltyMult - 1) * 100);
    // вікно — трохи згодом: інакше той самий натиск Enter (покупка з поля кількості) одразу його закриває
    const showNotice = (...a) => setTimeout(() => RPG.ui.showNotice(...a), 300);
    if (note === "offer") showNotice("Скрудж кличе вас", ["Прикажчик Торгової гільдії наздоганяє вас: «Управляючий Скрудж хоче поговорити. Каже, у нього є для вас особливе доручення.»",
      "Зайдіть до Скруджа в Торговий район Дубової Застави."]);
    else if (note === "fail") showNotice("Доручення Скруджа провалено", [`Година минула, а ${S.kills} корон короля слайма Скрудж так і не побачив. Корони розсипались слизом у вашій торбі.`,
      `Скрудж обурений і не розмовлятиме з вами, доки ви не придбаєте речей у торговців Торгової гільдії на ${f(S.penaltyNeed)} золота. ` +
      `Поки умову не виконано, ціни в усіх крамницях і лавках усіх світів — на ${pct}% дорожчі.`]);
    else if (note === "forgiven") showNotice("Скрудж готовий говорити", [`Ви витратили в Торговій гільдії ${f(S.penaltyNeed)} золота. Ціни в крамницях знову звичайні.`,
      "Скрудж знову готовий з вами говорити й дає ще один шанс на особливе доручення."]);
    else if (note === "rank") showNotice(`Ранг Торгової гільдії: «${S.rankName}»`, [`Ви продали Скруджу речей на ${f(S.sellNeed)} золота. Глава Торгової гільдії присвоює вам 1 ранг — «${S.rankName}».`,
      `Відтепер усі торговці в усіх світах купують у вас речі за ${Math.round(S.rankSellRate * 100)}% ціни замість ${Math.round(RPG.SHOP_BUY_RATE * 100)}%.`]);
    return true;
  }

  // Особливі доручення NPC (commissions.js): провали, «розтанули» предмети — по вікну на кожну подію
  function commNotice(save) {
    const notes = RPG.commPopNotes?.(save) || [];
    for (const n of notes) setTimeout(() => RPG.ui.showNotice(n.title, n.lines), 300);
    return notes.length > 0;
  }

  // ---------- Шапка NPC з портретом (assets/images/npc/<portrait>.webp; без файлу — лише ім'я) ----------
  // Портрет — під круглою рамкою (ui/ui_portrait_frame.webp; «таємничі» — темна рамка), ім'я — на табличці (ui/ui_nameplate.webp)
  const NPC_DARK = new Set(["npc_stranger", "npc_renouncer"]);
  // counter — лічильник ліворуч від імені (доручення Скруджа: «0/100 000»)
  // ---------- Загрози ворогів у «Тактику» (data/enemies.js → THREATS; дія — battle.js → THREAT_AI) ----------
  // Ряд значків: наведення — підказка (що робить ворог і чим відповісти), клік / дотик — закріпити. label — підпис перед ними;
  // немає загроз — null
  function threatTip(t) {
    const T = RPG.THREATS[t];
    const box = el("div", "info-body stat-info quest-tip threat-tip");
    box.append(el("p", "stat-info-head", `${T.icon} ${T.name}`));
    const list = el("ul", "quest-tip-list");
    list.append(el("li", null, T.does), el("li", "threat-answer", "Відповідь: " + T.answer));
    box.append(list);
    return box;
  }
  function threatBadges(ids, label = "Загрози:") {
    const T = RPG.THREATS || {};
    const list = (ids || []).filter(t => T[t]);
    if (!list.length) return null;
    const box = el("span", "threat-list");
    if (label) box.append(el("span", "threat-label", label));
    for (const t of list) {
      const b = el("button", "threat-badge", T[t].icon);
      b.type = "button";
      b.title = T[t].name;
      b.setAttribute("aria-label", `${T[t].name} — детальніше`);
      RPG.bindTip(b, () => threatTip(t), null);
      box.append(b);
    }
    return box;
  }
  // Загрози діють лише в «Тактику» (character.js → difficultyOf)
  const threatsShown = save => !!save && RPG.difficultyOf?.(save).key === "tactic" && !RPG.BATTLE_THREAT?.off;

  // ---------- Знаки «!» / «?» завдань (quests.js → npcMark, spotMarks, regionMarks) ----------
  // view — { kind: ready | new | taken | soon, sign, label, lines }; extra — ще рядки підказки (поступ доручення)
  function questMarkTip(view, extra = []) {
    const box = el("div", "info-body quest-mark-tip");
    box.append(el("p", "stat-info-head", view.label));
    const list = el("ul", "quest-tip-list");
    for (const t of [...view.lines, ...extra]) list.append(el("li", null, t));
    box.append(list);
    return box;
  }
  // Знак-кнопка (картка NPC, розмова, вкладки): наведення — попередній перегляд, клік / дотик — закріпити підказку
  function questMarkButton(view, extra) {
    if (!view) return null;
    const b = el("button", `quest-mark mark-${view.kind}`, view.sign);
    b.type = "button";
    b.setAttribute("aria-label", `${view.label} — детальніше`);
    RPG.bindTip(b, () => questMarkTip(view, (typeof extra === "function" ? extra() : extra) || []), null);
    return b;
  }
  // Значок без дій — усередині кнопок (райони міста, місця й вкладки мапи); підказка — у title
  function questMarkBadge(view) {
    if (!view) return null;
    const s = el("span", `quest-mark mark-${view.kind}`, view.sign);
    s.title = view.lines.join("\n");
    s.setAttribute("aria-label", view.label);
    return s;
  }
  // Знак NPC для шапки картки: поступ доручень (npc.progress, напр. «3/10 · 42:10») — у підказці знака
  function npcMarkButton(save, npcId) {
    const view = RPG.npcMark?.(save, npcId);
    if (!view) return null;
    const npc = RPG.NPCS?.[npcId];
    return questMarkButton(view, () => { const p = npc?.progress?.(save); return p ? [`Поступ: ${p}`] : []; });
  }

  // ---------- Запис журналу квестів (сторінка «Персонаж», вікно журналу з трекера на екрані «Локація») ----------
  // q — запис quests.js → questLog; save і onPin — кнопка «📌» (позначити для трекера), якщо в запису є key
  // Значок «соло» (соло-завдання Артеміди, соло-доручення NPC): підказка — про гостьову кімнату (quests.js → SOLO_HINT)
  function soloBadge() {
    const b = el("span", "quest-solo", "соло");
    b.title = RPG.SOLO_HINT || "Зараховується лише бій, коли в групі один герой.";
    return b;
  }
  // Значок групи (groups.js): завдання чи доручення взяла група n — зараховується лише їй; видно, лише коли груп дві
  function groupBadge(n, save) {
    if (!n || !save || !RPG.hasSecondGroup?.(save)) return null;
    const b = el("span", "quest-group" + (n === RPG.activeGroup(save) ? "" : " is-other"), `Г${n}`);
    b.title = `Взяла група ${n} — зараховуються лише її перемоги, здати може лише вона.`;
    return b;
  }
  function questEntry(q, save = null, onPin = null) {
    const item = el("div", "quest-entry" + (q.ready ? " is-ready" : "") + (q.special ? " is-special" : ""));
    const head = el("div", "quest-entry-head");
    if (q.stars) head.append(el("span", "quest-stars", "★".repeat(q.stars)));   // зірки завдання Артеміди (quests.js → QUEST_STARS)
    if (q.solo) head.append(soloBadge());
    const gb = groupBadge(q.grp, save);
    if (gb) head.append(gb);
    head.append(el("strong", "quest-entry-title", q.title));
    if (save && q.key && RPG.toggleQuestPin) {
      const on = RPG.isQuestPinned(save, q.key);
      const pin = el("button", "quest-pin" + (on ? " is-on" : ""), "📌");
      pin.type = "button";
      pin.setAttribute("aria-pressed", String(on));
      pin.setAttribute("aria-label", on ? "Прибрати з трекера" : "Показувати в трекері на екрані «Локація»");
      pin.title = pin.getAttribute("aria-label");
      pin.addEventListener("click", async () => {
        const r = RPG.toggleQuestPin(save, q.key);
        if (!r.ok) { showMsg(null, r.reason, true); return; }
        await RPG.saveGame(save);
        onPin?.();
      });
      head.append(pin);
    }
    item.append(head);
    for (const line of q.lines) {
      if (typeof line === "string") { item.append(el("span", "quest-entry-line", line)); continue; }
      // рядок квестового предмета з «i»: де шукати й з яких ворогів падає (commissions.js → commDropHelp)
      const row = el("span", "quest-entry-line quest-entry-item", line.text);
      if (line.tip?.lines?.length) {
        const b = el("button", "info-tip stat-i");
        b.type = "button";
        b.setAttribute("aria-label", line.tip.title + " — детальніше");
        b.append(el("span", "info-i", "i"));
        RPG.bindTip(b, () => {
          const box = el("div", "info-body stat-info quest-tip");
          box.append(el("p", "stat-info-head", line.tip.title));
          const list = el("ul", "quest-tip-list");
          for (const t of line.tip.lines) list.append(el("li", null, t));
          box.append(list);
          return box;
        }, null);
        row.append(b);
      }
      item.append(row);
    }
    item.append(el("span", "quest-entry-where", (q.ready ? "✔ Готово — здати: " : "Здати: ") + q.where));
    return item;
  }
  // Увесь журнал квестів у вікні; onChange — після зміни позначок «📌» (перемалювати трекер)
  function showQuestLog(save, onChange = null) {
    document.querySelector(".quest-all-dialog")?.remove();
    const { dlg, closeBtn } = noticeDialog("quest-all-dialog");
    const head = el("h3");
    const list = el("div", "quest-log quest-log-all");
    const draw = () => {
      const log = RPG.questLog(save);
      head.textContent = `Квести · ${log.length}`;
      list.replaceChildren(...log.map(q => questEntry(q, save, () => { draw(); onChange?.(); })));
      if (!log.length) list.append(el("p", "status keep", "Розпочатих квестів немає. Завдання дає Артеміда, адміністратор гільдії — Дубова Застава, Південний район."));
    };
    draw();
    dlg.append(closeBtn("Закрити"), head,
      el("p", "status keep quest-pin-help", `📌 — показувати завдання в трекері на екрані «Локація» (до ${RPG.QUEST_TRACK?.max || 3}). Без позначок трекер показує завдання, що рахуються на цій локації.`),
      list);
    document.body.append(dlg);
    dlg.showModal();
  }

  function npcHead(portrait, name, counter = "", mark = null) {
    const head = el("div", "npc-head");
    if (portrait) {                                   // без портрета (ще не намальований) — лише табличка з ім'ям
      const pic = el("span", "npc-pic" + (NPC_DARK.has(portrait) ? " is-dark" : ""));
      const img = new Image();
      img.className = "npc-portrait"; img.alt = "";
      img.addEventListener("error", () => pic.remove());
      img.src = RPG.asset(`assets/images/npc/${portrait}.webp`);
      pic.append(img);
      head.append(pic);
    }
    if (mark) head.append(mark);                      // знак «!» / «?» завдань — ліворуч від імені, перед часом доручення
    if (counter) head.append(el("span", "npc-counter", counter));
    if (name) head.append(el("strong", "npc-name", name));
    return head;
  }

  // ---------- Журнал подій: нагорода за завдання (journal.js) ----------
  function journalReward(save, title, text) {
    if (RPG.journalAdd) RPG.journalAdd(save, { kind: "quest", lines: [["title", title, "win"], ["info", text]] });
  }

  // ---------- Незнайомець зі сферою (квест «Долоні Велеса», 12 рівень) ----------
  async function meetStranger(save) {
    if (!RPG.velesGiveOrb(save)) return;
    await RPG.saveGame(save);
    return showNotice("Незнайомець", [
      npcHead("npc_stranger"),
      "До вас підходить хтось у запиленому плащі з глибоким каптуром — обличчя не видно. Він ніби випадково зачіпає вас плечем " +
      "і щось тихо кладе вам у торбу. «Тобі воно потрібніше», — чуєте ви шепіт, а коли обертаєтеся, незнайомця вже й слід простиг.",
      "У торбі — важка куля з темного каменю, тепла на дотик. На одному боці — глибоке заглиблення у формі ромба.",
      "Отримано: Дивна сфера (квестовий предмет). Розпитайте людей, що це може бути.",
    ]);
  }

  // ---------- Відречений (секретний квест «Шлях відреченого», Селянин від 16 рівня) ----------
  async function meetRenouncer(save) {
    if (!RPG.shamanMeet(save)) return;
    await RPG.saveGame(save);
    return showNotice("Незнайомець у запиленому плащі", [
      npcHead("npc_renouncer"),
      "Знайома постать у запиленому плащі виринає з натовпу й зупиняється просто перед вами. Цього разу каптур відкинуто: " +
      "сиве, хоч і не старе обличчя, а по шиї й щоках — темні, ніби обвуглені, візерунки.",
      "«Скільки вже зим ти ходиш без шляху. Ні меча гільдії, ні посоха чародія, ні молитви. Я теж колись відрікся від усіх доріг, " +
      "що пропонували боги. А потім побачив, скільки горя принесла війна Хелли, — і повернувся до коренів. Та повернувся не чистим.»",
      "«Знайди мене в Храмі, у тіні за вівтарем. Якщо готовий дізнатися, ким може стати той, хто відрікся, — поговоримо.»",
      "Новий квест: «Шлях відреченого»."
    ]);
  }

  // ---------- Обірваний пергамент (Домівка) ----------
  function showParchment() {
    const P = RPG.CHRONICLE.PARCHMENT;
    document.querySelector(".parchment-dialog")?.remove();
    const { dlg, closeBtn } = noticeDialog("parchment-dialog", null, { base: "", closeCls: "chronicle-close" });
    const close = closeBtn();
    const sheet = el("article", "parchment-sheet");
    sheet.append(el("h2", "chronicle-title", P.title));
    P.paras.forEach((p, i) => sheet.append(el("p", "chronicle-p" + (i === 0 ? " is-initial" : "") + (i === P.paras.length - 1 ? " is-cut" : ""), p)));
    sheet.append(el("p", "parchment-torn", P.torn));
    sheet.append(el("p", "parchment-keep", "Ви обережно згортаєте клапоть і ховаєте в торбу."));
    dlg.append(close, sheet);
    document.body.append(dlg);
    dlg.showModal();
  }

  // ---------- Книга «Предки Минулих та Майбутніх часів» (data/chronicle.js) ----------
  // 2.5D-книга з рендерів Blender (assets/images/book/): на широкому екрані — розворот,
  // зміст на лівій сторінці, текст глави — на правій; анімації відкриття, гортання й відновлення.
  // На телефоні (≤700px) — пергаментна книга як раніше: зміст зверху, сторінка знизу
  // (програються лише анімації відкриття й відновлення).
  const BOOK = {
    dir: "assets/images/book/",
    spread: "book_spread.webp",            // розворот (чисті сторінки)
    torn: "book_spread_torn.webp",         // розворот з обгорілими корінцями вирваної сторінки
    // [файл, тривалість у мс] — анімації програються один раз і зупиняються на останньому кадрі
    anims: {
      open: ["book_open.webp", 2700],
      next: ["book_flip_next.webp", 1350],
      prev: ["book_flip_prev.webp", 1350],
      manyNext: ["book_flip_many_next.webp", 2020],
      manyPrev: ["book_flip_many_prev.webp", 2020],
      restore: ["book_restore.webp", 4710]
    }
  };

  const bookMotionOff = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const bookWide = () => !window.matchMedia("(max-width: 700px)").matches;
  const bookBlobs = {};
  // URL, з якого анімація гарантовано стартує з першого кадру (кожен показ — новий URL)
  async function bookAnimUrl(file) {
    const url = RPG.asset(BOOK.dir + file);
    if (location.protocol !== "file:") {
      try {
        if (!bookBlobs[file]) {
          const r = await fetch(url);
          if (!r.ok) throw new Error(r.status);
          bookBlobs[file] = await r.blob();
        }
        return URL.createObjectURL(bookBlobs[file]);
      } catch (e) { /* без мережі й кешу — звичайне посилання */ }
    }
    return url + (url.includes("?") ? "&" : "?") + "play=" + Date.now();
  }
  // Програти анімацію в шарі layer. onShow — коли з'явився перший кадр.
  // Повертає <img> на останньому кадрі (прибрати його — справа викликача) або null.
  function playBookAnim(layer, name, onShow) {
    const [file, ms] = BOOK.anims[name];
    return new Promise(resolve => {
      if (bookMotionOff()) return resolve(null);
      const img = new Image();
      img.className = "book-anim";
      img.alt = "";
      let done = false, timer = 0, shown = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        layer.classList.remove("is-active");
        layer.removeEventListener("click", finish);
        resolve(shown ? img : null);
      };
      img.onload = () => {
        if (done) return;
        shown = true;
        layer.append(img);
        layer.classList.add("is-active");
        if (onShow) onShow(img);
        timer = setTimeout(finish, ms);
      };
      img.onerror = finish;
      layer.addEventListener("click", finish);          // клік — пропустити анімацію
      timer = setTimeout(finish, 6000);                 // повільне завантаження — не чекаємо
      bookAnimUrl(file).then(src => { img.src = src; });
    });
  }
  function dropBookAnim(img) {
    if (!img) return;
    if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
    img.remove();
  }

  // Вміст розділу книги: "toc" — зміст, "prologue" — Пролог, інакше — глава (id з CHAPTERS).
  // go(key) — перехід на розділ (для кнопок змісту), glow — золоте сяйво відновлених абзаців.
  function chronicleSection(save, key, { go, glow = false, torn = false, paged = false } = {}) {
    const C = RPG.CHRONICLE;
    const frag = document.createDocumentFragment();
    const add = (...nodes) => nodes.forEach(n => frag.append(n));
    if (key === "toc") {
      add(el("div", "chronicle-cover", C.TITLE));
      add(el("p", "chronicle-epigraph",
        "Ніхто не пише в ній чорнилом: щойно герой здолає великого ворога, сторінки наповнюються самі."));
      // гру пройдено цілком на «Тактику» (character.js → tacticPure)
      if (save.story?.gameWon && RPG.tacticPure?.(save)) add(el("p", "chronicle-epigraph chronicle-tactic", "🛡 " + C.WORDS.tacticGame));
      const list = el("nav", "chronicle-toc-list");
      for (const c of RPG.chronicleContents(save)) {
        if (!c.open) { list.append(el("span", "chronicle-toc-item is-sealed", `${c.title} — запечатано`)); continue; }
        list.append(button(c.title, "chronicle-toc-item", () => go(c.key)));
      }
      add(list);
      // Права сторінка змісту — віньєтка (лише в книзі-розвороті)
      if (paged) add(el("div", "book-col-break"), el("div", "book-vignette", "❦"),
        el("p", "book-vignette-text", "Так нащадки знатимуть, хто проливав кров, щоб зупинити кров Іггдрасиля."));
      return frag;
    }
    if (key === "prologue") {
      const pr = RPG.prologueFor(save);
      add(el("h2", "chronicle-title", C.PROLOGUE.title));
      if (pr.torn) {
        add(el("p", "chronicle-torn", "Перших сторінок Прологу бракує — їх вирвано, лишилися тільки обгорілі корінці."));
        // У книзі-розвороті корінці вирваної сторінки — на правій сторінці: текст продовжується вже після них
        if (paged && torn) add(el("div", "book-col-break"), el("div", "book-torn-spacer"));
      }
      pr.paras.forEach((p, i) => {
        const restored = glow && i < C.PARCHMENT.paras.length;
        add(el("p", "chronicle-p" + (i === 0 && !pr.torn ? " is-initial" : "") + (restored ? " is-restored" : ""), p));
      });
      return frag;
    }
    const ch = C.CHAPTERS.find(c => c.id === key);
    add(el("h2", "chronicle-title", ch.title), el("p", "chronicle-region", ch.region));
    add(el("p", "chronicle-p is-initial", ch.intro));
    ch.bosses.forEach(b => {
      const e = RPG.chronicleEntry(save, b.dungeon);
      const sec = el("section", "chronicle-entry");
      if (!e) {
        sec.append(el("p", "chronicle-blank", "Ця сторінка ще чиста. Її напише перемога, якої поки не було…"));
        add(sec);
        return;
      }
      const t = RPG.chronicleBossEntry(b.dungeon, e);
      sec.append(el("h3", "chronicle-sub", t.title), el("p", "chronicle-date", t.date));
      const roster = el("ul", "chronicle-roster");
      t.roster.forEach(r => roster.append(el("li", null, r)));
      sec.append(roster);
      t.lines.forEach(l => sec.append(el("p", "chronicle-p", l)));
      if (t.wins > 1) sec.append(el("p", "chronicle-note", `Відтоді цей данж пройдено ще ${t.wins - 1} раз(ів).`));
      sec.append(el("p", "chronicle-mark" + (b.final ? " is-final" : ""), `✦ ${b.mark} ✦`));
      add(sec);
    });
    if (ch.bosses.every(b => RPG.chronicleEntry(save, b.dungeon))) {
      add(el("p", "chronicle-p chronicle-ending", ch.ending), el("p", "chronicle-end", "— Кінець глави —"));
    }
    return frag;
  }

  // opts.book — інша книга в тому ж вікні: { title, cls, contents(save) → [{ key, title, open }], section(save, key, o) }
  // (за замовчуванням — літопис Захара). Обгорілі корінці Прологу — лише в літописі.
  function showChronicle(save, startKey = "prologue", opts = {}) {
    document.querySelector(".chronicle-dialog")?.remove();
    const src = opts.book || { title: RPG.CHRONICLE.TITLE, contents: RPG.chronicleContents, section: chronicleSection, torn: true };
    const wide = bookWide();
    const { dlg, closeBtn } = noticeDialog("chronicle-dialog" + (wide ? " is-3d" : "") + (src.cls ? " " + src.cls : ""), null, { base: "", closeCls: "chronicle-close" });
    dlg.lang = "uk";
    const close = closeBtn("Закрити книгу");
    const book = el("div", "chronicle-book");
    const plate = el("div", "book-plate");          // картинка розвороту
    const layer = el("div", "book-anim-layer");     // анімації поверх книги
    book.append(plate);
    dlg.append(close, book);
    const restoring = !!opts.restoring;
    let busy = false;
    const reveal = wide ? initPaged() : initScroll();
    book.append(layer);

    // ---------- Телефон: зміст зверху, сторінка з прокруткою (як раніше) ----------
    function initScroll() {
      const toc = el("nav", "chronicle-toc");
      const page = el("article", "chronicle-page");
      book.append(toc, page);
      let key = startKey, glow = restoring;
      const keys = () => src.contents(save).filter(c => c.open).map(c => c.key);
      const go = k => { key = k; draw(); };
      function draw() {
        toc.innerHTML = "";
        toc.append(el("div", "chronicle-cover", src.title));
        for (const c of src.contents(save)) {
          if (!c.open) { toc.append(el("span", "chronicle-toc-item is-sealed", `${c.title} — запечатано`)); continue; }
          toc.append(button(c.title, "chronicle-toc-item" + (c.key === key ? " is-current" : ""), () => go(c.key)));
        }
        page.innerHTML = "";
        page.append(src.section(save, key, { go, glow }));
        glow = false;
        const ks = keys(), i = ks.indexOf(key);
        const nav = el("div", "row chronicle-nav");
        const prev = button("◂ Попередня", "wf wf-link", () => go(ks[i - 1]));
        const next = button("Наступна ▸", "wf wf-link", () => go(ks[i + 1]));
        prev.disabled = i <= 0;
        next.disabled = i >= ks.length - 1;
        nav.append(prev, next);
        page.append(nav);
        page.scrollTop = 0;
      }
      return draw;
    }

    // ---------- Широкий екран: розворот, текст тече по двох сторінках, гортання розворотами ----------
    // Розділи: зміст + відкриті Пролог і глави. Кожен розділ починається з нового розвороту.
    function initPaged() {
      const spread = el("div", "book-spread");     // обидві сторінки (з перспективою під картинку)
      const flow = el("div", "book-flow");         // колонки = сторінки
      spread.append(flow);
      const footL = el("div", "book-foot is-left"), footR = el("div", "book-foot is-right");
      const prevB = button("◂", "book-turn", () => turn(-1));
      const nextB = button("▸", "book-turn", () => turn(1));
      prevB.setAttribute("aria-label", "Попередній розворот");
      nextB.setAttribute("aria-label", "Наступний розворот");
      const tocB = button("Зміст", "book-tocbtn", () => jump("toc", 0));
      const numL = el("span", "book-num"), numR = el("span", "book-num");
      footL.append(prevB, numL, tocB);
      footR.append(numR, nextB);
      book.append(spread, footL, footR);

      const sections = () => ["toc", ...src.contents(save).filter(c => c.open).map(c => c.key)];
      let secs = sections();
      let key = secs.includes(startKey) ? startKey : (secs[1] || "toc");
      let sp = 0;                                  // розворот усередині розділу
      let counts = {};                             // розділ → кількість розворотів
      let glow = restoring;
      let geo = null;
      const isTornSpread = () => !!src.torn && key === "prologue" && sp === 0 && RPG.prologueFor(save).torn;

      function measure() {
        const w = book.clientWidth, h = book.clientHeight;
        if (!w || !h) return false;
        // Перспектива: верх сторінок на картинці вужчий за низ (≈0.936) — нахиляємо текст так само
        const sh = h * 0.88;
        spread.style.transform = `perspective(${(sh * 2.5).toFixed(1)}px) rotateX(9.85deg)`;
        const W = spread.clientWidth;
        const colW = W * (39.49 / 86.67), gap = W - 2 * colW;
        const fs = Math.max(13, Math.min(19, w * 0.0152));
        flow.style.columnCount = "2";              // (не column-width: при точному збігу ширин браузер дає 1 колонку)
        flow.style.columnGap = gap + "px";
        flow.style.fontSize = fs + "px";
        geo = { W, colW, gap, H: flow.clientHeight };
        dlg.style.setProperty("--book-colh", geo.H + "px");
        dlg.style.setProperty("--book-colw", colW + "px");
        return true;
      }
      function fill(k) {
        flow.innerHTML = "";
        flow.append(src.section(save, k, { go: kk => jump(kk, 0), glow: k === "prologue" && glow, torn: true, paged: true }));
        flow.scrollLeft = 0;
        const cols = Math.max(1, Math.round((flow.scrollWidth + geo.gap) / (geo.colW + geo.gap)));
        return Math.ceil(cols / 2);
      }
      function layout() {
        if (!measure()) return;
        secs = sections();
        counts = {};
        for (const k of secs) counts[k] = fill(k);
        sp = Math.min(sp, counts[key] - 1);
        show();
      }
      // Номер сторінки по всій книзі (зміст без номерів, Пролог починається зі сторінки 1)
      function pageNo() {
        let n = 0;
        for (const k of secs) {
          if (k === key) break;
          if (k !== "toc") n += counts[k] * 2;
        }
        return key === "toc" ? 0 : n + sp * 2 + 1;
      }
      function show() {
        fill(key);
        if (key === "prologue") glow = false;
        flow.scrollLeft = sp * (geo.W + geo.gap);
        const p = pageNo();
        numL.textContent = p ? String(p) : "";
        numR.textContent = p ? String(p + 1) : "";
        const gi = globalIndex(key, sp);
        prevB.disabled = gi <= 0;
        nextB.disabled = gi >= totalSpreads() - 1;
        tocB.hidden = key === "toc";
        plate.style.backgroundImage = `url("${RPG.asset(BOOK.dir + (isTornSpread() ? BOOK.torn : BOOK.spread))}")`;
      }
      const totalSpreads = () => secs.reduce((a, k) => a + (counts[k] || 1), 0);
      function globalIndex(k, s) {
        let n = 0;
        for (const kk of secs) { if (kk === k) return n + s; n += counts[kk] || 1; }
        return n;
      }
      function fromGlobal(g) {
        for (const k of secs) { const c = counts[k] || 1; if (g < c) return [k, g]; g -= c; }
        const last = secs[secs.length - 1];
        return [last, (counts[last] || 1) - 1];
      }
      async function jump(k, s) {
        if (busy) return;
        const from = globalIndex(key, sp), to = globalIndex(k, s);
        if (from === to) return;
        if (bookMotionOff()) { key = k; sp = s; show(); return; }
        busy = true;
        book.classList.add("is-turning");
        const fwd = to > from, many = Math.abs(to - from) > 1;
        const img = await playBookAnim(layer, many ? (fwd ? "manyNext" : "manyPrev") : (fwd ? "next" : "prev"),
          () => { plate.style.backgroundImage = `url("${RPG.asset(BOOK.dir + BOOK.spread)}")`; });
        key = k; sp = s;
        show();
        dropBookAnim(img);
        book.classList.remove("is-turning");
        busy = false;
      }
      function turn(d) {
        const g = globalIndex(key, sp) + d;
        if (g < 0 || g >= totalSpreads()) return;
        const [k, s] = fromGlobal(g);
        jump(k, s);
      }
      dlg.addEventListener("keydown", e => {
        if (e.key === "ArrowRight") { e.preventDefault(); turn(1); }
        if (e.key === "ArrowLeft") { e.preventDefault(); turn(-1); }
      });
      let rz = 0;
      const ro = new ResizeObserver(() => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (!busy) layout(); }); });
      dlg.addEventListener("close", () => ro.disconnect());
      return () => { layout(); ro.observe(book); };
    }

    // Відкриття книги (і, якщо віддали пергамент, — зрощення сторінки), потім текст
    async function intro() {
      if (bookMotionOff()) { reveal(); return; }
      busy = true;
      book.classList.add("is-opening");
      if (wide) plate.style.backgroundImage = `url("${RPG.asset(BOOK.dir + (restoring ? BOOK.torn : BOOK.spread))}")`;
      let img = await playBookAnim(layer, "open");
      if (restoring && dlg.isConnected) {
        const prevImg = img;
        img = await playBookAnim(layer, "restore", () => dropBookAnim(prevImg));
        if (!img) dropBookAnim(prevImg);
      }
      if (!dlg.isConnected) return;
      busy = false;
      book.classList.remove("is-opening");
      reveal();
      dropBookAnim(img);
    }

    document.body.append(dlg);
    dlg.showModal();
    intro();
  }

  // ---------- Книга «Небесна кузня. Настанова» (data/books.js) — те саме вікно-книга, що й літопис ----------
  // Таблиці { auto: … } будуються з даних гри (рецепти, знаряддя, шанси, ціни), тож книга завжди збігається з грою.
  function forgeBookTable(head, rows, cls = "") {
    const t = el("table", "fbook-table" + (cls ? " " + cls : ""));
    if (head) { const tr = el("tr"); head.forEach(h => tr.append(el("th", null, h))); const th = el("thead"); th.append(tr); t.append(th); }
    const tb = el("tbody");
    for (const r of rows) {
      const tr = el("tr");
      r.forEach(c => { const td = el("td"); if (c instanceof Node) td.append(c); else td.textContent = c; tr.append(td); });
      tb.append(tr);
    }
    t.append(tb);
    return t;
  }
  function forgeBookAuto(kind) {
    const pc = x => `${Math.round(x * 100)}%`;
    const gold = n => `${fmtNum(n)} зол.`;
    const frag = document.createDocumentFragment();
    if (kind === "recipes") {
      for (const g of RPG.RECIPE_GROUPS) {
        frag.append(el("p", "fbook-group", g.name));
        const rows = [];
        for (const tier of Object.keys(RPG.CRAFT_TIER_LEVEL).map(Number)) {
          const ids = Object.keys(RPG.RECIPES).filter(id => RPG.RECIPES[id].tier === tier && g.types.includes(RPG.ITEMS[id]?.type));
          if (!ids.length) continue;
          const mats = [...new Set(ids.flatMap(id => RPG.RECIPES[id].mats.map(([m]) => RPG.ITEMS[m]?.name.toLowerCase())))];
          const cell = el("span", null, ids.map(id => RPG.ITEMS[id].name).join(", "));
          cell.append(el("small", "fbook-mats", mats.join(", ")));
          rows.push([`${tier} (з ${RPG.CRAFT_TIER_LEVEL[tier]})`, cell]);
        }
        frag.append(forgeBookTable(["Тір (рівень)", "Речі й матеріали"], rows, "is-recipes"));
      }
    } else if (kind === "tools") {
      frag.append(forgeBookTable(["Знаряддя", "Для чого", "Ціна, зол."], Object.values(RPG.FORGE_TOOLS).map(t => {
        const n = el("strong", null, t.name);
        if (t.need) n.append(el("small", "fbook-mats", "обов'язкове"));
        return [n, t.text + (t.for ? ` Потрібне для: ${t.for}.` : ""), fmtNum(t.price)];
      }), "is-priced"));
    } else if (kind === "ranks") {
      frag.append(forgeBookTable(["Звання", "Рівні", "Успіх"], [["Учень", 1, 9], ["Підмайстер", 10, 19], ["Майстер", 20, 29], ["Небесний коваль", 30, 30]]
        .map(([n, a, b]) => [n, a === b ? String(a) : `${a}–${b}`, a === b ? pc(RPG.baseCraftChance(a)) : `${pc(RPG.baseCraftChance(a))}–${pc(RPG.baseCraftChance(b))}`])));
    } else if (kind === "cats") {
      frag.append(forgeBookTable(["Вид", "Що входить", "Тіри (рівень виду)"], RPG.RECIPE_GROUPS.map(g => {
        const tiers = [...new Set(Object.keys(RPG.RECIPES).filter(id => g.types.includes(RPG.ITEMS[id]?.type)).map(id => RPG.RECIPES[id].tier))].sort();
        const what = { weapon: "зброя для правої й лівої руки", armor: "уся броня", jewel: "кільця, амулети, сережки" }[g.id] || "";
        return [g.name, what, tiers.map(t => `${t} — з ${RPG.CRAFT_TIER_LEVEL[t]}`).join(", ") + `; максимум ${RPG.craftCatMaxLevel(g.id)}`];
      })));
    } else if (kind === "odds") {
      const R = ["broken", "common", "magic", "epic", "legendary"];
      const head = ["Рів.", "Успіх", ...R.map(r => { const s = el("span", "rt-" + r, RPG.RARITIES[r].name.slice(0, 4) + "."); s.title = RPG.RARITIES[r].name; return s; })];
      const t = forgeBookTable(null, [1, 5, 10, 15, 20, 25, 30].map(L => {
        const b = RPG.baseCraftChance(L), tab = RPG.craftRarityTable(L, b);
        return [String(L), pc(b), ...R.map(r => pc(tab[r]))];
      }), "is-odds");
      const thead = el("thead"), tr = el("tr");
      head.forEach(h => { const th = el("th"); if (h instanceof Node) th.append(h); else th.textContent = h; tr.append(th); });
      thead.append(tr); t.prepend(thead);
      frag.append(t);
    } else if (kind === "prices") {
      const C = RPG.CRAFT_CHESTS;
      frag.append(forgeBookTable(["Що", "Ціна"], [
        ["Дім на околиці", gold(RPG.HOUSES.oak.price)], ["Склад", gold(RPG.WAREHOUSE_PRICE)], ["Кузня", gold(RPG.FORGE_PRICE)],
        [C.mat.name, gold(C.mat.price)], [C.pot.name, gold(C.pot.price)], [C.item.name, gold(C.item.price)],
        ["Ця книга", gold(RPG.FORGE_BOOK.price)]
      ], "is-priced"));
    } else if (kind === "chests") {
      const rows = [["Скриня Домівки (спільна)", "50", "як в інвентарі", "1"]];
      for (const [k, c] of Object.entries(RPG.CRAFT_CHESTS)) rows.push([`${c.name} (${RPG.CRAFT_CHEST_ALLOW_TEXT[k]})`, String(c.size), c.stack > 1 ? `${fmtNum(c.stack)} шт` : "1 річ", String(c.max)]);
      frag.append(forgeBookTable(["Скриня", "Комірок", "У комірці", "Скринь"], rows));
    } else if (kind.startsWith("runes:")) {
      // Руни одного виду з data/runes.js: значок (іконка руни), назва, значення знака, ефект і сила за рідкістю
      const want = kind.slice(6);
      const R = ["common", "magic", "epic", "legendary"];
      for (const pan of ["norse", "slavic"]) {
        const list = Object.entries(RPG.RUNES || {}).filter(([, r]) => r.kind === want && r.pantheon === pan);
        if (!list.length) continue;
        if (want !== "universal") frag.append(el("p", "fbook-group", pan === "norse" ? "Скандинавські знаки Футарка — дар Асгарду" : "Слов'янські знаки — дар Ірію"));
        for (const [key, r] of list) {
          const card = el("section", "fbook-rune");
          // ціла руна й під нею — зламана (data/runes.js → іконки icon_rune_<знак>[_broken].webp)
          const icon = el("span", "fbook-rune-icons");
          for (const [g, label] of [["common", `Знак ${r.name}`], ["broken", `Зламана руна ${r.name}`]]) {
            const ic = el("span", "fbook-rune-icon" + (g === "broken" ? " is-broken" : ""));
            Object.assign(ic.style, RPG.itemIconStyle(RPG.runeItemId(key, g)) || {});
            ic.setAttribute("role", "img");
            ic.setAttribute("aria-label", label);
            ic.title = label;
            icon.append(ic);
          }
          const body = el("div", "fbook-rune-body");
          body.append(el("strong", "fbook-rune-name", r.name), el("small", "fbook-mats", r.meaning), el("span", "fbook-rune-fx", r.effect));
          const vals = el("span", "fbook-rune-vals");
          R.forEach((g, i) => vals.append(el("span", "rt-" + g, r.vals[i])));
          body.append(vals);
          card.append(icon, body);
          frag.append(card);
        }
      }
    } else if (kind === "disassemble") {
      const extra = { broken: "—", common: "—", magic: "1 магічний матеріал", epic: "1 епічний матеріал", legendary: "Небесна іскра" };
      frag.append(forgeBookTable(["Рідкість речі", "Назад", "Додатково"], Object.entries(RPG.DISASSEMBLE_SHARE).map(([r, sh]) =>
        [el("span", "rt-" + r, RPG.RARITIES[r].name), pc(sh), extra[r]])));
    } else if (kind === "temper" && RPG.TEMPER_CHANCE && RPG.TEMPER_TOTAL) {
      // Гартування в Горні Сварога (craft.js → TEMPER_CHANCE, rarity.js → TEMPER_TOTAL, TEMPER_MILESTONES)
      const ms = RPG.TEMPER_MILESTONES || [];
      frag.append(forgeBookTable(["Рівень", "Шанс", "Основа речі", "Іскор"], RPG.TEMPER_CHANCE.map((ch, i) =>
        [`+${i + 1}` + (ms.includes(i + 1) ? " ✦" : ""), pc(ch), `+${Math.round(RPG.TEMPER_TOTAL[i])}%`, String(i + 1)])));
      frag.append(el("p", "chronicle-note", "✦ — віха: бонус до однієї випадкової позиції характеристик речі (рядок 1…9) — разом +50% / +100% / +200% / +400% за 1–4 влучання в ту саму позицію; після 4-го ця позиція більше не випадає."));
    }
    return frag;
  }
  // Розділ книги з даних (data/books.js): FORGE_BOOK, GODS_BOOK… — B передається через bookFrom(B)
  function forgeBookSection(save, key, opts = {}) { return dataBookSection(RPG.FORGE_BOOK, key, opts); }
  function dataBookSection(B, key, { go, paged = false } = {}) {
    const frag = document.createDocumentFragment();
    if (key === "toc") {
      frag.append(el("p", "fbook-kicker", B.kicker), el("div", "chronicle-cover", B.title), el("p", "chronicle-epigraph", B.epigraph));
      const list = el("nav", "chronicle-toc-list");
      for (const sct of B.sections) list.append(button(sct.title, "chronicle-toc-item", () => go(sct.key)));
      frag.append(list, el("p", "fbook-authors", B.authors));
      if (paged) frag.append(el("div", "book-col-break"), el("div", "book-vignette", B.vignetteSign || "⚒"), el("p", "book-vignette-text", B.vignette));
      return frag;
    }
    const sct = B.sections.find(x => x.key === key);
    if (!sct) return frag;
    frag.append(el("h2", "chronicle-title", sct.title));
    // буквиця — лише в першому абзаці, що відкриває розділ (одразу після назви чи епіграфа)
    sct.blocks.forEach((b, i) => {
      if (b.p) frag.append(el("p", "chronicle-p" + (i === 0 || (i === 1 && sct.blocks[0].quote) ? " is-initial" : ""), b.p));
      else if (b.quote) frag.append(el("p", "chronicle-epigraph", b.quote));
      else if (b.h) frag.append(el("h3", "chronicle-sub fbook-h", b.h));
      else if (b.ol || b.ul) { const l = el(b.ol ? "ol" : "ul", "fbook-list"); (b.ol || b.ul).forEach(x => l.append(el("li", null, x))); frag.append(l); }
      else if (b.table) frag.append(forgeBookTable(b.table.head, b.table.rows));
      else if (b.note) frag.append(el("p", "chronicle-note", b.note));
      else if (b.end) frag.append(el("p", "chronicle-end", b.end));
      else if (b.auto) frag.append(forgeBookAuto(b.auto));
      else if (b.god) {
        const sec = el("section", "fbook-god");
        const rel = el("p", "chronicle-p fbook-rel");
        rel.append(el("strong", null, "Стосунки: "), document.createTextNode(b.rel || ""));
        sec.append(el("h3", "chronicle-sub fbook-h", b.god), el("p", "chronicle-p", b.sphere || ""), rel);
        frag.append(sec);
      }
    });
    return frag;
  }
  // Відкрити книгу з бібліотеки за id (data/books.js → LIBRARY)
  function openLibraryBook(save, id) {
    if (id === "chronicle") showChronicle(save);
    else if (id === "bestiary") RPG.showBestiary?.(save);
    else if (id === "forge") showForgeBook(save);
    else if (id === "gods") showDataBook(save, RPG.GODS_BOOK, "world", "is-gods-book");
    else if (id === "runes") {
      // прочитана книга рун — гравець починає бачити гнізда в речах (оновлення рун)
      if (!save.books?.runesRead) { RPG.addToLibrary(save, "runesRead"); RPG.saveGame(save).catch(e => console.error(e)); }
      RPG.uiRunesSeen = true;
      showDataBook(save, RPG.RUNE_BOOK, "word", "is-rune-book");
    }
  }
  // Будь-яка книга з даних у вікні-книзі (як літопис)
  function showDataBook(save, B, startKey, cls = "") {
    if (!B) return;
    showChronicle(save, startKey, { book: {
      title: B.title, cls,
      contents: () => B.sections.map(x => ({ key: x.key, title: x.title, open: true })),
      section: (sv, key, o) => dataBookSection(B, key, o)
    } });
  }
  function showForgeBook(save, startKey = "prologue") {
    if (!RPG.FORGE_BOOK) return;
    showChronicle(save, startKey, { book: {
      title: RPG.FORGE_BOOK.title, cls: "is-forge-book",
      contents: () => RPG.FORGE_BOOK.sections.map(x => ({ key: x.key, title: x.title, open: true })),
      section: forgeBookSection
    } });
  }

  // ---------- Здобич на полі бою (save.fieldLoot) ----------
  // Поки герой б'ється на одній локації, усе здобуте складається; при виході з неї
  // (перед дорогою або після загибелі) показується окреме вікно з підсумком.
  function fieldLootAdd(save, add) {
    const locId = save.location.map;
    let f = save.fieldLoot;
    if (!f || f.loc !== locId) f = save.fieldLoot = { loc: locId, battles: 0, wins: 0, exp: 0, gold: 0, items: {}, lost: {}, filtered: {} };
    f.filtered ??= {};
    f.battles++;
    if (add.win) f.wins++;
    f.exp += add.exp || 0;
    f.gold += add.gold || 0;
    for (const [k, n] of Object.entries(add.items || {})) f.items[k] = (f.items[k] || 0) + n;
    for (const [k, n] of Object.entries(add.lost || {})) f.lost[k] = (f.lost[k] || 0) + n;
    for (const [k, n] of Object.entries(add.filtered || {})) f.filtered[k] = (f.filtered[k] || 0) + n;
  }
  // Показати підсумок і очистити. Повертає Promise (виконується після закриття вікна або одразу, якщо нічого немає)
  async function showFieldLoot(save) {
    const f = save.fieldLoot;
    if (!f) return;
    delete save.fieldLoot;
    await RPG.saveGame(save).catch(e => console.error(e));
    if (!f.battles) return;
    const name = RPG.LOCATIONS[f.loc]?.name || f.loc;
    const lines = [`Боїв: ${f.battles}, перемог: ${f.wins}.`, `Досвід: +${fmtNum(f.exp)} EXP · Золото: +${fmtNum(f.gold)}`];
    const items = Object.entries(f.items);
    const list = el("ul", "notice-list");
    for (const [k, n] of items) list.append(el("li", null, n > 1 ? `${k} ×${n}` : k));
    lines.push(items.length ? "Речі й ресурси:" : "Речей і ресурсів не здобуто.");
    if (items.length) lines.push(list);
    const lost = Object.entries(f.lost);
    const filtered = Object.values(f.filtered || {}).reduce((a, n) => a + n, 0);
    if (filtered) lines.push(`Фільтр здобичі викинув речей: ${fmtNum(filtered)}.`);
    if (lost.length) lines.push(`Не вмістилось в інвентар і пропало: ${lost.map(([k, n]) => n > 1 ? `${k} ×${n}` : k).join(", ")}.`);
    await showNotice(`Здобич: ${name}`, lines, "is-loot");
  }

  // ---------- Дорога: блокування вкладок і банер з відліком ----------
  const TRAVEL_HREFS = ["character.html", "inventory.html", "maps.html"];
  function blockLink(ev) {
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }
  // extra — ще дозволені сторінки (ім'я файлу), напр. під час експедиції — «Налаштування» і «Головне меню»
  const EXPEDITION_HREFS = ["settings.html", "index.html"];
  function lockNavForTravel(why = "Недоступно в дорозі", extra = []) {
    document.body.classList.add("is-traveling");
    document.querySelectorAll("header nav a, main a[href]").forEach(a => {
      const href = (a.getAttribute("href") || "").split("?")[0];
      if (TRAVEL_HREFS.includes(href) || extra.includes(href.split("/").pop())) return;
      a.classList.add("travel-locked");
      a.setAttribute("aria-disabled", "true");
      a.title = why;
      a.addEventListener("click", blockLink, true);
    });
  }
  function unlockNavAfterTravel() {
    document.body.classList.remove("is-traveling");
    document.querySelectorAll("a.travel-locked").forEach(a => {
      a.classList.remove("travel-locked");
      a.removeAttribute("aria-disabled");
      a.removeAttribute("title");
      a.removeEventListener("click", blockLink, true);
    });
  }
  // Банер «В дорозі» на сторінках Персонаж / Інвентар
  function showTravelBanner(save) {
    const main = document.querySelector("main");
    if (!main) return;
    const bar = el("div", "travel-banner");
    bar.setAttribute("role", "status");
    const text = el("span");
    bar.append(text, link("Мапа", "maps.html"));
    main.prepend(bar);
    const to = RPG.travelState(save).destName;      // далека дорога — кінцева точка, час — усієї дороги
    const upd = async () => {
      const tr = RPG.travelState(save);
      if (tr && tr.leftMs > 0) { text.textContent = `В дорозі до «${to}»: ${RPG.fmtLeft(tr.totalLeftMs)}`; return; }
      if (tr && RPG.finishTravel(save) && RPG.isTraveling(save)) {   // брама позаду — далі наступний відрізок
        await RPG.saveGame(save).catch(e => console.error(e));
        return;
      }
      clearInterval(timer);
      await RPG.saveGame(save).catch(e => console.error(e));
      text.textContent = `Ви прибули: «${to}».`;
      bar.classList.add("is-done");
      unlockNavAfterTravel();
    };
    const timer = setInterval(upd, 250);
    upd();
  }

  // Банер «Експедиція в дорозі» (Персонаж / Інвентар); на Мапі — лише стежить, коли зняти обмеження
  function showExpeditionBanner(save, visible = true) {
    const main = document.querySelector("main");
    let text = null, bar = null;
    if (visible && main) {
      bar = el("div", "travel-banner");
      bar.setAttribute("role", "status");
      text = el("span");
      bar.append(text, link("Мапа", "maps.html"));
      main.prepend(bar);
    }
    const upd = async () => {
      if (RPG.expeditionTick(save)) { hardcoreCheck(save); await RPG.saveGame(save).catch(e => console.error(e)); }
      const act = (RPG.expeditionList(save) || []).filter(e => !e.done);
      if (act.length) {
        if (text) {
          const left = Math.min(...act.map(e => e.end)) - Date.now();
          text.textContent = (act.length > 1 ? `Експедицій у дорозі: ${act.length}` : `Експедиція в дорозі: ${RPG.LOCATIONS[act[0].loc]?.name || ""}`) +
            ` — найближча повернеться за ${fmtHours(Math.max(0, left))}. Переходити між локаціями не можна.`;
        }
        return;
      }
      clearInterval(timer);
      if (text) { text.textContent = "Експедиція повернулась — заберіть здобич на Мапі."; bar.classList.add("is-done"); }
      unlockNavAfterTravel();
    };
    const timer = setInterval(upd, 5000);
    upd();
  }

  // Щосекунди перевіряє, чи настав час відновлення (кожні 10 с).
  // isPaused() — напр. під час бою відновлення не застосовується.
  function startRegenTimer(save, onChange, isPaused) {
    setInterval(async () => {
      if (isPaused && isPaused()) return;
      const expMoved = RPG.expeditionTick ? RPG.expeditionTick(save) : false;   // експедиція: наступні бої
      if (expMoved) hardcoreCheck(save);
      if (RPG.applyRegenAll(save) || expMoved) {
        await RPG.saveGame(save).catch(e => console.error(e));
        onChange();
      }
    }, 1000);
  }

  function itemLabel(entry) {
    return RPG.itemFullName(entry) + (entry.qty > 1 ? ` ×${entry.qty}` : "");
  }

  // Назва речі кольором рідкості
  function rarityName(ref, tag = "strong") {
    const node = el(tag, null, RPG.itemFullName(ref));
    if (RPG.hasRarity(RPG.refId(ref))) node.classList.add("rt-" + RPG.rarityOf(ref));
    return node;
  }

  // Іконка предмета зі спрайт-листа (квадратний <span> з фоном).
  // Повертає null, якщо іконки немає — тоді показується заглушка з назвою.
  function itemIcon(ref, className) {
    const id = RPG.refId(ref);
    const style = RPG.itemIconRef(ref);
    if (!style) return null;
    const icon = el("span", className + " sprite-icon");
    Object.assign(icon.style, style);
    if (RPG.hasRarity(id)) icon.classList.add("ri-" + RPG.rarityOf(ref));
    if (RPG.isUnid(ref)) icon.classList.add("is-unid");   // нерозпізнана — приглушена й розмита
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", RPG.itemFullName(ref));
    return icon;
  }

  // Клас кольору рідкості для тексту заглушки
  function rarityTextClass(ref) {
    const id = RPG.refId(ref);
    if (RPG.hasRarity(id)) return " rt-" + RPG.rarityOf(ref);
    const gr = RPG.ITEMS[id]?.grade;                  // рідкість матеріалу (окрема стопка)
    return gr && gr !== "common" ? " rt-" + gr : "";
  }

  // Маленька заглушка: перші літери назви кольором рідкості
  function miniPlaceholder(ref, className) {
    const name = RPG.itemName(ref);
    const letters = name.split(/\s+/).map(w => w[0]).join("").slice(0, 3).toUpperCase();
    const ph = el("span", `${className} mini-ph${rarityTextClass(ref)}`, letters);
    ph.title = RPG.itemFullName(ref);
    return ph;
  }

  // Наповнює клітинку предмета: картинка + кількість.
  // Якщо картинки в assets/img/items/ немає — показує назву текстом,
  // тож нову іконку достатньо просто покласти в папку.
  function fillItemCell(cell, ref, qty = 1) {
    const item = RPG.ITEMS[RPG.refId(ref)];
    cell.textContent = "";
    cell.title = RPG.itemFullName(ref) + (qty > 1 ? ` ×${qty}` : "");
    const icon = itemIcon(ref, "item-icon");
    if (icon) {
      cell.classList.add("has-icon");
      cell.append(icon);
    } else {
      cell.classList.remove("has-icon");
      cell.append(el("span", "item-name item-ph" + rarityTextClass(ref), RPG.isUnid(ref) ? RPG.unidName(ref) : item.name));
    }
    if (qty > 1) cell.append(el("span", "item-qty", `×${qty}`));
    if (RPG.isUnid(ref)) {                           // нерозпізнана: лише вид і колір рідкості — ні GS, ні тіру, ні гнізд
      cell.append(el("span", "item-unid", "?"));
      return cell;
    }
    const gs = RPG.gearScore ? RPG.gearScore(ref) : null;
    if (gs !== null) cell.append(el("span", "item-gs", String(gs)));
    const tier = tierMark(ref);
    if (tier) cell.append(tier);
    const up = RPG.temperLevel ? RPG.temperLevel(ref) : 0;          // гартування в Горні Сварога: «+N» у правому верхньому куті
    if (up) cell.append(el("span", "item-up", "+" + up));
    const sockets = socketMarks(ref);
    if (sockets) cell.append(sockets);
    return cell;
  }
  // Замок речі (character.js → isItemLocked): маленька позначка внизу по центру клітинки —
  // сірий відкритий або чорний закритий. Лише для речей гравця (інвентар, скрині, вдягнене, продаж, розбір).
  const LOCK_SVG = {
    closed: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="currentColor"/></svg>',
    open: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 7V5a3.5 3.5 0 0 1 6.6-1.6" fill="none" stroke="currentColor" stroke-width="2"/><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="currentColor"/></svg>'
  };
  function lockMark(ref) {
    if (!ref || typeof ref !== "object" || !RPG.isItemLocked) return null;
    const item = RPG.ITEMS[ref.id];
    if (!item || item.quest || item.locked) return null;     // квестові й предмети адміністратора — без замка
    const locked = RPG.isItemLocked(ref);
    const m = el("span", "item-lock " + (locked ? "is-locked" : "is-open"));
    m.innerHTML = locked ? LOCK_SVG.closed : LOCK_SVG.open;
    m.setAttribute("aria-hidden", "true");
    return m;
  }
  // Кнопка замка в описі речі: перемикає замок і викликає onChange (зберегти, перемалювати)
  function lockButton(ref, onChange) {
    const b = el("button", "tip-lock");
    b.type = "button";
    const paint = () => {
      const locked = RPG.isItemLocked(ref);
      b.className = "tip-lock " + (locked ? "is-locked" : "is-open");
      b.innerHTML = locked ? LOCK_SVG.closed : LOCK_SVG.open;
      b.title = locked ? "Замок закрито: річ не продається й не розбирається. Натисніть, щоб відкрити."
                       : "Замок відкрито: річ можна продати й розібрати. Натисніть, щоб закрити.";
      b.setAttribute("aria-label", locked ? "Відкрити замок" : "Закрити замок");
      b.setAttribute("aria-pressed", String(locked));
    };
    paint();
    b.addEventListener("click", ev => {
      ev.stopPropagation();
      RPG.toggleItemLock(ref);
      paint();
      onChange?.(ref);
    });
    return b;
  }
  // Ромбики гнізд у куті комірки: порожній — вільне гніздо, кольоровий — руна (колір рідкості руни).
  // Видно лише після прочитання книги «Руни Небесної Кузні» (RPG.uiRunesSeen).
  function socketMarks(ref) {
    if (!RPG.uiRunesSeen || !ref || typeof ref !== "object" || !(ref.sockets > 0)) return null;
    const box = el("span", "item-sockets");
    box.setAttribute("aria-hidden", "true");
    for (const id of ref.runes || []) box.append(el("i", "sock" + (id ? " is-full rg-" + (RPG.ITEMS[id]?.grade || "common") : "")));
    return box;
  }

  // Комірки навколо картинки героя («Персонаж» і «Інвентар»): ліворуч — зброя, голова, сережка, тіло, наручі, кільце,
  // артефакти 1 і 3; праворуч — ліва рука, амулет, сережка, штани, взуття, кільце, артефакти 2 і 4
  RPG.DOLL_SLOTS = {
    left: ["mainHand", "head", "earring1", "chest", "hands", "ring1", "artifact1", "artifact3"],
    right: ["offHand", "amulet", "earring2", "legs", "feet", "ring2", "artifact2", "artifact4"]
  };
  // Тір речі (ITEMS[id].tier: 1…7) — маленьке «T1» у лівому нижньому куті клітинки
  function tierMark(ref) {
    const t = RPG.ITEMS[RPG.refId(ref)]?.tier;
    return t ? el("span", "item-tier", "T" + t) : null;
  }

  // Комірка спорядження розміром з іконку: річ — лише картинка,
  // порожня — коротка назва слота. Повна назва — у спливаючому вікні.
  const SLOT_SHORT = {
    mainHand: "Зброя", offHand: "Ліва рука", head: "Голова", chest: "Тіло", legs: "Штани", hands: "Наручі",
    feet: "Взуття", earring1: "Сережка", ring1: "Кільце", amulet: "Амулет", ring2: "Кільце", earring2: "Сережка",
    artifact1: "Артефакт", artifact2: "Артефакт", artifact3: "Артефакт", artifact4: "Артефакт"
  };
  function fillEquipCell(cell, ref, slot) {
    const item = ref && RPG.ITEMS[RPG.refId(ref)];
    cell.textContent = "";
    cell.dataset.slot = slot;
    if (item) {
      cell.classList.add("has-icon");
      cell.append(smallIcon(ref, "equip-icon"));
      const gs = RPG.gearScore ? RPG.gearScore(ref) : null;
      if (gs !== null) cell.append(el("span", "item-gs", String(gs)));
      const tier = tierMark(ref);
      if (tier) cell.append(tier);
      const sockets = socketMarks(ref);                // гнізда під руни — як у комірках інвентаря
      if (sockets) cell.append(sockets);
      cell.setAttribute("aria-label", `${RPG.SLOTS[slot]}: ${RPG.itemFullName(ref)}`);
    } else {
      cell.append(el("span", "equip-slot-name", SLOT_SHORT[slot] || RPG.SLOTS[slot]));
      cell.setAttribute("aria-label", `${RPG.SLOTS[slot]}: порожньо`);
      cell.title = RPG.SLOTS[slot];
    }
    return cell;
  }

  // Маленька іконка поруч із текстом (спорядження, шинок, опис)
  function smallIcon(ref, className = "mini-icon") {
    return itemIcon(ref, className) || miniPlaceholder(ref, className);
  }

  function slotClass(ref, extra = "") {
    const id = RPG.refId(ref);
    let cls = RPG.ITEMS[id]?.rarity === "rare" ? " rarity-rare" : "";
    if (RPG.hasRarity(id)) cls += " rarity-" + RPG.rarityOf(ref);
    const grade = RPG.ITEMS[id]?.grade;               // матеріал магічної / епічної / легендарної рідкості — рамка
    if (grade && grade !== "common") cls += " rarity-" + grade;
    return "wf wf-slot" + cls + (extra ? " " + extra : "");
  }

  // Збирає героя з шарів: [речі за спиною] → основа → [зброя] → [кулаки поверх руків'я]
  function renderHeroDoll(box, save) {
    if (RPG.figure?.card(box, save)) { renderHeroGs(box, save); return; }   // анімована фігурка (figures.js: «Локація», «Персонаж», «Інвентар»)
    const doll = RPG.heroDoll(save);
    box.textContent = "";
    box.removeAttribute("style");
    const layer = (cls, style, ref) => {
      const s = el("span", "doll-layer " + cls);
      Object.assign(s.style, style);
      if (ref && RPG.hasRarity(RPG.refId(ref))) s.classList.add("ri-" + RPG.rarityOf(ref));
      box.append(s);
    };
    for (const l of doll.layers) if (l.behind) layer("doll-item", l.style, l.ref);
    layer("doll-base", doll.base);
    for (const l of doll.layers) if (!l.behind) layer("doll-item", l.style, l.ref);
    for (const [x, y] of doll.fists) layer("doll-base", RPG.heroFistStyle(doll.base, x, y));
    renderHeroGs(box, save);
  }

  // «GS: N» у правому верхньому куті картинки героя: N — середній GS вдягнених речей
  function renderHeroGs(box, save) {
    const pic = box.parentElement;
    if (!pic || !RPG.equipmentScore) return;
    let badge = pic.querySelector(".hero-gs");
    if (!badge) { badge = el("span", "hero-gs"); pic.append(badge); }
    const es = RPG.equipmentScore(save);
    badge.textContent = `GS: ${es.avg}`;
    badge.title = es.count
      ? `Середній Gear Score вдягнених речей: ${es.avg} (речей: ${es.count}, сума: ${es.total})`
      : "Gear Score: нічого не вдягнено";
  }

  // Смужка HP / MP для невеликих рядків (напарники, вороги групою)
  function miniBar(cls, name, id) {
    const bar = el("div", `bar ${cls} bar-mini`);
    bar.dataset.name = name;
    if (id) bar.id = id;
    bar.append(el("div", "bar-fill"), el("span", "bar-label", name));
    return bar;
  }

  // Інші герої групи під портретом (сторінка локації): ім'я, рівень, HP / MP.
  // shown — хто зараз на великому портреті (його в списку немає; 0 — головний герой).
  // onPick(index) — якщо задано, клік по рядку обирає цього героя (зілля, черга дій)
  function renderPartyList(save, shown = 0, onPick = null) {
    const box = $("party-list");
    if (!box) return;
    const all = RPG.partyMembers(save);
    box.innerHTML = "";
    box.hidden = all.length < 2;
    if (all.length < 2) return;
    box.append(el("div", "party-title", `Група: ${all.length} / ${RPG.MAX_PARTY}` + (onPick ? " · клік — обрати героя" : "")));
    all.forEach((ms, i) => {
      if (i === shown) return;
      const st = RPG.calcStats(ms);
      const dead = RPG.isMemberDead(ms);
      const row = el("div", "party-row" + (dead ? " is-dead" : "") + (onPick ? " is-pickable" : ""));
      if (onPick) {
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        row.title = `Обрати: ${ms.character.name}`;
        row.addEventListener("click", () => onPick(i));
        row.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onPick(i); } });
      }
      const face = el("span", "party-face");
      Object.assign(face.style, RPG.heroSpriteStyle(ms.character.classId, RPG.heroGender(ms)));
      const info = el("div", "party-info");
      const who = el("strong");
      who.append(classEmblem(ms.character.classId, null, ms), " ",
        el("span", null, `${ms.character.name} · рів. ${ms.character.level}${dead ? (RPG.heroGender(ms) === "f" ? " · полегла" : " · полеглий") : ""}`));
      info.append(who);;
      const hp = miniBar("bar-hp", "HP", "party-hp-" + i), mp = miniBar("bar-mp", "MP", "party-mp-" + i);
      setBar(hp, ms.character.hp, st.hp);
      setBar(mp, ms.character.mp, st.mp);
      info.append(hp, mp);
      row.append(face, info);
      box.append(row);
    });
  }

  // Перемикач героїв групи (Інвентар, Персонаж, Тренер, черга бою).
  // onPick(index) — коли обрали іншого героя
  function memberTabs(box, save, current, onPick) {
    if (!box) return;
    box.innerHTML = "";
    const members = RPG.partyMembers(save);
    box.hidden = members.length < 2;
    members.forEach((ms, i) => {
      const dead = RPG.isMemberDead(ms);
      const b = button(`${ms.character.name} · ${ms.character.level}${dead ? " ✝" : ""}`,
        "wf member-tab " + (i === current ? "wf-button" : "wf-link"), () => onPick(i));
      b.title = i === 0 ? "Головний герой" : "Напарник";
      if (i === current) b.setAttribute("aria-pressed", "true");
      box.append(b);
    });
  }

  // Вибір героя групи на сторінках Персонаж і Інвентар (спільна логіка). Сторінка сама тримає
  // свій індекс і «вигляд» героя: get() — поточний індекс, set(i, ms) — записати обране, redraw() — перемалювати.
  function groupMemberTabs(save, { get, set, redraw }) {
    const pick = i => { set(i, RPG.memberSave(save, i)); redraw(); };
    const tabs = () => memberTabs($("member-tabs"), save, get(), pick);
    return { tabs };
  }

  // Значок професії замість її назви: зброя правої й лівої руки кольором професії (data/classes.js → CLASS_COLORS,
  // картинка assets/images/ui/cls_<id>.webp). Назва професії — у підказці (title) і для читачів екрана.
  // tipSave — сейв героя: тоді значок — кнопка з підказкою про професію (наведення миші — перегляд, клік / дотик — закріпити)
  function classEmblem(classId, title = null, tipSave = null) {
    const s = el("span", "cls-emblem");
    s.style.backgroundImage = `url("${RPG.classEmblemUrl(classId)}")`;
    const name = `${title || RPG.getClass(classId).name} · ${RPG.classRankLabel(classId)}`;   // «Воїн · 1 професія»
    s.setAttribute("aria-label", name);
    if (!tipSave) { s.title = name; s.setAttribute("role", "img"); return s; }
    s.classList.add("is-tip");
    s.setAttribute("role", "button");
    RPG.bindTip(s, () => classInfo(classId), () => RPG.classTreeOpen?.(tipSave)
      ? [{ text: "Древо професій", className: "wf-link", onClick: () => showClassTree(tipSave) }] : null,
      { onOpen: ev => ev.stopPropagation() });   // клік по значку не обирає героя в списку групи
    return s;
  }
  // Підказка про професію героя: назва й ранг, роль, опис, зброя
  function classInfo(classId) {
    const c = RPG.getClass(classId);
    const box = el("div", "info-body class-info");
    const head = el("p", "class-info-head");
    head.append(classEmblem(classId), " ", el("strong", null, c.name), " · ", el("span", null, RPG.classRankLabel(classId)));
    if (RPG.classRoles(classId).length) head.append(" ", RPG.roleTags(classId));
    box.append(head);
    if (c.description) box.append(el("p", null, c.description));
    const w = el("p");
    w.append(el("span", null, "Зброя:"), " ");
    if (c.weapons?.length) c.weapons.forEach((t, i) => w.append(i ? ", " : "", el("span", null, RPG.WEAPON_TYPES[t]?.name || t)));
    else w.append(el("span", null, "будь-яка"));
    box.append(w);
    return box;
  }

  // ---------- Древо професій (data/classes.js → CLASS_TREE) ----------
  // Заглушка без картинок: зоряне тло — CSS, лінії — SVG, вузли — кружечки зі значками професій.
  // «Усе древо» — Селянин у центрі, гілки колом за годинниковою стрілкою від 12 години;
  // напрямок — згори вниз: Селянин, професії напрямку, під кожною — закриті вузли «2 професії».
  // Координати — в одиницях поля (W × H); на сторінці — відсотки, тож схема однакова на ПК і телефоні.
  // Картинки древа: assets/images/ui/class_tree_<all | 1…5>.webp (зоряна схема з порожніми кружечками й замками).
  // Центри кружечків виміряно на картинках: [x, y, r] — частки ширини (x, r) і висоти (y) картинки, r — внутрішній край обідка.
  // prof — у порядку CLASS_TREE (на «all» — усі напрямки поспіль, без прихованої), next — по CLASS_TREE_NEXT під кожною професією,
  // ask — «?» прихованої професії (на картинці намальований полум'ям, без кружечка).
  // Нова картинка — переміряти точки, інакше значки не влучать у кружечки.
  const ROW = (y, r, xs) => xs.map(x => [x, y, r]);
  const CLASS_TREE_ART = {
    all: { img: "class_tree_all", W: 1200, H: 1200, root: [0.4979, 0.4856, 0.0754], ask: [0.3478, 0.2148, 0.034],
      prof: [[0.4993, 0.2015, 0.038], [0.6339, 0.2346, 0.0385], [0.7462, 0.3186, 0.039], [0.7914, 0.4435, 0.0388], [0.7802, 0.5793, 0.0388],
             [0.699, 0.6958, 0.0398], [0.5661, 0.7624, 0.039], [0.4129, 0.7605, 0.0389], [0.2873, 0.6954, 0.039], [0.2107, 0.5752, 0.039],
             [0.2014, 0.4431, 0.0387], [0.249, 0.3166, 0.0389]],
      next: [[0.4583, 0.0533], [0.5408, 0.0532], [0.6694, 0.0851], [0.7428, 0.1109], [0.8492, 0.1997], [0.8959, 0.2607], [0.9363, 0.3768],
             [0.9514, 0.4547], [0.9402, 0.5673], [0.9188, 0.6415], [0.8621, 0.7417], [0.816, 0.8019], [0.6774, 0.8865], [0.5888, 0.9136],
             [0.3917, 0.9127], [0.31, 0.8858], [0.1792, 0.8016], [0.1362, 0.7406], [0.0802, 0.6415], [0.0587, 0.5674], [0.0476, 0.4549],
             [0.0633, 0.3759], [0.1033, 0.259], [0.1503, 0.1992], [0.2559, 0.1105], [0.3291, 0.085]].map(p => [...p, 0.021]) },
    martial: { img: "class_tree_1", W: 900, H: 1200, root: [0.4988, 0.1938, 0.0854],
      prof: ROW(0.4656, 0.078, [0.1532, 0.3842, 0.6145, 0.8444]),
      next: ROW(0.6714, 0.041, [0.0826, 0.2026, 0.3265, 0.4406, 0.5608, 0.6738, 0.7956, 0.9132]) },
    shadow: { img: "class_tree_2", W: 900, H: 1200, root: [0.4985, 0.1937, 0.0862],
      prof: ROW(0.4673, 0.083, [0.2957, 0.7009]),
      next: ROW(0.6806, 0.0514, [0.2093, 0.3771, 0.6194, 0.7863]) },
    magic: { img: "class_tree_3", W: 900, H: 1200, root: [0.4985, 0.1936, 0.0861],
      prof: ROW(0.4658, 0.0785, [0.1529, 0.3838, 0.6147, 0.8446]),
      next: ROW(0.6714, 0.0413, [0.0826, 0.2024, 0.3264, 0.4404, 0.5606, 0.6732, 0.7966, 0.9136]) },
    light: { img: "class_tree_4", W: 900, H: 1200, root: [0.4983, 0.1927, 0.0862],
      prof: ROW(0.4662, 0.0832, [0.3165, 0.6821]),
      next: ROW(0.6785, 0.0497, [0.2385, 0.3914, 0.6081, 0.7591]) },
    hidden: { img: "class_tree_5", W: 900, H: 1200, root: [0.4987, 0.1939, 0.0868], ask: [0.4967, 0.475, 0.06],
      prof: [],
      next: ROW(0.7128, 0.049, [0.3737, 0.6215]) }
  };

  // Вузли за картинкою: координати з CLASS_TREE_ART у пікселях картинки; ліній немає — вони намальовані
  function classTreeArtLayout(groupId) {
    const A = CLASS_TREE_ART[groupId];
    if (!A) return null;
    const groups = groupId === "all" ? RPG.CLASS_TREE : RPG.CLASS_TREE.filter(g => g.id === groupId);
    const node = (kind, id, group, [x, y, r]) => ({ kind, id, group, x: x * A.W, y: y * A.H, size: 2 * r * A.W });
    const nodes = [node("root", RPG.DEFAULT_CLASS, null, A.root)];
    let p = 0, n = 0;
    for (const g of groups) for (const id of g.classes) {
      const at = g.secret ? A.ask : A.prof[p++];
      if (!at) return null;                                   // точок менше, ніж професій — показати схему без картинки
      nodes.push(Object.assign(node("prof", id, g, at), { ask: !!g.secret }));
      const kids = RPG.childClasses(id);                     // друга професія, що вже є в грі, — на місці закритого вузла
      for (let k = 0; k < RPG.CLASS_TREE_NEXT; k++) {
        if (!A.next[n]) return null;
        nodes.push(kids[k] ? node("prof2", kids[k], g, A.next[n++]) : node("next", id, g, A.next[n++]));
      }
    }
    return { W: A.W, H: A.H, nodes, lines: [], labels: groupId !== "all", art: RPG.asset(`assets/images/ui/${A.img}.webp`) };
  }

  function classTreeLayout(groupId) {
    const art = classTreeArtLayout(groupId);
    if (art) return art;
    const N = RPG.CLASS_TREE_NEXT;
    const nodes = [], lines = [];
    const spread = (k, step) => (k - (N - 1) / 2) * step;   // зсув k-го закритого вузла від осі гілки
    if (groupId === "all") {
      const W = 400, H = 400, C = 200;
      const at = (r, deg) => [C + r * Math.sin(deg * Math.PI / 180), C - r * Math.cos(deg * Math.PI / 180)];
      // Кутові «одиниці»: вузол — 1, між напрямками — 0,6, прихований напрямок — 1,2 з обох боків
      const gapBefore = g => g.secret ? 1.2 : 0.6;
      const slots = [];
      let u = 0;
      RPG.CLASS_TREE.forEach((g, gi) => {
        if (gi) u += gapBefore(g);
        for (const id of g.classes) { slots.push({ id, g, u }); u += 1; }
      });
      const total = u + gapBefore(RPG.CLASS_TREE.at(-1).secret ? RPG.CLASS_TREE.at(-1) : RPG.CLASS_TREE[0]);
      const deg1 = 360 / total;
      nodes.push({ kind: "root", id: RPG.DEFAULT_CLASS, x: C, y: C, size: 52 });
      for (const s of slots) {
        const a = s.u * deg1;
        const [x, y] = at(116, a), [fx, fy] = at(146, a);
        nodes.push({ kind: "prof", id: s.id, group: s.g, x, y, size: 32 });
        lines.push({ from: [C, C], to: [x, y], secret: s.g.secret }, { from: [x, y], to: [fx, fy], locked: true });
        const kids = RPG.childClasses(s.id);
        for (let k = 0; k < N; k++) {
          const [cx, cy] = at(172, a + spread(k, deg1 * 0.5));
          nodes.push(kids[k] ? { kind: "prof2", id: kids[k], group: s.g, x: cx, y: cy, size: 20 } : { kind: "next", id: s.id, x: cx, y: cy, size: 20 });
          lines.push({ from: [fx, fy], to: [cx, cy], locked: true });
        }
      }
      return { W, H, nodes, lines, labels: false };
    }
    const g = RPG.CLASS_TREE.find(x => x.id === groupId) || RPG.CLASS_TREE[0];
    const W = 300, H = 400, n = g.classes.length, col = W / n;
    nodes.push({ kind: "root", id: RPG.DEFAULT_CLASS, x: W / 2, y: 52, size: 56 });
    g.classes.forEach((id, i) => {
      const x = (i + 0.5) * col;
      nodes.push({ kind: "prof", id, group: g, x, y: 196, size: 44 });
      lines.push({ from: [W / 2, 52], to: [x, 196], secret: g.secret }, { from: [x, 196], to: [x, 272], locked: true });
      const kids = RPG.childClasses(id);
      for (let k = 0; k < N; k++) {
        const cx = x + spread(k, Math.min(72, col / 2));
        nodes.push(kids[k] ? { kind: "prof2", id: kids[k], group: g, x: cx, y: 340, size: 28 } : { kind: "next", id, x: cx, y: 340, size: 28 });
        lines.push({ from: [x, 272], to: [cx, 340], locked: true });
      }
    });
    return { W, H, nodes, lines, labels: true };
  }

  // Опис вузла древа для панелі під схемою: [заголовок, рядки…]
  function classTreeInfo(node, state) {
    const cls = RPG.getClass(node.id);
    if (node.kind === "next") return ["2 професія", `Продовження шляху «${cls.name}». У грі цієї професії ще немає — вузол закритий.`];
    if (node.kind === "prof" && !state.known(node.id)) return ["Прихована професія", "Про цей шлях ще нічого не відомо. Кажуть, його знаходять ті, хто довго не обирає жодного іншого."];
    const out = [`${cls.name} · ${RPG.classRankLabel(node.id)}`, cls.description];
    const req = cls.requires;
    if (req?.quest === "profession") {
      out.push(`Як отримати: квест «Шлях професії» з ${req.level} рівня Селянина.`);
      // Назви атрибутів — окремими вузлами, щоб переклад (i18n.js) знайшов кожну в словнику
      const p = el("p");
      p.append(el("span", null, "Вкладені очки атрибутів:"));
      Object.entries(req.attrs || {}).forEach(([k, v], i) => p.append(i ? ", " : " ", el("span", null, RPG.ATTRS[k]), ` ${v}`));
      out.push(p);
    } else if (req?.quest === "second") {
      out.push(`Як отримати: на ${req.level} рівні професії «${RPG.getClass(req.from[0]).name}» — квести другої професії (з 45 рівня) й обмін знаків в Ульфа Сто Клинків (Свартгард, Палац королів).`);
    } else if (req?.quest === "shaman") {
      out.push(`Як отримати: секретний квест «Шлях відреченого» — обряд на ${req.level} рівні Селянина.`);
    }
    if (req && node.id !== state.current && !state.had(node.id)) {
      // Чи підходить професія цьому героєві (сірий вузол на древі — не підходить)
      if (req.quest === "second") out.push(state.fits(node.id)
        ? el("p", "ct-fit is-yes", `Вашому героєві підходить: відкривається з ${req.level} рівня.`)
        : RPG.classIs(state.classId, req.from[0])      // уже на сусідній гілці (Патріарх дивиться на Єпископа)
          ? el("p", "ct-fit is-no", `Вашому героєві недоступна: гілку другої професії обирають один раз — ваш герой уже «${RPG.getClass(state.classId).name}».`)
          : el("p", "ct-fit is-no", `Вашому героєві недоступна: цю професію обирає лише ${RPG.getClass(req.from[0]).name.toLowerCase()}.`));
      else if (!req.from.includes(state.classId)) out.push(el("p", "ct-fit is-no", "Вашому героєві недоступна: цю професію обирають із Селянина."));
      else {
        const lack = RPG.professionLack(state.save, node.id);
        if (!Object.keys(lack).length) out.push(el("p", "ct-fit is-yes", "Вашому героєві підходить: вкладених очок атрибутів досить."));
        else {
          const p = el("p", "ct-fit is-no");
          p.append(el("span", null, "Вашому героєві поки не підходить. Бракує очок:"));
          Object.entries(lack).forEach(([k, v], i) => p.append(i ? ", " : " ", el("span", null, RPG.ATTRS[k]), ` ${v}`));
          out.push(p);
        }
      }
    }
    if (!req) {
      out.push("З цього починає кожен герой. Із 15 рівня Селянин може обрати одну з професій.");
    }
    return out;
  }

  // Вікно «Древо професій». save — герой, для якого показується древо (його професія підсвічена); groupId — "all" або id напрямку
  function showClassTree(save, groupId = "all") {
    const state = RPG.classTreeState(save);
    for (const A of Object.values(CLASS_TREE_ART)) new Image().src = RPG.asset(`assets/images/ui/${A.img}.webp`);   // щоб при перемиканні не блимало
    const had = { has: id => id !== state.current && state.had(id) };   // пройдені професії (гілка — і батьківська)
    const { dlg, closeBtn } = noticeDialog("class-tree-dialog");
    const tabs = el("div", "class-tree-tabs");
    const field = el("div", "class-tree-field");
    const info = el("div", "class-tree-info");
    const showInfo = node => {
      const [title, ...lines] = classTreeInfo(node, state);
      info.replaceChildren(el("h4", null, title), ...lines.map(l => typeof l === "string" ? el("p", null, l) : l));
    };
    const SVG = "http://www.w3.org/2000/svg";
    const draw = id => {
      groupId = id;
      tabs.replaceChildren();
      const tab = (key, label) => {
        const b = button(label, "wf " + (key === groupId ? "wf-button" : "wf-link"), () => draw(key));
        if (key === groupId) b.setAttribute("aria-pressed", "true");
        tabs.append(b);
      };
      tab("all", "Усе древо");
      for (const g of RPG.CLASS_TREE) tab(g.id, g.secret && !g.classes.some(state.known) ? "?" : g.name);

      const L = classTreeLayout(groupId);
      field.className = "class-tree-field" + (groupId === "all" ? " is-all" : "") +
        (RPG.CLASS_TREE.find(g => g.id === groupId)?.secret ? " is-secret" : "") + (L.art ? " has-art" : "");
      field.style.aspectRatio = `${L.W} / ${L.H}`;
      field.style.backgroundImage = L.art ? `url("${L.art}")` : "";    // картинка древа; без неї — зоряне тло з CSS
      const svg = document.createElementNS(SVG, "svg");
      svg.setAttribute("viewBox", `0 0 ${L.W} ${L.H}`);
      svg.setAttribute("class", "class-tree-lines");
      svg.setAttribute("aria-hidden", "true");
      for (const ln of L.lines) {
        const l = document.createElementNS(SVG, "line");
        [["x1", ln.from[0]], ["y1", ln.from[1]], ["x2", ln.to[0]], ["y2", ln.to[1]]].forEach(([k, v]) => l.setAttribute(k, v.toFixed(1)));
        l.setAttribute("class", ln.locked ? "is-locked" : ln.secret ? "is-secret" : "");
        svg.append(l);
      }
      field.replaceChildren(svg);
      const pct = (v, of) => `${(v / of) * 100}%`;
      for (const node of L.nodes) {
        const known = node.kind !== "prof" || state.known(node.id);
        const b = el("button", `ct-node ct-${node.kind}`);
        b.type = "button";
        Object.assign(b.style, { left: pct(node.x, L.W), top: pct(node.y, L.H), width: pct(node.size, L.W) });
        if (node.kind !== "next" && known) b.style.setProperty("--ct-color", RPG.getClass(node.id).color || "#b9a26a");
        if (node.kind !== "next" && node.id === state.current) b.classList.add("is-current");
        else if (node.kind !== "next" && had.has(node.id)) b.classList.add("is-passed");
        if (node.kind === "prof2") b.classList.add("ct-prof");
        if ((node.kind === "prof" || node.kind === "prof2") && known && !state.fits(node.id)) { b.classList.add("is-unfit"); b.style.setProperty("--ct-color", "#6b6f78"); }   // героєві не підходить — сіра
        // На картинці замки й «?» уже намальовані — поверх лише значок професії
        if (node.kind === "next") { if (!L.art) b.append(el("span", "ct-lock", "🔒")); }
        else if (!known) { b.classList.add("is-unknown"); if (!L.art) b.append(el("span", "ct-ask", "?")); }
        else { if (node.ask) b.classList.add("is-revealed"); const e = el("span", "ct-emblem"); e.style.backgroundImage = `url("${RPG.classEmblemUrl(node.id)}")`; b.append(e); }
        const title = classTreeInfo(node, state)[0];
        b.title = title;
        b.setAttribute("aria-label", title);
        b.addEventListener("click", () => showInfo(node));
        field.append(b);
        if (L.labels && node.kind !== "next") {
          const lab = el("span", "ct-label" + ((node.kind === "prof" || node.kind === "prof2") && known && !state.fits(node.id) ? " is-unfit" : ""), known ? RPG.getClass(node.id).name : "?");
          Object.assign(lab.style, { left: pct(node.x, L.W), top: pct(node.y + node.size / 2 + L.H * 0.012, L.H) });
          field.append(lab);
        }
      }
      showInfo(L.nodes.find(n => n.kind !== "next" && n.id === state.current) || L.nodes[0]);
    };
    dlg.append(closeBtn(), el("h3", null, "Древо професій"), tabs, field, info);
    draw(groupId);
    document.body.append(dlg);
    dlg.showModal();
    return dlg;
  }

  // Оновлює блок героя: картинка, ім'я, HP / MP / EXP / LVL, відновлення
  function renderHeroBars(save) {
    const st = RPG.calcStats(save);
    const ch = save.character;
    const img = $("hero-img");
    if (img) { img._save = save; renderHeroDoll(img, save); }   // герой + зброя в руках (шари)
    const name = $("hero-name");
    if (name) name.replaceChildren(el("span", null, ch.name), " ", classEmblem(ch.classId, null, save));   // ім'я — окремим вузлом: так переклад (i18n.js) не чіпає значок

    setBar($("hero-hp"), ch.hp, st.hp);
    setBar($("hero-mp"), ch.mp, st.mp);

    const p = RPG.expProgress(save);
    const expBar = $("hero-exp");
    if (expBar) {
      if (p.hold) setBar(expBar, p.current, p.needed, p.hold.reached ? "EXP — зупинка до обміну знаків" : `EXP ${p.percent}% (до обміну знаків)`);
      else if (p.max) setBar(expBar, 1, 1, "EXP 100% (максимум)");
      else setBar(expBar, p.current, p.needed, `EXP ${p.percent}%`);
      bindExpInfo(expBar, save);
    }
    const lvl = $("hero-lvl");
    if (lvl) lvl.textContent = `LVL ${ch.level}`;

    const regen = $("regen-info");
    if (regen) {
      const per = RPG.regenPerTick(save);
      const grace = RPG.graceLeft(save);
      regen.textContent = `Відновлення за 10 с: +${per.hp.toFixed(1)} HP, +${per.mp.toFixed(1)} MP` +
        (per.home ? " (з бонусом Домівки)" : "") +
        (grace ? ` · Молитва благодаті: ще ${Math.ceil(grace / 60000)} хв (+2% HP за 5 с, +3% MP за 10 с)` : "") +
        (RPG.perunLeft?.(save) ? ` · ${perunText(save)}` : "") +
        (RPG.drunkLeft?.(save) ? ` · 🍺 ${RPG.DRUNK.name}: удача +${RPG.DRUNK.luck}, точність −${Math.abs(RPG.DRUNK.accuracy)}, ще ${Math.ceil(RPG.drunkLeft(save) / 60000)} хв` : "") +
        (RPG.springLeft && RPG.springLeft(save) ? ` · Джерело Велеса: +${RPG.VELES.expBonusPct}% досвіду, ще ${Math.ceil(RPG.springLeft(save) / 60000)} хв` : "") +
        (RPG.trainerBoostLeft && RPG.trainerBoostLeft(save) ? ` · Тренування з Брутом: +${RPG.TRAINER_BOOST.flat} досвіду володіння за бій, ще ${Math.ceil(RPG.trainerBoostLeft(save) / 60000)} хв` : "");
    }
    if (!save.memberIndex) renderPartyList(save);
  }

  // Смужка досвіду: мітка «i» і вікно з подробицями (рівень, %, досвід числами)
  function expInfo(save) {
    const ch = save.character;
    const p = RPG.expProgress(save);
    const cls = RPG.getClass(ch.classId);
    const box = el("div", "info-body exp-info");
    const lvlP = el("p");
    lvlP.append(el("span", null, `Рівень ${ch.level} · ${cls.name}`), " · ", el("span", null, RPG.classRankLabel(ch.classId)),
                " ", classEmblem(ch.classId));
    box.append(lvlP);
    if (p.max) {
      box.append(el("p", null, `Максимальний рівень (${p.cap}). Досвід: ${fmtNum(p.exp)}.`));
      if (p.cap < RPG.LEVEL_CAP_PROFESSION) box.append(el("p", "note", ch.classId === RPG.DEFAULT_CLASS
        ? `Селянин росте лише до ${RPG.LEVEL_CAP_BASE} рівня. Героям з професією межа відкривається до ${RPG.LEVEL_CAP_PROFESSION} після першої перемоги над Белі (Альвгейм).`
        : `Межа відкриється до ${RPG.LEVEL_CAP_PROFESSION} рівня після першої перемоги над Белі — фінальним босом Альвгейму.`));
      else if (p.cap === RPG.LEVEL_CAP_PROFESSION) box.append(el("p", "note",
        (RPG.getClass(ch.classId).tier || 1) >= 3
          ? `Межа ${RPG.LEVEL_CAP_SECOND} для другої професії відкриється після першої перемоги над Суртом (Асгард).`
          : `На ${RPG.LEVEL_CAP_PROFESSION} рівні досвід набирається далі, але зупиняється за ${fmtNum(RPG.EXP_HOLD)} до ${RPG.LEVEL_CAP_PROFESSION + 1} рівня, ` +
            `доки Ульф Сто Клинків (Свартгард, Палац королів) не обміняє три знаки наставників на другу професію. ` +
            `Межа ${RPG.LEVEL_CAP_SECOND} — для другої професії, коли відкрито Асгард (перша перемога над Суртом).`));
      if (p.hold) box.append(el("p", null, `Досвід: ${fmtNum(p.exp)} / ${fmtNum(p.hold.at)} — далі зупинка.`));
    } else {
      box.append(el("p", null, `Набрано ${p.percent}% до ${ch.level + 1} рівня.`));
      box.append(el("p", null, `Цей рівень: ${fmtNum(p.current)} / ${fmtNum(p.needed)} EXP (ще ${fmtNum(p.needed - p.current)}).`));
      box.append(el("p", null, `Усього в професії: ${fmtNum(p.exp)} / ${fmtNum(p.nextLevelAt)} EXP.`));
    }
    box.append(el("p", null, `Весь здобутий досвід: ${fmtNum(ch.totalExp || 0)} EXP.`));
    box.append(el("p", null, `Загибель забирає не більше ${RPG.DEATH_MAX_PCT || 25}% смужки рівня і може знизити рівень.`));
    return box;
  }
  function bindExpInfo(bar, save) {
    bar._save = save;
    const lbl = bar.querySelector(".bar-label");
    if (lbl && !lbl.querySelector(".info-i")) lbl.append(el("span", "info-i bar-i", "i"));
    if (bar.dataset.tip) return;
    bar.dataset.tip = "1";
    bar.setAttribute("role", "button");
    bar.setAttribute("aria-label", "Досвід — детальніше");
    RPG.bindTip(bar, () => expInfo(bar._save), null);
  }

  // ref — ID предмета або екземпляр з рідкістю
  function describeStats(ref) {
    return Object.entries(RPG.itemStats(ref))
      .map(([k, v]) => `${RPG.STAT_NAMES[k] || k} ${v > 0 ? "+" : ""}${fmtStat(k, v)}`)
      .join(", ");
  }

  function describeEffect(item) {
    const e = item.effect || {};
    const parts = [];
    if (e.healHp) parts.push(`${e.healHp} HP`);
    if (e.healHpPct) parts.push(`${Math.round(e.healHpPct * 100)}% HP`);
    if (e.healMp) parts.push(`${e.healMp} MP`);
    if (e.healMpPct) parts.push(`${Math.round(e.healMpPct * 100)}% MP`);
    return parts.length ? "Відновлює " + parts.join(" і ") : "";
  }

  function useResultText(item, r) {
    const parts = [];
    if (r.healedHp) parts.push(`+${r.healedHp} HP`);
    if (r.healedMp) parts.push(`+${r.healedMp} MP`);
    if (r.recipe) return `Креслення вивчено: «${RPG.ITEMS[r.recipe].name}» — рецепт тепер у кузні.`;
    return `${item.name}: ${parts.join(", ") || "нічого не змінилось"}`;
  }

  // Картинка локації для CSS (var(--loc-img))
  function locImage(id) {
    if (id === "south_gate") id = "city";            // вхід у Дубову Заставу — та сама картинка
    if (RPG.LOCATIONS[id]?.house) id = "home";       // власний дім — поки картинка Домівки
    if (RPG.LOCATIONS[id]?.image) id = RPG.LOCATIONS[id].image;   // Шахта, Лісопилка — картинка іншої локації
    return `url("${RPG.asset("assets/images/locations/loc_" + id + ".webp")}")`;
  }


  // ---------- Експедиція (expedition.js): панель стану для мапи й локації ----------
  // onChange — перемалювати сторінку після «Відкликати» / «Забрати здобич»
  function fmtHours(ms) {
    const m = Math.ceil(ms / 60000), h = Math.floor(m / 60);
    return h ? `${h} год ${m % 60} хв` : `${m} хв`;
  }
  // «Благословіння Перуна» (character.js → PERUN): рядок для панелі героя
  function perunText(save) {
    const P = RPG.PERUN;
    return `${P.name}: ще ${fmtHours(RPG.perunLeft(save))}, до ${P.untilLevel} рівня — захист і маг. захист +${P.defPct}%, ` +
      `вампіризм ${P.lifestealPct}%, +${P.regenPct}% HP і MP за 1 с`;
  }
  // Вітання при першій появі у світі під благословінням (один раз — save.story.perunHello). true — вікно буде показано
  function perunGreeting(save) {
    if (!RPG.perunActive?.(save) || save.story?.perunHello) return false;
    (save.story ??= {}).perunHello = Date.now();
    const P = RPG.PERUN;
    showNotice(P.name, [
      "Громовержець Перун, що привів тебе на ці землі, кладе важку руку тобі на плече: «Ти ще слабкий, та я пильную за тобою».",
      `Поки ти не досягнеш ${P.untilLevel} рівня, але не довше ${Math.round(P.durationMs / 3600000)} годин: захист і магічний захист +${P.defPct}%, ` +
        `вампіризм ${P.lifestealPct}% (частина завданої шкоди лікує тебе), відновлення здоров'я й мани +${P.regenPct}% від максимуму щосекунди.`,
      "Під благословінням на Фермі не трапляються чемпіони й щури, сильніші за тебе більш ніж на рівень. А між боями проходу локацій Гардарики ти перепочиваєш і відновлюєш чверть здоров'я й мани.",
      "Перебіг благословіння видно в панелі героя, під смужками здоров'я й мани."
    ], "perun-dialog");   // queueDialog — відкриється, щойно не буде інших вікон
    return true;
  }
  // Панелі всіх експедицій (у дорозі й повернених); null — експедицій немає
  function expeditionPanel(save, onChange) {
    const list = RPG.expeditionList?.(save) || [];
    if (!list.length) return null;
    if (list.length === 1) return expeditionOnePanel(save, list[0].id, onChange);
    const wrap = el("div", "stack exp-panels");
    for (const e of list) { const p = expeditionOnePanel(save, e.id, onChange); if (p) wrap.append(p); }
    return wrap;
  }
  function expeditionOnePanel(save, eid, onChange) {
    const info = RPG.expeditionInfo?.(save, eid);
    if (!info) return null;
    const box = el("div", "exp-panel" + (info.done ? " is-done" : "") + (info.reason === "wiped" ? " is-lost" : ""));
    const region = RPG.MAP_REGIONS?.[info.loc?.region || "start"]?.name || "";
    const names = info.team.map(ms => ms.character.name).join(", ");
    const bag = info.bag;
    const stackLine = Object.entries(bag.stacks).map(([id, n]) => `${RPG.ITEMS[id]?.name || id} ×${fmtNum(n)}`).join(", ");
    const potLine = Object.entries(info.potions).map(([id, n]) => `${RPG.ITEMS[id]?.name || id} ×${fmtNum(n)}`).join(", ");
    const lootLine = [bag.gold ? `${fmtNum(bag.gold)} золота` : "", bag.items.length ? `речей: ${bag.items.length}` : "", stackLine]
      .filter(Boolean).join(" · ") || (info.done ? "нічого" : "поки нічого");
    if (!info.done && info.boss) {
      box.append(el("h3", null, `Експедиція на боса: ${info.dungeon?.name || ""} · ${info.loc.name}`));
      box.append(el("p", null, `${names}. Захід ${Math.min(info.runsPlan, info.bossRuns + 1)} з ${info.runsPlan} · перемог над босом ${info.bossWins}` +
        (info.darkSouls ? `, Темних душ ${info.darkSouls}` : "") + ` · ключів лишилось ${info.keysLeft} · орієнтовно ще ${fmtHours(info.leftMs)} · у строю ${info.alive}/${info.total}.`));
    } else if (!info.done) {
      box.append(el("h3", null, `Експедиція: ${info.loc.name}${region ? " · " + region : ""}`));
      box.append(el("p", null, `${names}. Лишилось ${fmtHours(info.leftMs)} · проходів лабіринту ${info.runs}, боїв ${info.battles}, перемог ${info.wins}` +
        (info.champions ? `, чемпіонів ${info.champions}` : "") + ` · у строю ${info.alive}/${info.total}.`));
    }
    if (!info.done) {
      box.append(el("p", "note keep", `Здобич: ${lootLine}.`));
      if (potLine) box.append(el("p", "note keep", `Випито зілля: ${potLine}.`));
      let armed = false;
      const recall = button("Відкликати групу", "wf wf-secondary", async () => {
        if (!armed) { armed = true; recall.textContent = "Точно відкликати? Натисніть ще раз"; return; }
        RPG.recallExpedition(save, eid);
        await RPG.saveGame(save);
        onChange?.();
      });
      box.append(recall);
      return box;
    }
    const title = info.reason === "wiped" ? "Експедиція загинула" : info.reason === "recalled" ? "Групу відкликано з експедиції" : "Експедиція повернулась";
    box.append(el("h3", null, `${title}: ${info.boss ? `бос данжу «${info.dungeon?.name || ""}»` : info.loc.name}${region ? " · " + region : ""}`));
    box.append(el("p", null, info.boss
      ? `Заходів на боса ${info.bossRuns} з ${info.runsPlan}, перемог ${info.bossWins}` + (info.darkSouls ? `, Темних душ ${info.darkSouls}` : "") +
        (info.keysBack ? `. Невикористані ключі повернулись у кишеню: ${info.keysBack}` : "") + "."
      : `Проходів лабіринту ${info.runs}, боїв ${info.battles}, перемог ${info.wins}` + (info.champions ? `, чемпіонів ${info.champions}` : "") + "."));
    const expLines = info.team.map(ms => {
      const id = RPG.memberIdOf(save, ms), lv = bag.levels[id];
      return `${ms.character.name}: +${fmtNum(bag.exp[id] || 0)} EXP` + (lv && lv[1] > lv[0] ? `, рівень ${lv[0]} → ${lv[1]}` : "") +
        (info.penalty?.[id] > 0 ? `, штраф −${fmtNum(info.penalty[id])} EXP` : "");
    });
    box.append(el("p", "note keep", expLines.join(" · ")));
    if (info.temple) box.append(el("p", "status", "Уся група полягла — герої прокинулись у Храмі."));
    else if (info.fallen.length) box.append(el("p", "status", `Полягли: ${info.team.filter(ms => info.fallen.includes(RPG.memberIdOf(save, ms))).map(ms => ms.character.name).join(", ")} — помоліться за них у Храмі.`));
    if (bag.filtered) box.append(el("p", "note keep", `Фільтр здобичі викинув речей: ${bag.filtered}.`));
    box.append(el("p", null, `Здобич: ${lootLine}.`));
    if (potLine) box.append(el("p", "note keep", `Випито зілля: ${potLine}.`));
    const bagIsEmpty = !bag.gold && !bag.items.length && !Object.keys(bag.stacks).length;
    const row = el("div", "row exp-btns");
    row.append(button(bagIsEmpty ? "Гаразд" : "Забрати здобич", "wf wf-button", async () => {
      const r = RPG.collectExpedition(save, eid);
      await RPG.saveGame(save);
      if (r.ok && !r.empty) showMsg(box, `Інвентар повний — у мішку експедиції лишилось ${fmtNum(r.left)}. Звільніть місце й заберіть решту.`, true);
      else onChange?.();
    }));
    let armedDrop = false;
    const drop = button("Викинути решту", "wf wf-secondary", async () => {
      if (!armedDrop) { armedDrop = true; drop.textContent = "Точно викинути? Натисніть ще раз"; return; }
      RPG.dropExpeditionLoot(save, eid);
      await RPG.saveGame(save);
      onChange?.();
    });
    if (!bagIsEmpty) row.append(drop);
    box.append(row);
    return box;
  }

  // ---------- Опис предмета для спливаючого вікна та інвентаря ----------
  const TYPE_NAMES = {
    weapon: "Зброя", armor: "Броня", accessory: "Прикраса", consumable: "Зілля",
    material: "Матеріал", offhand: "Ліва рука", shield: "Щит", quest: "Квестовий предмет", admin: "Предмет адміністратора", blueprint: "Креслення", artifact: "Артефакт"
  };
  const RARITY_NAMES = {
    broken: "зламана", common: "звичайна", magic: "магічна", epic: "епічна", legendary: "легендарна"
  };

  // Нерозпізнана річ (rarity.js → UNID): видно лише вид і колір рідкості, ціну продажу й де розпізнати
  function unidInfo(ref, box, opts = {}) {
    const head = el("div", "tip-head");
    const icon = el("span", "tip-unid-icon");      // «?» — поруч з іконкою, а не в ній: розмиття іконки його не чіпає
    icon.append(smallIcon(ref, "tip-icon"), el("span", "item-unid", "?"));
    head.append(icon);
    const title = el("div", "tip-title");
    const name = rarityName(ref);
    name.classList.add("tip-name");
    title.append(name, el("span", "tip-sub", ["Нерозпізнана річ", RARITY_NAMES[RPG.rarityOf(ref)] || ""].filter(Boolean).join(" · ")));
    head.append(title);
    if (opts.onLock && typeof ref === "object") head.append(lockButton(ref, opts.onLock));
    box.append(head);
    box.append(el("p", "tip-unid", "Що вміє ця річ — невідомо. Одягнути, загартувати, вставити руни чи розібрати її не можна. " +
      "Розпізнати — у оцінювача Торгової гільдії в Дубовій Заставі."));
    box.append(el("div", "tip-price", `Продаж: ${fmtNum(RPG.refSellPrice(ref))} зол.`));
    return box;
  }

  // ref — ID або екземпляр; qty — кількість у стопці; ms — сейв героя (для комплектів)
  // opts.onLock — показати кнопку замка (лише для речей гравця); викликається після перемикання
  function itemInfo(ref, qty = 1, ms = null, opts = {}) {
    const id = RPG.refId(ref);
    const item = RPG.ITEMS[id];
    const box = el("div", "tip-item");
    if (!item) return box;
    if (RPG.isUnid(ref)) return unidInfo(ref, box, opts);

    const head = el("div", "tip-head");
    head.append(smallIcon(ref, "tip-icon"));
    const title = el("div", "tip-title");
    const gradeCls = item.grade && item.grade !== "common" ? "rt-" + item.grade : null;
    const name = RPG.hasRarity(id) ? rarityName(ref) : el("strong", item.rarity === "rare" ? "rt-epic" : gradeCls, item.name);
    name.classList.add("tip-name");
    title.append(name);
    const sub = [TYPE_NAMES[item.type] || "Предмет"];
    if (RPG.hasRarity(id)) sub.push(RARITY_NAMES[RPG.rarityOf(ref)] || "");
    else if (item.rarity === "rare") sub.push("рідкісне");
    else if (item.grade) sub.push(RARITY_NAMES[item.grade] || "");
    if (qty > 1) sub.push(`×${fmtNum(qty)}`);
    title.append(el("span", "tip-sub", sub.filter(Boolean).join(" · ")));
    head.append(title);
    const gs = RPG.gearScore ? RPG.gearScore(ref) : null;
    if (gs !== null) {
      const p = RPG.gearScoreParts(ref);
      const badge = el("div", "tip-gs", `GS ${gs}`);
      badge.title = `Gear Score: основні ${p.primary}, ` +
        `другорядні ${p.secondary}, допоміжні ${p.auxiliary}` + (p.extra ? `, рідкість і рівень ${p.extra}` : "");
      head.append(badge);
    }
    if (opts.onLock && ref && typeof ref === "object" && !item.locked && !item.quest) head.append(lockButton(ref, opts.onLock));
    box.append(head);

    // Слот 1 — першим; однакові значення слотів 2–9 уже складені (rarity.js → itemStatLines).
    // Гартування — після значення окремо: «Атака, % — 12% +3%» (колір — .tip-temper)
    const stats = RPG.itemStatLines ? RPG.itemStatLines(ref) : Object.entries(RPG.itemStats(ref)).map(([key, value]) => ({ key, value, gain: 0 }));
    if (stats.length) {
      const list = el("ul", "tip-stats");
      for (const { key: k, value: v, gain: g } of stats) {
        const li = el("li", v < 0 ? "is-neg" : null);
        const b = el("b", null, (v > 0 ? "+" : "") + fmtStat(k, g > 0 ? Math.round((v - g) * 10) / 10 : v));
        if (g > 0) b.append(" ", el("span", "tip-temper", "+" + fmtStat(k, g)));
        li.append(el("span", null, RPG.STAT_NAMES[k] || k), b);
        list.append(li);
      }
      box.append(list);
    }

    const eff = describeEffect(item);
    if (eff) box.append(el("div", "tip-effect", eff));
    // Стихія речі (етап 2 стихій; rarity.js → rollDropElement): зброя — стихія ударів, броня й щит — захист (частка броні)
    if (RPG.canHaveElement?.(id)) {
      const E = RPG.ELEMENTS?.[ref && typeof ref === "object" ? ref.el : null];
      box.append(el("div", "tip-element" + (E ? "" : " is-empty"), E
        ? `${E.icon} Стихія: ${E.name} — ${item.type === "weapon" ? "удари цієї стихії" : `опір цій стихії +${RPG.ELEMENT_RES?.perPiece ?? 50}%`}`
        : "Стихія: немає"));
    }
    // Гнізда під руни (після прочитання книги рун)
    if (RPG.uiRunesSeen && ref && typeof ref === "object" && ref.sockets > 0) {
      const sb = el("div", "tip-sockets");
      sb.append(el("span", "tip-sockets-title", `Гнізда для рун: ${ref.runes.filter(Boolean).length}/${ref.sockets}`));
      const ul = el("ul", "tip-socket-list");
      for (const rid of ref.runes) {
        const li = el("li", "tip-socket" + (rid ? " is-full" : ""));
        if (rid) {
          li.append(smallIcon(rid, "tip-socket-icon"), el("span", rarityTextClass(rid).trim() || null, RPG.ITEMS[rid].name),
            el("small", null, RPG.runeEffectText(rid)));
        } else li.append(el("span", "tip-socket-empty"), el("span", "tip-socket-free", "вільне гніздо"));
        ul.append(li);
      }
      sb.append(ul);
      box.append(sb);
    }

    const set = item.set && RPG.ITEM_SETS && RPG.ITEM_SETS[item.set];
    if (set) {
      const have = ms && RPG.equippedSetCounts ? (RPG.equippedSetCounts(ms)[item.set] || 0) : 0;
      if (set.steps) {
        // комплект професії: ступені за 3 і 5 частин
        const full = set.steps.at(-1).pieces;
        box.append(el("div", "tip-set", `${set.name}` + (ms ? ` (вдягнено ${Math.min(have, full)}/${full})` : "")));
        for (const st of set.steps)
          box.append(el("div", "tip-set" + (have >= st.pieces ? " rt-magic" : ""), `${st.pieces} речі: ${st.text}`));
      } else {
        box.append(el("div", "tip-set" + (have >= set.pieces ? " rt-magic" : ""),
          `${set.name}: ${set.pieces} речі — ${set.text}` + (ms ? ` (вдягнено ${Math.min(have, set.pieces)}/${set.pieces})` : "")));
      }
    }

    const req = [];
    if (item.slot) req.push(`Слот: ${RPG.slotsFor(item.slot).map(s => RPG.SLOTS[s]).join(" / ")}`);
    if (item.levelReq > 1 || item.slot) req.push(`рівень ${item.levelReq || 1}`);
    if (item.weaponType) {
      const need = RPG.TIER_MASTERY[item.tier] || 0;
      req.push(RPG.WEAPON_TYPES[item.weaponType].name +
        (need ? ` · ${RPG.WEAPON_TYPES[item.weaponType].mastery.toLowerCase()} ${need}` : "") +
        (item.weaponType === "bow" ? " · дворучна" : ""));
    }
    if (req.length) box.append(el("div", "tip-req", req.join(" · ")));

    if (item.description) box.append(el("p", "tip-desc", item.description));

    box.append(el("div", "tip-price", item.locked
      ? "Не продається, не викидається й не розбирається — лише в спільну скриню Домівки."
      : `Ціна: ${fmtNum(item.price || 0)} зол. · продаж: ${fmtNum(RPG.refSellPrice(ref, ms))} зол.` +
        (item.noShop ? (item.profSet || RPG.tierBlueprintDef?.(ref?.id ?? ref) ? " · лише кування за кресленням" : item.tier === 3 ? " · продає лише Торгова гільдія" : " · не продається") : "")));
    return box;
  }

  // ============================================================
  // НОВА ГРА
  // ============================================================

  RPG.pages = {};
  // Плата Кузні гільдії від тіру 1 до тіру 7 за видами (craft.js → GUILD_FORGE.fee)
  function guildFeeRange() {
    const f = RPG.GUILD_FORGE.fee, r = a => `${fmtNum(a[0])}–${fmtNum(a[a.length - 1])}`;
    return `зброя ${r(f.weapon)}, броня ${r(f.armor)}, біжутерія ${r(f.jewel)}`;
  }

  // ---------- Режим складності (character.js → DIFFICULTY; план бойових механік, пункт 8) ----------
  // Вибір у «Новій грі» (page-menu.js → pageNewGame) і в «Налаштуваннях» для поточної гри (pageSettings).
  // host — куди вставити; start — { key, custom }; onChange({ key, custom }) — після кожної зміни (повзунки — коли відпустили).
  // Повертає { get, set(key) } — set лише перемикає вибір (без onChange), напр. коли гравець передумав у вікні підтвердження
  const DIFF_LABELS = { hp: "Здоров'я ворогів", attack: "Атака й магія ворогів", acc: "Точність ворогів", count: "Кількість ворогів у лабіринтах локацій" };
  function difficultyPicker(host, start = {}, onChange = null) {
    const D = RPG.DIFFICULTY, R = RPG.DIFF_CUSTOM;
    let key = D[start.key] ? start.key : "normal";
    let custom = RPG.difficultyCustom(start.custom);
    const group = "difficulty-" + Math.random().toString(36).slice(2, 8);
    const set = el("fieldset", "gender-pick mode-pick difficulty-pick");
    set.append(el("legend", null, "Складність"));
    const radios = {};
    for (const [k, d] of Object.entries(D)) {
      const lab = el("label");
      const r = el("input");
      r.type = "radio"; r.name = group; r.value = k; r.checked = k === key;
      r.addEventListener("change", () => { if (!r.checked) return; key = k; draw(); onChange?.(get()); });
      radios[k] = r;
      lab.append(r, ` ${d.icon} ${d.name}`);
      set.append(lab);
    }
    const note = el("p", "mode-note difficulty-note");
    const box = el("div", "difficulty-custom stack");
    const fmt = (k, v) => (k === "acc" ? (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) : "×" + String(v).replace(".", ","));
    for (const [k, [lo, hi, step]] of Object.entries(R)) {
      const lab = el("label", "difficulty-slider");
      const out = el("b", null, fmt(k, custom[k]));
      const inp = el("input");
      inp.type = "range"; inp.min = String(lo); inp.max = String(hi); inp.step = String(step); inp.value = String(custom[k]);
      inp.addEventListener("input", () => { custom = RPG.difficultyCustom({ ...custom, [k]: Number(inp.value) }); out.textContent = fmt(k, custom[k]); });
      inp.addEventListener("change", () => onChange?.(get()));
      lab.append(el("span", null, DIFF_LABELS[k] + ": "), out, inp);
      box.append(lab);
    }
    function draw() {
      note.textContent = D[key].hint;
      box.hidden = key !== "custom";
    }
    const get = () => ({ key, custom: RPG.difficultyCustom(custom) });
    draw();
    host.innerHTML = "";
    host.append(set, note, box);
    return { get, set: k => { if (!radios[k]) return; key = k; radios[k].checked = true; draw(); } };
  }

  RPG.ui = { difficultyPicker, groupBadge, mountGroupSwitch, guildFeeRange, scoreBox, showScore, showBuriedPage, hardcoreCheck, showGameOver, showGameOverPage, showEnding, showHardcoreLosses, gameOverContent, expeditionPanel, fmtHours, perunText, perunGreeting, $, el, noteP, link, button, setBar, fmtNum, fmtDate, fmtStat, MSG_SEC, toastParent, raiseToasts, clearToasts, toastHost, showMsg, showNoGame, requireSave, showKeyPocket, showRunePouch, showLootFilter, renderFilterBtn, whenNoDialog, queueDialog, noticeClose, noticeDialog, showNotice, scroogeNotice, commNotice, npcHead, threatBadges, threatTip, threatsShown, questMarkTip, questMarkButton, questMarkBadge, npcMarkButton, soloBadge, questEntry, showQuestLog, journalReward, meetStranger, showParchment, BOOK, bookMotionOff, bookWide, bookBlobs, bookAnimUrl, playBookAnim, dropBookAnim, chronicleSection, showChronicle, forgeBookTable, forgeBookAuto, forgeBookSection, dataBookSection, openLibraryBook, showDataBook, showForgeBook, fieldLootAdd, showFieldLoot, TRAVEL_HREFS, blockLink, lockNavForTravel, unlockNavAfterTravel, showTravelBanner, showExpeditionBanner, startRegenTimer, itemLabel, rarityName, itemIcon, rarityTextClass, miniPlaceholder, fillItemCell, socketMarks, lockMark, lockButton, SLOT_SHORT, fillEquipCell, smallIcon, slotClass, renderHeroDoll, renderHeroGs, miniBar, renderPartyList, memberTabs, groupMemberTabs, classTreeLayout, showClassTree, renderHeroBars, expInfo, bindExpInfo, describeStats, describeEffect, useResultText, locImage, TYPE_NAMES, RARITY_NAMES, itemInfo, MSG_MAX };
  RPG.ui.classEmblem = classEmblem;
  RPG.ui.meetRenouncer = meetRenouncer;   // «Шлях відреченого»
})(window.RPG);
