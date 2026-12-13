// ============================================================
// page-game-city.js — Екран локації: Дубова Застава — райони, Торговий район, Рунне горно, знаряддя кузні, Мерія.
// Частина page-game.js: RPG.gameParts.city(G) викликається з pageGame() і повертає те, що потрібне іншим частинам.
// G — спільне екрана локації: save, msg, place, locData і функції з page-game.js та інших частин
// (G.renderAll, G.renderPlace, G.renderShop…); G.fighting — чи показується бій. Спільні помічники — RPG.ui (game-common.js).
// ============================================================

(function (RPG) {
  const { $, el, noteP, link, button, fmtNum, guildFeeRange, showMsg, noticeDialog, showForgeBook, fillItemCell, itemIcon, slotClass, memberTabs } = RPG.ui;
  RPG.gameParts = RPG.gameParts || {};

  RPG.gameParts.city = function (G) {
    const { save, place, locData, msg, npcCtx, npcResult } = G;
    // Функції з page-game.js та інших частин — через G (частини підключаються по черзі, тому не напряму)
    const renderGuild = (...args) => G.renderGuild(...args);
    const renderNpcCard = (...args) => G.renderNpcCard(...args);   // портрет + «Поговорити з …» (вікно) + «Лавка» (page-game-places.js)
    const renderRestDistrict = (...args) => G.renderRestDistrict(...args);
    const renderPlace = (...args) => G.renderPlace(...args);
    const renderAll = (...args) => G.renderAll(...args);
    const renderShop = (...args) => G.renderShop(...args);
    const showForge = (...args) => G.showForge(...args);

    // ---------- Дубова Застава: райони та Гільдія авантюристів ----------
    // Центральний район — з 6 рівня; Дошка оголошень біля Мерії — після особливого завдання «Час дослідити»
    const districtLocked = d => !RPG.isDistrictOpen(save, d);
    // Район, де зараз герой (переходи між районами — дорогою по мапі Дубової Застави)
    const cityDistrict = RPG.whereIs(save).spot;

    function renderCity() {
      place.append(noteP(locData.description));
      const grid = el("div", "district-grid");
      const marks = RPG.spotMarks?.(save, locData.region) || {};   // знаки «!» / «?» районів (quests.js)
      for (const d of locData.districts || []) {
        const locked = districtLocked(d);
        const card = button("", "wf loc-card " + (locked ? "wf-locked" : "wf-link"));
        const mark = RPG.ui.questMarkBadge(marks[d.id]);
        if (mark) card.append(mark);
        card.append(el("strong", null, d.name), el("span", "loc-desc", locked ? "Закрито" : d.building));
        if (cityDistrict === d.id) { card.classList.add("is-selected"); card.append(el("span", "loc-desc", "Ви тут")); }
        card.addEventListener("click", async () => {
          if (cityDistrict === d.id) return;
          if (locked) { showMsg(msg, RPG.districtLockText(d), true); return; }
          const r = RPG.startTravel(save, d.id);
          if (!r.ok) { showMsg(msg, r.reason, true); return; }
          await RPG.saveGame(save);
          location.href = "maps.html";
        });
        grid.append(card);
      }
      place.append(grid);

      const d = (locData.districts || []).find(x => x.id === cityDistrict);
      if (d) {
        const box = el("div", "stack district");
        box.append(el("h3", null, `${d.name} — ${d.building}`), noteP(d.description));
        if (districtLocked(d)) box.append(el("p", "status", RPG.districtLockText(d)));
        else if (d.id === "south") {
          renderGuild(box);
          box.append(button("Вийти з Дубової Застави", "wf wf-secondary", async () => {
            RPG.leaveCityToStart(save);
            await RPG.saveGame(save);
            location.reload();
          }));
        }
        else if (d.id === "trade") renderTradeDistrict(box);
        else if (d.id === "north") renderNpcCard(box, "captain");
        else if (d.id === "center") renderTownHall(box);
        else if (d.id === "rest") renderRestDistrict(box);
        else if (d.id === "artisans") G.renderArtisansDistrict(box);                // Свартгард: будівничий Двалін, власний дім
        else if (d.id === "forges") {                                               // Свартгард: гільдія авантюристів (Радсвід), знаряддя двергів, колби
          renderNpcCard(box, "svart_guild", { panels: [{ id: "second", label: "Друга група", render: b => renderSecondGroup(b) }] });
          box.append(el("h3", null, "Знаряддя двергів"));
          renderToolShop(box, { shop: "svartgard" });
          box.append(el("h3", null, "Філіал Торгової гільдії"));
          G.renderFlaskShop(box);
        }
        else if (d.id === "brokk") { renderBrothers(box); renderSvarogForge(box); } // Свартгард: брати-ковалі, Небесна кузня, Горно Сварога
        else if (d.id === "palace") renderNpcCard(box, "p2_ulf");                    // Свартгард: Ульф Сто Клинків — лист і обмін знаків (prof2.js)
        // Майстри другої професії в районах Свартгарда (Ейр — у Палаці, Гуннар — у Будинках ремісників…): лише для героїв з таким ланцюжком
        if (locData.region === "svartgard" && !districtLocked(d)) for (const id of RPG.p2MastersAt?.(save, { district: d.id }) || []) renderNpcCard(box, id);
        // Вихід із міста в цьому районі (Свартгард: штольня до Бухти Ран, брама до копалень)
        if (d.exit && !districtLocked(d)) {
          box.append(button(d.exit.button, "wf wf-secondary", async () => {
            if (RPG.isTraveling(save)) { showMsg(msg, "Ви в дорозі — дочекайтеся прибуття.", true); return; }
            delete save.travel;
            delete save.formationAt;
            save.location.map = d.exit.to;
            delete save.location.district;
            await RPG.saveGame(save);
            location.href = "game.html";
          }));
        }
        place.append(box);
      }
      const row = el("div", "row");
      row.append(link("Мапа", "maps.html"));
      place.append(row);
    }

    // --- Торговий район: Торгова гільдія, управляючий Скрудж ---
    // Торговий район (з 1 рівня): Гільдія ремісників (Кузьма; знаряддя й книга — з професією; кузня гільдії — за плату) і Торгова гільдія (Скрудж — з 20 рівня)
    let tradeNpc = "kuzma";
    function renderTradeDistrict(box) {
      const tabs = el("div", "row npc-tabs");
      for (const [id, name] of [["kuzma", "Гільдія ремісників"], ["scrooge", "Торгова гільдія"]]) {
        const b = button(name, "wf " + (tradeNpc === id ? "wf-button" : "wf-link"), () => { tradeNpc = id; renderPlace(); });
        const m = RPG.ui.questMarkBadge(RPG.npcMark?.(save, id));   // знак «!» / «?» Кузьми / Скруджа
        if (m) b.prepend(m);
        tabs.append(b);
      }
      box.append(tabs);
      if (tradeNpc === "scrooge") {
        if (save.character.level < RPG.TRADE_MIN_LEVEL) {
          // Нерозпізнана річ — Скрудж вийде навіть до новачка, щоб покликати оцінювача (оцінювач працює з 1 рівня)
          if (RPG.hasUnid(save) && !RPG.appraiserMet(save)) renderNpcCard(box, "scrooge");
          renderAppraiser(box);
          box.append(el("p", "status", `Торгова гільдія Скруджа приймає лише поважних гостей — з ${RPG.TRADE_MIN_LEVEL} рівня. ` +
            "Але порожні колби для алхімії прикажчик продає всім."));
          G.renderFlaskShop(box);
          return;
        }
        renderTradeGuild(box);
        renderAppraiser(box);
        return;
      }
      // Лавка Кузьми (знаряддя для кузні й книга) — лише героям з професією
      // «Замовлення» Кузьми — речі, викувані героєм (craftknow.js, page-game-crafts.js)
      renderNpcCard(box, "kuzma", { ...(RPG.hasCraftAccess(save) ? { shop: b => renderToolShop(b) } : {}),
        ...(RPG.craftOrdersState ? { panels: [{ id: "orders", label: "Замовлення", render: b => G.renderCraftOrders(b) }] } : {}) });
      // Кузня Гільдії ремісників: ковадло Кузьми за плату (craft.js → GUILD_FORGE)
      {
        const fr = el("div", "shop-row tool-row fbook-row guild-forge-row");
        const info = el("div", "tool-info");
        const ready = RPG.craftForgeReady(save);
        info.append(el("strong", null, "Кузня гільдії"),
          el("small", null, `Кувати на ковадлі Кузьми, як у власній кузні: усі знаряддя на місці. Плата за кування — за тіром і видом речі: ${guildFeeRange()} золота ` +
            `і +${Math.round(RPG.GUILD_FORGE.extraPct * 100)}% матеріалів понад рецепт.` + (ready.ok ? "" : ` ${ready.reason}`)));
        const b = button("До ковадла", "wf wf-button", () => showForge());
        b.disabled = !ready.ok;
        fr.append(info, b);
        box.append(fr);
      }
      // Зачарування стихією в Кузні гільдії: Кузьма зачаровує будь-кому — без професії й книги (craft.js → ENCHANT, page-game-home.js → showEnchant)
      {
        const fr = el("div", "shop-row tool-row fbook-row enchant-row");
        const info = el("div", "tool-info");
        const g = RPG.ENCHANT.gold, n = RPG.ENCHANT.essences;
        info.append(el("strong", null, "Зачарування стихією"),
          el("small", null, `Кузьма вплітає стихію в зброю, щит чи броню: зброя б'є нею, броня й щит дають +${RPG.ELEMENT_RES?.perPiece ?? 50}% опору їй. ` +
            `Ціна — за тіром речі: ${fmtNum(g[0])}–${fmtNum(g.at(-1))} золота і ${n[0]}–${n.at(-1)} есенцій стихії.`));
        fr.append(info, button("Зачарувати", "wf wf-button", () => G.showEnchant()));
        box.append(fr);
      }
      // Алхімічний станок — у Гільдії ремісників (alchemy.js, page-game-alchemy.js)
      G.renderAlchemyRow(box, "guild");
      // Рунне горно — всередині Гільдії ремісників (data/runes.js → RUNE_FORGE); з'являється лише після знахідки
      // другої книги Сварога «Руни Небесної Кузні» (save.books.runes)
      if (RPG.RUNE_FORGE && save.books?.runes) {
        const fr = el("div", "shop-row tool-row fbook-row rune-forge-row");
        const info = el("div", "tool-info");
        info.append(el("strong", null, "Рунне горно"),
          el("small", null, `Шість рун у вогонь — одна нова з попелу. Данина за кожне розпалювання — ${fmtNum(RPG.RUNE_FORGE.fee)} золота.`));
        fr.append(info, button("До Рунного горна", "wf wf-button", () => showRuneForge()));
        box.append(fr);
      }
    }

    // Знаряддя від Кузьми — одразу стають у кузню вашого дому
    // ---------- Рунне горно: 6 рун → 1 нова (data/runes.js → runeForge) ----------
    // Центри 6 гнізд (за годинниковою стрілкою від 12-ї) і тигля — у % картини ui/rune_forge_*.webp (виміряно на ній)
    const RF_SOCKETS = [[50, 18.6], [76.9, 34.2], [76.9, 64.5], [50, 79.6], [23.1, 64.5], [23.1, 34.2]];
    const RF_CENTER = [50, 48.4];
    // ---------- Небесна кузня: Горно Сварога (craft.js → SVAROG, temperItem) ----------
    // Перша Жарина Небесного горна розпалює його назавжди; далі — вибір дії: кування, Рунне горно, гартування.
    function renderSvarogForge(box) {
      const row = el("div", "shop-row tool-row fbook-row svarog-row");
      const info = el("div", "tool-info");
      if (!RPG.svarogLit(save)) {
        const embers = RPG.countItem(save, "heavenly_ember");
        info.append(el("strong", null, "Горно Сварога"),
          el("small", null, "Горно холодне: вогонь Сварога винесли зрадники. Поверніть одну Жарину Небесного горна — і воно розгориться назавжди." +
            (embers ? ` Жарин у вас: ${embers}.` : " Жарину лишає зброя Темної душі — Зрадника.")));
        const b = button("Розпалити жариною", "wf wf-button", async () => {
          const r = RPG.lightSvarog(save);
          if (!r.ok) { showMsg(msg, r.reason, true); return; }
          await RPG.saveGame(save);
          RPG.ui.showNotice("Горно Сварога розгорілося", ["Жарина лягла на холодний попіл — і горно загуло, як колись за Сварога. Брокк і Ейтрі мовчки зняли шапки.",
            "Тепер тут можна кувати речі, переплавляти руни й гартувати спорядження до +25."]);
          renderAll();
        });
        b.disabled = !embers;
        row.append(info, b);
      } else {
        info.append(el("strong", null, "Горно Сварога"),
          el("small", null, "Вогонь, у якому народжувалась зброя богів. Кування, Рунне горно й гартування речей до +25."));
        row.append(info, button("До Горна Сварога", "wf wf-button", () => showSvarogChoice()));
      }
      box.append(row);
    }
    // Брокк і Ейтрі (data/npcs.js) — дві картки з кнопкою «Поговорити»; розмова відкривається у вікні поверх екрана
    function renderBrothers(box) {
      const row = el("div", "brothers-row");
      for (const id of ["brokk", "eitri"]) renderNpcCard(row, id);
      box.append(row);
    }
    // Вибір дії на початку — три шляхи вогню
    function showSvarogChoice() {
      document.querySelector(".svarog-dialog")?.remove();
      const { dlg, closeBtn } = noticeDialog("svarog-dialog", () => renderAll());
      dlg.append(closeBtn("Закрити горно"), el("h3", null, "Горно Сварога"),
        noteP("Брокк підкидає вугілля, Ейтрі тримає міх. «Що робитимемо?»"));
      const grid = el("div", "svarog-modes");
      const mode = (cls, title, text, fn, why = "") => {
        const b = button("", "wf wf-link svarog-mode " + cls, () => { dlg.close(); dlg.remove(); fn(); });
        b.append(el("span", "svarog-mode-ic"), el("strong", null, title), el("small", null, why || text));
        if (why) b.disabled = true;
        grid.append(b);
      };
      const ready = RPG.craftForgeReady(save);
      mode("is-craft", "Кування", "Як у власній кузні, але знаряддя всі на місці, а вогонь Сварога додає +5% до легендарної.", () => showForge(),
        ready.ok ? "" : ready.reason);
      mode("is-runes", "Рунне горно", "Шість рун у вогонь — одна нова з попелу.", () => showRuneForge(),
        save.books?.runes ? "" : "Потрібна книга Сварога «Руни Небесної Кузні».");
      mode("is-temper", "Гартування", "Річ +1…+25: сильніша атака чи захист. Невдача — річ згорає.", () => showTemper());
      dlg.append(grid);
      document.body.append(dlg);
      dlg.showModal();
    }
    // Гартування: ліворуч — горно з річчю, праворуч — шанс, ціна, що зміниться, і речі з інвентаря
    function showTemper() {
      document.querySelector(".temper-dialog")?.remove();
      const { dlg, closeBtn } = noticeDialog("temper-dialog rune-forge-dialog", () => renderAll());
      let pick = null, note = null, asking = false, flash = "";
      const pct = x => `${Math.round(x * 100)}%`;
      const list = () => save.inventory.map((ref, i) => ({ ref, i })).filter(x => RPG.temperInfo(save, x.i));
      const draw = () => {
        const keep = { dlg: dlg.scrollTop, list: dlg.querySelector(".temper-picks")?.scrollTop || 0 };   // прокрутка — лишається на місці
        dlg.innerHTML = "";
        dlg.append(closeBtn("Закрити горно"), el("h3", null, "Гартування"));
        dlg.append(noteP("Гартування посилює основу речі: зброя — атаку й силу магії, броня й щит — захист, прикраси — магічний захист. " +
          "На +4, +8, +12, +16, +20 і +24 вогонь ще й посилює одну випадкову позицію характеристик речі (рядок 1…9): перше влучання в неї — +50% до її основи, друге в ту саму — разом +100%, третє — +200%, четверте — +400%, і далі ця позиція вже не випадає. Та сама характеристика в іншому рядку — окрема позиція. Якщо горно не прийме метал — річ згорить. " +
          "Гартують лише речі з інвентаря."));
        if (note) dlg.append(el("p", "forge-result" + (note.error ? " is-error" : ""), note.text));
        const items = list();
        if (pick && !items.some(x => x.ref === pick)) pick = null;
        const idx = pick ? save.inventory.indexOf(pick) : -1;
        const info = idx >= 0 ? RPG.temperInfo(save, idx) : null;
        const body = el("div", "rf-body temper-body");
        // ліворуч — горно; у центрі — річ і «+N → +N+1»
        const wheel = el("div", "rf-wheel temper-wheel" + (info ? " is-lit" : "") + (flash ? " is-" + flash : ""));
        const center = el("div", "rf-center temper-center");
        if (info) {
          const ic = itemIcon(info.ref, "rf-icon");
          if (ic) center.append(ic);
          center.append(el("span", "temper-badge", info.max ? `+${info.up}` : info.up ? `+${info.up} → +${info.cost.to}` : `→ +${info.cost.to}`));
        } else center.append(el("span", "temper-empty", "Оберіть річ"));
        wheel.append(center);
        body.append(wheel);
        const side = el("div", "rf-side temper-side");
        if (info) {
          side.append(el("strong", "temper-name" + RPG.ui.rarityTextClass(info.ref), RPG.itemFullName(info.ref)));
          if (!info.max) {
            const c = info.cost;
            const risk = c.chance < 0.9;
            side.append(el("p", "forge-odds temper-chance" + (risk ? " is-risk" : " is-sure"),
              `Шанс успіху: ${pct(c.chance)}` + (risk ? ` · річ згорить з шансом ${pct(1 - c.chance)}` : "")));
            const sparks = RPG.craftCountMat(save, "heavenly_spark");
            side.append(el("p", "temper-cost", `Ціна: ${fmtNum(c.gold)} золота (у вас ${fmtNum(save.character.gold)}) · Небесна іскра ×${c.sparks} (є ${fmtNum(sparks)})`));
            // що зміниться
            const now = RPG.itemStats(info.ref), next = RPG.itemStats({ ...info.ref, up: c.to });
            const lines = RPG.temperKeys(info.ref).filter(k => now[k] != null)
              .map(k => `${RPG.STAT_NAMES[k] || k}: ${RPG.ui.fmtStat(k, now[k])} → ${RPG.ui.fmtStat(k, next[k])}`);
            side.append(el("p", "temper-gain", lines.join(" · ") + ` (разом +${Math.round(RPG.temperPct(c.to))}% до основи)`));
            if (RPG.TEMPER_MILESTONES.includes(c.to)) side.append(el("p", "temper-mile", `+${c.to} — віха: одна випадкова позиція характеристик речі отримає бонус (за влучаннями в ту саму позицію разом +50% → +100% → +200% → +400%).`));
            const b = button(asking ? `Так, гартувати (${pct(c.chance)})` : "Гартувати", "wf " + (asking ? "wf-danger" : "wf-button"), async () => {
              if (risk && !asking) {
                asking = true;
                note = { text: `Шанс ${pct(c.chance)}: з шансом ${pct(1 - c.chance)} ${RPG.itemFullName(info.ref)} згорить разом з усім гартуванням. Натисніть ще раз, щоб гартувати.`, error: true };
                draw(); return;
              }
              asking = false;
              const r = RPG.temperItem(save, idx);
              if (!r.ok) { note = { text: r.reason, error: true }; draw(); return; }
              await RPG.saveGame(save);
              if (r.success) {
                flash = "up";
                note = { text: `Метал прийняв вогонь: ${RPG.itemFullName(r.ref)}!` + (r.boost ? ` Віха +${r.up}: ${String(RPG.STAT_NAMES[r.boost] || r.boost).replace(/,\s*%$/, "")}${r.boostPos != null ? `, позиція ${r.boostPos + 1}` : ""} — разом +${r.boostPct}% до основи (влучань ${r.boostN} з ${RPG.TEMPER_MILESTONE_CAP}${r.boostN >= RPG.TEMPER_MILESTONE_CAP ? ", більше не випадає" : ""}).` : "") };
              } else {
                flash = "fail"; pick = null;
                note = { text: `Горно не прийняло метал: ${r.name} — лише попіл.`, error: true };
              }
              draw();
              setTimeout(() => { flash = ""; dlg.querySelector(".temper-wheel")?.classList.remove("is-up", "is-fail"); }, 900);
            });
            b.disabled = !info.can;
            if (!info.can) side.append(el("small", "forge-why", info.reason));
            side.append(b);
            if (asking) side.append(button("Скасувати", "wf wf-link", () => { asking = false; note = null; draw(); }));
          } else side.append(el("p", "forge-odds is-sure", `Річ загартована до +${RPG.TEMPER_MAX} — більше вогонь не дасть.`));
        } else side.append(el("p", "forge-odds", "Натисніть річ нижче, щоб покласти її в горно."));
        side.append(el("p", "rf-list-title", "Речі в інвентарі:"));
        if (!items.length) side.append(el("p", "house-soon", "В інвентарі немає зброї, щитів, броні чи прикрас. Вдягнені речі спершу зніміть."));
        const grid = el("div", "slots rune-forge-picks temper-picks");
        for (const { ref } of items) {
          const cell = button("", slotClass(ref) + " rune-forge-pick" + (ref === pick ? " is-selected" : ""), () => { pick = ref; asking = false; note = null; draw(); });
          fillItemCell(cell, ref);
          cell.title = RPG.itemFullName(ref);
          grid.append(cell);
        }
        side.append(grid);
        body.append(side);
        dlg.append(body);
        RPG.collapseNotes?.(dlg);
        grid.scrollTop = keep.list;
        dlg.scrollTop = keep.dlg;
      };
      document.body.append(dlg);
      draw();
      dlg.showModal();
    }

    function showRuneForge() {
      document.querySelector(".rune-forge-dialog")?.remove();
      const F = RPG.RUNE_FORGE;
      const { dlg, closeBtn } = noticeDialog("rune-forge-dialog", () => renderAll());
      let picked = [], note = null, born = null;   // born — щойно народжена руна (показується в центрі, доки не покладуть нові)
      const left = id => RPG.countItem(save, id) - picked.filter(x => x === id).length;
      const draw = () => {
        const keep = { dlg: dlg.scrollTop, list: dlg.querySelector(".rune-forge-list")?.scrollTop || 0 };   // прокрутка — лишається на місці
        dlg.innerHTML = "";
        const close = closeBtn("Закрити горно");
        dlg.append(close, el("h3", null, "Рунне горно"));
        dlg.append(noteP(`Покладіть у горно ${F.count} будь-яких рун, зламані теж. Вогонь переплавить їх в одну нову — від звичайної до епічної. Якщо всі шість одного виду, нова руна буде того ж виду. Шість однакових рун однієї рідкості дають таку саму руну на рідкість вище. Данина — ${fmtNum(F.fee)} золота (у вас ${fmtNum(save.character.gold)}).`));
        if (note) dlg.append(el("p", "forge-result" + (note.error ? " is-error" : ""), note.text));
        // Ліворуч — горно згори (ui/rune_forge_cold|lit.webp): 6 гнізд по колу, у центрі — що вийде; праворуч — шанси й руни героя
        const body = el("div", "rf-body");
        const wheel = el("div", "rf-wheel" + (picked.length === F.count ? " is-lit" : ""));
        RF_SOCKETS.forEach(([x, y], i) => {
          const id = picked[i];
          const cell = button("", "rf-slot" + (id ? " is-filled " + slotClass(id).replace(/^wf wf-slot/, "") : ""), () => { if (id) { picked.splice(i, 1); note = null; born = null; draw(); } });
          Object.assign(cell.style, { left: x + "%", top: y + "%" });
          if (id) { fillItemCell(cell, id, 1); cell.title = `${RPG.ITEMS[id].name} — натисніть, щоб вийняти`; }
          else { cell.disabled = true; cell.setAttribute("aria-label", `Гніздо ${i + 1} — порожнє`); }
          wheel.append(cell);
        });
        const plan = picked.length ? RPG.runeForgePlan(picked) : null;
        const center = el("div", "rf-center");
        Object.assign(center.style, { left: RF_CENTER[0] + "%", top: RF_CENTER[1] + "%" });
        const showRune = id => {          // конкретна руна в центрі: гарантована (6 однакових) або щойно народжена
          const g = RPG.ITEMS[id].grade;
          center.classList.add("has-rune", "rg-" + g);
          center.append(el("span", "rf-fx"));
          const ic = itemIcon(id, "rf-icon");
          if (ic) center.append(ic);
          center.title = RPG.ITEMS[id].name;
        };
        if (born && !picked.length) showRune(born);
        else if (plan?.mode === "upgrade") showRune(plan.id);
        else if (plan) {                  // випадкова руна — невідомий камінь; для 6 легендарних / 6 зламаних — рамка відомої рідкості
          center.classList.add("is-unknown");
          if (plan.mode === "legendary" || plan.mode === "broken") center.classList.add("rg-" + plan.grade);
          center.append(el("span", "rf-unknown"));
          center.title = "Випадкова руна";
        }
        wheel.append(center);
        const side = el("div", "rf-side");
        body.append(wheel, side);
        dlg.append(body);
        if (plan) {
          const o = plan.odds;
          const k = o.kind ? RPG.RUNE_KIND_NAME[o.kind].toLowerCase() : `будь-яка з ${Object.keys(RPG.RUNES).length}`;
          const gName = g => RPG.RUNE_GRADES[g].prefix.replace(/ руна$/, "").replace(/^Руна$/, "звичайна").toLowerCase();
          // Особливі набори (data/runes.js → runeForgePlan): результат відомий наперед
          const text = plan.mode === "upgrade" ? `Шість однакових — гарантовано: ${RPG.ITEMS[plan.id].name}.`
            : plan.mode === "legendary" ? `Шість легендарних — вийде випадкова легендарна руна · ${k}.`
            : plan.mode === "broken" ? `Шість зламаних — вийде випадкова звичайна руна · ${k}.`
            : (picked.length < F.count ? `Ще ${F.count - picked.length} — і горно готове. ` : "") +
              `Вийде: ${F.out.filter(g => o[g] >= 0.005).map(g => `${gName(g)} ${Math.round(o[g] * 100 * (F.count / picked.length))}%`).join(" · ")} · ${k}`;
          side.append(el("p", "forge-odds" + (plan.mode === "random" ? "" : " is-sure"), text));
        } else side.append(el("p", "forge-odds", `Покладіть у гнізда ${F.count} рун — натискайте руни нижче.`));
        const go = button(`Розпалити горно · ${fmtNum(F.fee)} зол.`, "wf wf-button", async () => {
          const r = RPG.runeForge(save, picked);
          if (!r.ok) { note = { text: r.reason, error: true }; draw(); return; }
          await RPG.saveGame(save);
          picked = [];
          born = r.id;
          note = { text: `З попелу народилася нова руна: ${RPG.ITEMS[r.id].name}! −${fmtNum(r.price)} золота данини.` };
          draw();
        });
        go.disabled = picked.length !== F.count || save.character.gold < F.fee;
        const row = el("div", "row");
        row.append(go);
        if (picked.length) row.append(button("Вийняти все", "wf wf-secondary", () => { picked = []; note = null; draw(); }));
        side.append(row);
        // руни героя (з мішечка для рун або з інвентаря — character.js → runeIds)
        const stacks = RPG.runeIds(save);
        const list = el("div", "rune-forge-list");
        if (!stacks.length) list.append(el("p", "house-soon", save.runePouch ? "У мішечку немає рун." : "В інвентарі немає рун."));
        for (const id of stacks) {
          const n = left(id);
          const b = button("", "wf wf-slot rune-forge-pick" + (n ? "" : " is-empty"), () => {
            if (picked.length >= F.count || left(id) < 1) return;
            picked.push(id); note = null; born = null; draw();
          });
          fillItemCell(b, id, n);
          b.disabled = !n || picked.length >= F.count;
          list.append(b);
        }
        side.append(el("strong", null, "Ваші руни — натисніть, щоб покласти в горно:"), list);
        // опис ховається під «і» одразу (ui.js → collapseNotes), а не пізніше — інакше вікно змінить висоту й прокрутка злетить на початок
        RPG.collapseNotes?.(dlg);
        list.scrollTop = keep.list;
        dlg.scrollTop = keep.dlg;
      };
      document.body.append(dlg);
      draw();
      dlg.showModal();
    }

    // opts.shop — крамниця поза Дубовою Заставою ("svartgard"): лише знаряддя з таким shop у FORGE_TOOLS; без нього — Кузьма (решта знарядь і книга)
    // Кузня, куди ставити куплене: обирається вкладками, якщо кузні є в кількох домах (v0.9.32)
    let toolHouseKey = null;
    function renderToolShop(box, opts = {}) {
      const far = opts.shop || "";
      const forges = RPG.forgeHouses(save);
      if (toolHouseKey && !forges.some(x => x.key === toolHouseKey)) toolHouseKey = null;
      const h = (toolHouseKey && RPG.houseOf(save, toolHouseKey)) || RPG.forgeHouse(save);
      const wrap = el("div", "stack tool-shop");
      wrap.append(el("p", "status shop-gold", `Ваше золото: ${fmtNum(save.character.gold)}`));
      // Книга «Небесна кузня. Настанова» — перша наука коваля (data/books.js)
      if (RPG.FORGE_BOOK && !far) {
        const B = RPG.FORGE_BOOK, has = RPG.hasForgeBook(save);
        const r = el("div", "shop-row tool-row fbook-row");
        const info = el("div", "tool-info");
        info.append(el("strong", null, `Книга «${B.title}»`),
          el("small", null, has ? "Перша наука коваля вже ваша. Перечитувати можна тут і в бібліотеці свого дому."
            : "Перша наука коваля від Сварога, Брокка й Ейтрі. Без неї не викувати й не розібрати жодної речі."));
        r.append(info);
        const btns = el("div", "row fbook-btns");
        if (has) btns.append(el("span", "shop-price tool-have", "✓ ваша"));
        else {
          const b = button(`Купити · ${fmtNum(B.price)} зол.`, "wf wf-button", async () => {
            const res = RPG.buyForgeBook(save);
            if (!res.ok) { showMsg(msg, res.reason, true); return; }
            await RPG.saveGame(save);
            showMsg(msg, `Куплено книгу «${res.name}». −${fmtNum(res.price)} золота. Кузьма радить почати з Прологу.`);
            renderAll();
            showForgeBook(save);
          });
          b.disabled = !RPG.hasCraftAccess(save) || save.character.gold < B.price;
          btns.append(b);
        }
        btns.append(button(has ? "Читати" : "Погортати", "wf wf-secondary", () => showForgeBook(save, has ? "prologue" : "toc")));
        r.append(btns);
        wrap.append(r);
      }
      wrap.append(el("h3", null, far ? "Знаряддя двергів для кузні" : "Знаряддя для кузні"));
      if (forges.length > 1) {                                   // кузні в кількох домах — куди ставити
        const tabs = el("div", "row npc-tabs");
        for (const fh of forges) tabs.append(button(`Кузня «${fh.name}»`, "wf " + (fh.key === h.key ? "wf-button" : "wf-link"),
          () => { toolHouseKey = fh.key; renderPlace(); }));
        wrap.append(tabs);
      }
      // Кузні «Свартгарда» продають усі знаряддя (v0.9.32); Кузьма — усі, крім двергських
      const toolsLeft = Object.entries(RPG.FORGE_TOOLS).filter(([id, t]) => (far ? true : !t.shop) && !h?.forge?.tools?.[id]);
      if (far) {
        if (!h) wrap.append(el("p", "tool-hint", "Спершу збудуйте кузню при своєму домі — тут, у Будинках ремісників, або в Спальному районі Дубової Застави. Дверги доправлять знаряддя туди."));
        else if (!toolsLeft.length) wrap.append(el("p", "tool-hint", `Усі знаряддя вже стоять у кузні «${h.name}».`));
        else wrap.append(el("p", "tool-hint", `Куплене дверги доправлять у кузню дому «${h.name}».`));
      } else {
        if (!h) wrap.append(el("p", "tool-hint", "Спершу збудуйте кузню при своєму домі в Спальному районі — Кузьма поставить знаряддя туди."));
        else if (!toolsLeft.length) wrap.append(el("p", "tool-hint", `Усі знаряддя Кузьми вже стоять у кузні «${h.name}».`));
        else wrap.append(el("p", "tool-hint", `Куплене Кузьма поставить у кузню дому «${h.name}».`));
        wrap.append(el("p", "tool-hint", "Рунне горно двергів, Небесне ковадло й Різець Іггдрасиля продають лише в Кузнях «Свартгарда» (Свартальвгейм)."));
      }
      // уже куплені знаряддя з переліку зникають
      for (const [id, t] of toolsLeft) {
        const r = el("div", "shop-row tool-row");
        const info = el("div", "tool-info");
        info.append(el("strong", null, t.name + (t.need ? " · обов'язкове" : "")),
          el("small", null, t.text + (t.for ? ` Потрібне для: ${t.for}.` : "")));
        r.append(info);
        const b = button(`Купити · ${fmtNum(t.price)} зол.`, "wf wf-button", async () => {
          const res = RPG.buyForgeTool(save, id, h?.key);
          if (!res.ok) { showMsg(msg, res.reason, true); return; }
          await RPG.saveGame(save);
          showMsg(msg, far ? `Куплено: ${res.name}. Дверги доправили в кузню «${res.house}». −${fmtNum(res.price)} золота.`
            : `Куплено: ${res.name}. Кузьма поставив у кузню «${res.house}». −${fmtNum(res.price)} золота.`);
          renderAll();
        });
        b.disabled = !h || save.character.gold < t.price;
        r.append(b);
        wrap.append(r);
      }
      box.append(wrap);
    }

    function renderTradeGuild(box) {
      renderNpcCard(box, "scrooge", { shop: b => scroogeShop(b) });
    }
    // Оцінювач Гордій Скельце (rarity.js → UNID, character.js → identifyItem): після знайомства через Скруджа
    function renderAppraiser(box) {
      if (!RPG.appraiserMet(save)) return;
      renderNpcCard(box, "appraiser", { shop: b => appraiserShop(b), shopLabel: "Оцінка речей" });
    }
    function appraiserShop(box) {
      box.append(el("p", "status shop-gold", `Ваше золото: ${fmtNum(save.character.gold)}`));
      const list = save.inventory.map((ref, i) => [ref, i]).filter(([ref]) => RPG.isUnid(ref));
      if (!list.length) {
        box.append(noteP("Нерозпізнаних речей в інвентарі немає. Речі зі скрині спершу перекладіть в інвентар."));
        return;
      }
      for (const [ref, index] of list) {
        const fee = RPG.identifyFee(ref.id);
        const row = el("div", "shop-row appraise-row");
        const cell = el("span", slotClass(ref, "appraise-cell"));
        fillItemCell(cell, ref, 1);
        const info = el("div", "tool-info");
        info.append(el("strong", "rt-" + RPG.rarityOf(ref), RPG.itemFullName(ref)), el("small", null, `Оцінка: ${fmtNum(fee)} золота.`));
        const b = button(`Розпізнати — ${fmtNum(fee)}`, "wf wf-button", async () => {
          const r = RPG.identifyItem(save, index);
          if (!r.ok) { showMsg(msg, r.reason, true); return; }
          await RPG.saveGame(save);
          showMsg(msg, `Гордій довго крутить річ під скельцем. «${RPG.itemFullName(r.ref)}.» Оцінка — ${fmtNum(r.fee)} золота.`);
          renderAll();
        });
        b.disabled = save.character.gold < fee;
        row.append(cell, info, b);
        box.append(row);
      }
    }
    function scroogeShop(box) {
      box.append(noteP(`Скрудж продає речі 3 виду (з ${RPG.TRADE_MIN_LEVEL} рівня, для зброї — володіння 20) ` +
        `за ${+(RPG.TRADE_PRICE_MULT * RPG.shopPriceMult(save)).toFixed(2)}× від їхньої вартості, а купує будь-що за ${Math.round(RPG.shopBuyRate(save) * 100)}%.`));
      // Провал доручення Скруджа: ціни в усіх крамницях дорожчі, доки не куплено на SCROOGE.penaltyNeed (quests.js)
      if (RPG.shopPriceMult(save) > 1) box.append(el("p", "status", `Скрудж ображений: ціни в усіх крамницях і лавках усіх світів — +${Math.round((RPG.shopPriceMult(save) - 1) * 100)}%, ` +
        `доки ви не придбаєте в торговців Торгової гільдії речей на ${fmtNum(RPG.SCROOGE.penaltyNeed)} золота.`));
      renderShop(box, RPG.tradeStock(), { priceOf: RPG.tradePrice, buy: RPG.buyFromTrade, stock: true });
      G.renderFlaskShop(box, { noGold: true });
    }

    // --- Мерія: Дошка оголошень (найм у групу) ---
    let hallNpc = RPG.isHiringOpen(save) ? "board" : "steward";     // board | steward
    function renderTownHall(box) {
      // Захар доступний завжди (книга «Предки…»); перерозподіл атрибутів — з RPG.STEWARD_MIN_LEVEL рівня
      {
        const tabs = el("div", "row npc-tabs");
        for (const [id, name] of [["board", "Дошка оголошень"], ["steward", "Розпорядник Захар"]]) {
          tabs.append(button(name, "wf " + (hallNpc === id ? "wf-button" : "wf-link"), () => { hallNpc = id; renderPlace(); }));
        }
        box.append(tabs);
      }
      if (hallNpc === "steward") {
        if (npcCtx.member >= RPG.partySize(save)) npcCtx.member = 0;
        if (RPG.partySize(save) > 1) {
          const mt = el("div", "row member-tabs");
          memberTabs(mt, save, npcCtx.member, i => { npcCtx.member = i; npcResult.steward = null; renderPlace(); });
          box.append(mt);
        }
        // Лавка Захара — книга «Кров Іггдрасиля — Боги пантеонів», продається власникам дому (data/books.js → GODS_BOOK)
        renderNpcCard(box, "steward", {
          ...(RPG.GODS_BOOK ? { shop: b => stewardShop(b) } : {}),
          ...(RPG.ordersState ? { panels: [{ id: "orders", label: "Замовлення", render: b => mayorOrders(b) }] } : {})
        });
        return;
      }
      hallBoard(box);
    }
    // Замовлення Мерії (orders.js): зброя й броня за видом і тіром; нагорода — досвід × рідкість, золото як у скупника
    function mayorOrders(box) {
      const old = RPG.rootSave(save).story?.orders, was = `${old?.slot}|${old?.day}`;
      const st = RPG.ordersState(save), O = RPG.ORDERS;
      if (`${st.slot}|${st.day}` !== was) RPG.saveGame(save).catch(e => console.error(e));   // нові замовлення — одразу в сейв (без перекидання перезавантаженням)
      box.append(el("h3", null, "Замовлення Мерії"));   // до заголовка чіпляється (i) з поясненням нижче
      // сталий текст (для перекладу): множники — orders.js → ORDERS.mult, temperPct
      box.append(noteP("Мерія закуповує зброю, щити й броню для варти. Золотом платить, як скупник, а досвідом — щедро, і що рідкісніша річ, " +
        "то більше: звичайна ×1, магічна ×1,25, епічна ×1,5, легендарна ×2; +5% за кожен рівень гартування. " +
        "Зламаних, нерозпізнаних і замкнених речей, прикрас і комплектів професій не беруть. Руни з гнізд вам повернуть."));
      const orders = [...(st.star && !st.star.done ? [{ ...st.star, id: "star" }] : []), ...st.list];
      for (const o of orders) {
        const star = o.id === "star";
        const head = el("div", "order-head");
        const title = el("strong");
        if (star) title.append(el("span", "quest-stars", "★"), " ");
        title.append(RPG.orderName(o));
        head.append(title, el("small", null, `${fmtNum(RPG.orderBaseExp(o.tier))} EXP × рідкість`));
        if (star) head.append(el("small", null, `Рідкість «${RPG.RARITIES[o.rarity].name}» — досвід ×${O.starMult}; вища теж годиться, але без ×${O.starMult}`));
        const wrap = el("div", "stack order" + (star ? " order-star" : ""));
        wrap.append(head);
        const cands = RPG.orderCandidates(save, o.id);
        if (!cands.length) wrap.append(el("small", "order-none", "Підхожих речей в інвентарі немає."));
        for (const c of cands) {
          const r = el("div", "shop-row order-item");
          const icon = itemIcon(c.ref, "order-icon");
          if (icon) r.append(icon);
          const info = el("div", "tool-info");
          const nm = el("strong", null, RPG.itemFullName(c.ref));
          nm.classList.add("rt-" + RPG.rarityOf(c.ref));
          info.append(nm, el("small", null, `+${fmtNum(c.reward.exp)} EXP · +${fmtNum(c.reward.gold)} зол.` + (c.reward.exact ? ` (×${O.starMult})` : "")));
          r.append(info, button("Здати", "wf wf-button", async () => {
            const res = RPG.turnInOrder(save, o.id, c.index);
            if (!res.ok) { showMsg(msg, res.reason, true); return; }
            await RPG.saveGame(save);
            showMsg(msg, `Мерія прийняла «${res.name}» (${RPG.orderName(res.order)}): ${res.expText}, +${fmtNum(res.gold)} золота.` +
              (res.runes.length ? ` Руни з гнізд повернулись: ${res.runes.map(id => RPG.ITEMS[id].name).join(", ")}.` : ""));
            renderAll();
          }));
          wrap.append(r);
        }
        box.append(wrap);
      }
      if (st.star?.done) box.append(el("p", "status", "Зірковий запит на сьогодні виконано — новий буде опівночі."));
      const next = RPG.ordersNextAt(), left = Math.max(0, next - Date.now());
      box.append(el("p", "status", `${st.list.length ? "Нові замовлення" : "Усе здано. Нові замовлення"} — о ${String(new Date(next).getHours()).padStart(2, "0")}:00 ` +
        `(через ${Math.floor(left / 3600000)} год ${Math.floor(left / 60000) % 60} хв).`));
    }
    function stewardShop(box) {
      const B = RPG.GODS_BOOK, has = RPG.hasGodsBook(save), owner = (save.houses || []).length > 0;
      const r = el("div", "shop-row tool-row fbook-row");
      const info = el("div", "tool-info");
      info.append(el("strong", null, `Книга «${B.title}»`), el("small", null, has
        ? "Книга ваша — читати її можна в бібліотеці свого дому."
        : owner ? "Довідник Мерії про богів Ірію, Асгарду й сили темряви. Ляже на полицю бібліотеки у вашому домі."
        : "Мерія продає цей довідник лише власникам дому в Заставі (Спальний район)."));
      r.append(info);
      if (has) r.append(el("span", "shop-price tool-have", "✓ ваша"));
      else {
        const b = button(`Купити · ${fmtNum(B.price)} зол.`, "wf wf-button", async () => {
          const res = RPG.buyGodsBook(save);
          if (!res.ok) { showMsg(msg, res.reason, true); return; }
          await RPG.saveGame(save);
          showMsg(msg, `Куплено книгу «${res.name}». −${fmtNum(res.price)} золота. Вона вже на полиці бібліотеки вашого дому.`);
          renderAll();
        });
        b.disabled = !owner || save.character.gold < B.price;
        r.append(b);
      }
      box.append(r);
    }
    // Дошка оголошень біля Мерії (найм у групу)
    function hallBoard(box) {
      if (!RPG.isHiringOpen(save)) {
        box.append(el("p", "board-closed", "Біля Мерії стоїть Дошка оголошень: авантюристи шукають собі напарників. Та чужинцеві тут ніхто не довіряє — " +
          `спершу доведіть, що на вас можна покластися: особливе завдання «${RPG.EXPLORE.name}» в Артеміди, адміністратора Гільдії авантюристів ` +
          `(з ${RPG.EXPLORE.minLevel} рівня). А поки зазирніть до Розпорядника Захара.`));
        return;
      }
      const size = RPG.partySize(save);
      box.append(noteP("Біля Мерії стоїть Дошка оголошень: авантюристи шукають собі напарників, щоб об'єднатися в групу. " +
        `За кожного нового члена групи Мерія бере внесок. У групі може бути до ${RPG.MAX_PARTY} героїв.`));

      box.append(el("h3", null, `Ваша група: ${size} / ${RPG.MAX_PARTY}`));
      // Гостьова кімната (party.js): хто чекає в домах — для довідки; забирають у тому домі, де залишили
      const waiting = (save.houses || []).filter(h => h.guests?.length).map(h => `«${h.name}» — ${h.guests.map(g => g.character.name).join(", ")}`);
      if (waiting.length) box.append(noteP(`У гостьових кімнатах чекають: ${waiting.join("; ")}. Забрати їх можна в тому домі, де залишили.`));
      RPG.partyMembers(save).forEach((ms, i) => {
        const r = el("div", "shop-row");
        const dead = RPG.isMemberDead(ms);
        const whoEl = el("span", "shop-name");
        whoEl.append(ms.character.name + " ", RPG.ui.classEmblem(ms.character.classId), `, рівень ${ms.character.level}` +
          (i === 0 ? (RPG.heroGender(ms) === "f" ? " · головна героїня" : " · головний герой") : "") +
          (dead ? (RPG.heroGender(ms) === "f" ? " · полегла" : " · полеглий") : ""));
        r.append(whoEl);
        if (i > 0) {
          r.append(button("Відпустити", "wf wf-secondary", async () => {
            if (!confirm(`Відпустити ${ms.character.name}? ${RPG.gw(ms, "Його", "Її")} речі перейдуть у спільний інвентар, внесок не повертається.` +
              " (Щоб піти соло без утрат, напарника можна залишити в гостьовій кімнаті власного дому.)")) return;
            const res = RPG.dismissMember(save, i);
            await RPG.saveGame(save);
            showMsg(msg, res.ok ? `${res.name} покидає групу. ${RPG.gw(ms, "Його", "Її")} речі — в інвентарі.` : res.reason, !res.ok);
            renderAll();
          }));
        }
        box.append(r);
      });

      box.append(el("h3", null, "Дошка оголошень"));
      const cost = RPG.nextHireCost(save);
      if (cost == null) { box.append(el("p", "status", "Група вже повна.")); return; }
      const profOpen = RPG.getClass(save.character.classId).tier > 1;
      box.append(el("p", "status", `Внесок у Мерію за наступного (${size + 1}-го) героя групи: Селянин — ${fmtNum(cost)} золота. ` +
        `Далі — ${RPG.HIRE_COSTS.slice(size).map(fmtNum).join(" → ")} золота.` + (profOpen
        ? ` Герой з професією — дорожче: +${fmtNum(RPG.HIRE_PROF_FEE)} за професію і +${fmtNum(RPG.HIRE_LEVEL_FEE)} за кожен рівень понад ${RPG.HIRE_FREE_LEVELS}-й.` : "")));
      box.append(noteP(`Оголошення змінюються раз на ${RPG.BOARD_HOURS} годин. ` + (profOpen
        ? `Тут шукають групу Селяни 1–${RPG.RECRUIT_PEASANT_MAX} рівня і герої з професією — до вашого рівня (${save.character.level}).`
        : `Поки у вас немає професії, групу тут шукають лише Селяни 1–${RPG.RECRUIT_PEASANT_MAX} рівня. ` +
          "Коли пройдете «Шлях професії», на дошці з'являться й герої з професією — до вашого рівня.")));
      const can = RPG.canHire(save);
      if (!can.ok && !can.gold) box.append(el("p", "status", can.reason));
      const cards = RPG.boardState(save);
      for (const c of cards) {
        const r = el("div", "shop-row board-card");
        const face = el("span", "party-face board-face");
        Object.assign(face.style, RPG.heroSpriteStyle(c.classId, c.gender));
        const cls = c.classId === RPG.DEFAULT_CLASS && c.gender === "f" ? "Селянка" : RPG.getClass(c.classId).name;
        const price = RPG.hireCost(save, c);
        const name = el("span", "shop-name");
        name.append(`«Шукаю групу. ${c.name}, `, RPG.ui.classEmblem(c.classId, cls), `, ${c.level} рівень.»`);
        if (c.gear) name.append(el("small", "board-price rt-" + c.gear, `Спорядження: ${RPG.gearText(c.gear)} свого рівня (зі зброєю).`));
        if (price.prof) name.append(el("small", "board-price", `Внесок: ${fmtNum(price.base)} + ${fmtNum(price.prof)} за професію` +
          (price.levels ? ` + ${fmtNum(price.levels * price.perLevel)} за ${price.levels} рів. понад ${RPG.HIRE_FREE_LEVELS}-й` : "") + "."));
        r.append(face, name);
        const canThis = RPG.canHire(save, c);
        const b = button(`Найняти (${fmtNum(price.total)} зол.)`, "wf wf-button", async () => {
          const res = RPG.hireMember(save, c.name);
          if (!res.ok) { showMsg(msg, res.reason, true); return; }
          await RPG.saveGame(save);
          showMsg(msg, `${c.name} приєднується до групи! Внесок у Мерію: ${fmtNum(res.cost)} золота. ` +
            "Налаштувати спорядження — в Інвентарі, атрибути" + (res.member.character.freePoints ? ` (вільних очок: ${res.member.character.freePoints})` : "") +
            " і навички — на сторінці «Персонаж».");
          renderAll();
        });
        b.disabled = !canThis.ok;
        if (!canThis.ok && canThis.gold) b.title = canThis.reason;
        r.append(b);
        box.append(r);
      }
      if (can.ok && cards.length && cards.every(c => !RPG.canHire(save, c).ok)) box.append(el("p", "status", "Не вистачає золота на жодне з оголошень."));
      else if (!can.ok && can.gold) box.append(el("p", "status", can.reason));
      if (!cards.length) box.append(el("p", "status", "Усіх, хто шукав групу, вже найнято."));
      const next = new Date(RPG.boardNextAt());
      const left = Math.max(0, RPG.boardNextAt() - Date.now());
      box.append(el("p", "status", `Нові оголошення — о ${String(next.getHours()).padStart(2, "0")}:00 ` +
        `(через ${Math.floor(left / 3600000)} год ${Math.floor(left / 60000) % 60} хв).`));
    }

    // --- Свартгард, гільдія авантюристів: друга група (groups.js; етап 6 плану «Тактика і друга група») ---
    // Завдання «Друга дружина» → новий лідер (ім'я, стать, професія тіру 2) за внесок; напарники розпущеної групи, що чекають тут
    let leaderForm = { name: "", gender: "m", classId: "" };
    function renderSecondGroup(b) {
      const S = RPG.SECOND, st = RPG.secondState(save).stage, ST = RPG.SECOND_STAGE;
      if (RPG.hasSecondGroup(save)) {
        const o = RPG.otherGroup(save), now = RPG.activeGroup(save);
        const lead = now === 2 ? save.character : (o.no === 2 ? o.character : null);
        b.append(noteP(`Ви зараз граєте групою ${now}. Інша група — ${RPG.otherWhere(save) || "—"}.` +
          (lead ? ` Лідер групи 2: ${lead.name}, ${RPG.getClass(lead.classId).name}, рів. ${lead.level}.` : "")),
          noteP("Перемкнутися між групами — кнопка «Група 1 / Група 2» вгорі сторінки (поза боєм і данжем). " +
            "Золото, скрині домів, завдання й доручення — спільні; завдання зараховується групі, що його взяла."));
      } else if (st < ST.dungeon) {
        const steps = [["Лист-рекомендація від Артеміди (Дубова Застава, Гільдія авантюристів)", st >= ST.letter],
          ["Зачистити будь-який данж Свартальвгейму", st >= ST.dungeon], [`Внесок гільдії — ${fmtNum(S.fee)} золота й вибір лідера`, false]];
        b.append(noteP(st ? `Завдання «${S.name}»:` : `Другу групу відкриває завдання Радсвіда «${S.name}» — поговоріть з ним.`));
        if (st) {
          const ul = el("ul", "second-steps");
          for (const [t, done] of steps) { const li = el("li", done ? "is-done" : null); li.append(done ? "✓ " : "", el("span", null, t)); ul.append(li); }
          b.append(ul);
        }
      } else renderLeaderForm(b);
      // Напарники розпущеної групи 2, яким не знайшлось місця в гостьових кімнатах
      const wait = RPG.waitingList(save);
      if (wait.length) {
        b.append(el("h4", null, `Чекають у гільдії: ${wait.length}`));
        for (const m of wait) {
          const row = el("div", "shop-row guest-row");
          const info = el("div", "tool-info");
          info.append(el("strong", null, `${m.character.name} · ${RPG.getClass(m.character.classId).name}, рів. ${m.character.level}`));
          const take = button("Забрати", "wf wf-secondary", async () => {
            const r = RPG.takeWaiting(save, m.id);
            if (!r.ok) { showMsg(msg, r.reason, true); return; }
            await RPG.saveGame(save);
            showMsg(msg, `${r.name} — знову в групі.`);
            renderAll();
          });
          row.append(info, take);
          b.append(row);
        }
      }
    }
    function renderLeaderForm(b) {
      const S = RPG.SECOND, classes = RPG.LEADER_CLASSES();
      if (!classes.includes(leaderForm.classId)) leaderForm.classId = classes[0];
      b.append(noteP(`Лідер другої групи — новий герой ${S.leaderLevel} рівня з професією на вибір і спорядженням найманця. ` +
        `Він завжди перший у своїй групі, як ви — у своїй. Внесок гільдії — ${fmtNum(S.fee)} золота.`));
      const form = el("div", "stack leader-form");
      const nameL = el("label", "field", "Ім'я лідера");
      const name = el("input");
      Object.assign(name, { type: "text", maxLength: 20, value: leaderForm.name, placeholder: "Напр. «Ярина»" });
      name.addEventListener("input", () => { leaderForm.name = name.value; });
      nameL.append(name);
      const genders = el("div", "row leader-gender");
      for (const [g, t] of [["m", "Чоловік"], ["f", "Жінка"]]) {
        genders.append(button(t, "wf " + (leaderForm.gender === g ? "wf-button" : "wf-link"), () => { leaderForm.gender = g; renderPlace(); }));
      }
      const clsL = el("label", "field", "Професія");
      const sel = el("select", "alch-select leader-class");
      for (const id of classes) {
        const o = el("option", null, RPG.getClass(id).name);
        o.value = id;
        if (id === leaderForm.classId) o.selected = true;
        sel.append(o);
      }
      sel.addEventListener("change", () => { leaderForm.classId = sel.value; renderPlace(); });
      clsL.append(sel);
      const face = el("span", "party-face leader-face");
      Object.assign(face.style, RPG.heroSpriteStyle(leaderForm.classId, leaderForm.gender));
      const can = RPG.canCreateLeader(save);
      const ok = button(`Прийняти лідера — ${fmtNum(S.fee)} золота`, "wf wf-button", async () => {
        const r = RPG.createLeader(save, { name: leaderForm.name, gender: leaderForm.gender, classId: leaderForm.classId });
        if (!r.ok) { showMsg(msg, r.reason, true); return; }
        leaderForm = { name: "", gender: "m", classId: "" };
        await RPG.saveGame(save);
        RPG.ui.mountGroupSwitch?.(save);                     // кнопка «Група 1 ⇄ 2» у заголовку — одразу
        showMsg(msg, `${r.name} очолює другу групу. Вона чекає тут, у гільдії; перемкнутися — кнопка «Група 1 / Група 2» вгорі.`);
        renderAll();
      });
      ok.disabled = !can.ok;
      form.append(nameL, genders, clsL, face, ok);
      if (!can.ok) form.append(el("p", "status", can.reason));
      b.append(form);
    }

    return { renderCity };
  };
})(window.RPG);
