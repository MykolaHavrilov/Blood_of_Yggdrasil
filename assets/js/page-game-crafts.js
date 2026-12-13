// ============================================================
// page-game-crafts.js — Екран локації: знання ремесла й замовлення ремісникам (логіка — craftknow.js;
// етап 7 плану бойових механік, пункт 17; рішення користувача 2026-12-13).
// Частина page-game.js: RPG.gameParts.crafts(G) повертає
//   drawKnowTree(box, tree, done) — дерево знань коваля («forge», вкладка «Знання» кузні) чи алхіміка («alch», вікно станка);
//     done(text, error) — показати повідомлення й перемалювати вікно;
//   renderCraftOrders(box) — «Замовлення» в картці коваля Кузьми (Гільдія ремісників);
//   renderPotionOrders(box) — «Замовлення» в картці сестри Ївги (Храм).
// ============================================================

(function (RPG) {
  const { el, noteP, button, fmtNum, showMsg, itemIcon } = RPG.ui;
  RPG.gameParts = RPG.gameParts || {};

  RPG.gameParts.crafts = function (G) {
    const { save, msg } = G;
    const renderAll = (...args) => G.renderAll(...args);
    const itemName = id => RPG.ITEMS[id]?.name || id;

    // ---------- Дерево знань ----------
    function drawKnowTree(box, tree, done) {
      const T = RPG.KNOW.trees[tree], k = RPG.knowState(save)[tree];
      const free = RPG.knowFree(save, tree);
      box.append(el("p", "know-head", `${T.name}: вільних очок ${free} · отримано ${k.got} з ${T.max}`));
      box.append(noteP(tree === "forge"
        ? "Очки знань дає перший успішний виріб кожного рецепта (+1) і виконане замовлення коваля Кузьми (+1…+3 за тіром). " +
          "Межа — 60 очок: вистачає на дві гілки з трьох. Вузол гілки діє лише на речі свого виду."
        : "Очки знань дає перша варка кожного рецепта (+1) і виконане замовлення сестри Ївги в Храмі (+1…+3 за тіром). " +
          "Межа — 40 очок: вистачає на дві гілки з трьох."));
      const grid = el("div", "know-tree");
      for (const b of T.branches) {
        const col = el("div", "stack know-branch");
        col.append(el("strong", null, b.name), el("small", "know-spent", `вкладено ${RPG.knowSpent(save, tree, b.id)} з ${RPG.knowBranchMax(b)}`));
        for (const n of b.nodes) {
          const rank = RPG.knowRank(save, tree, b.id, n.id);
          const row = el("div", "know-node" + (rank ? " is-on" : "") + (rank >= n.max ? " is-max" : ""));
          const info = el("div", "know-info");
          info.append(el("span", "know-name", `${n.name} ${rank}/${n.max}`), el("small", null, n.desc));
          const plus = button("+", "wf wf-button attr-plus know-plus", async () => {
            const r = RPG.knowSpend(save, tree, b.id, n.id);
            if (!r.ok) { done(r.reason, true); return; }
            await RPG.saveGame(save);
            done(`«${r.name}» — ранг ${r.rank}.`);
          });
          plus.disabled = free < 1 || rank >= n.max;
          plus.title = `Вкласти очко: ${n.name}`;
          row.append(info, plus);
          col.append(row);
        }
        grid.append(col);
      }
      box.append(grid);
      // Скидання: перше безплатне, далі — рівень героя × 2 000 золота (craftknow.js → knowResetCost)
      const spent = RPG.knowSpent(save, tree), cost = RPG.knowResetCost(save, tree);
      const rb = button(cost.free ? "Скинути знання (перший раз — безплатно)" : `Скинути знання · ${fmtNum(cost.gold)} зол.`, "wf wf-secondary know-reset", async () => {
        const q = cost.free ? "Скинути всі вкладені знання? Перше скидання безплатне, наступні коштуватимуть рівень героя × 2 000 золота."
          : `Скинути всі вкладені знання за ${fmtNum(cost.gold)} золота?`;
        if (!confirm(RPG.t ? RPG.t(q) : q)) return;
        const r = RPG.knowReset(save, tree);
        if (!r.ok) { done(r.reason, true); return; }
        await RPG.saveGame(save);
        done(r.gold ? `Знання скинуто, очки повернулись: ${r.pts}; −${fmtNum(r.gold)} золота.` : `Знання скинуто безплатно, очки повернулись: ${r.pts}.`);
      });
      rb.disabled = !spent || save.character.gold < cost.gold;
      box.append(rb);
    }

    // Коли нові замовлення: те саме речення, що в Замовленнях Мерії (переклад спільний)
    function nextLine(box, list) {
      const next = RPG.craftOrdersNextAt(), left = Math.max(0, next - Date.now());
      box.append(el("p", "status", `${list.length ? "Нові замовлення" : "Усе здано. Нові замовлення"} — о ${String(new Date(next).getHours()).padStart(2, "0")}:00 ` +
        `(через ${Math.floor(left / 3600000)} год ${Math.floor(left / 60000) % 60} хв).`));
    }
    const upsText = (r, label) => (r.levelUps?.length ? ` ${label} ${r.levelUps.at(-1)}!` : "");

    // Нові замовлення (нове 6-годинне вікно) — одразу в сейв, щоб перезавантаження сторінки їх не перекидало
    function savedOrders(key, get) {
      const was = RPG.rootSave(save).story?.[key]?.slot;
      const st = get(save);
      if (st.slot !== was) RPG.saveGame(save).catch(e => console.error(e));
      return st;
    }

    // ---------- Замовлення коваля Кузьми ----------
    function renderCraftOrders(box) {
      const st = savedOrders("craftOrders", RPG.craftOrdersState);
      box.append(el("h3", null, "Замовлення Гільдії ремісників"));
      box.append(noteP("Кузьма роздає ковалям замовлення міста й купців. Приймає лише речі, викувані вашими руками, — не зламані, не замкнені " +
        "й не нижчої рідкості, ніж замовлено. Платить, як гільдія бере за кування, і що рідкісніша річ, то більше: звичайна ×1, магічна ×1,25, " +
        "епічна ×1,5, легендарна ×2; +5% за кожен рівень гартування. Ще — очки знань коваля (+1…+3 за тіром) і досвід майстерності. Руни з гнізд вам повернуть."));
      if (!RPG.hasCraftAccess(save)) box.append(el("p", "status", "Кувати на замовлення можна, коли головний герой має професію."));
      for (const o of st.list) {
        const wrap = el("div", "stack order");
        const head = el("div", "order-head");
        head.append(el("strong", null, RPG.craftOrderName(o)),
          el("small", null, `Рідкість — від «${RPG.RARITIES[o.rarity].name}» · ${fmtNum(RPG.guildFee(o.tier, RPG.recipeGroupOf(o.item)))} зол. × рідкість · знання +${RPG.KNOW.orderPts(o.tier)}`));
        wrap.append(head);
        if (o.mat) {
          const r = el("div", "shop-row order-item order-mat");
          const icon = itemIcon({ id: o.mat.id, qty: o.mat.qty }, "order-icon");
          if (icon) r.append(icon);
          const info = el("div", "tool-info");
          info.append(el("strong", null, `Матеріал замовника: ${itemName(o.mat.id)} ×${o.mat.qty}`),
            el("small", null, o.mat.taken ? "Забрано." : "Замовник дає його для цієї речі — забрати можна один раз."));
          r.append(info);
          if (!o.mat.taken) r.append(button("Забрати", "wf wf-secondary", async () => {
            const res = RPG.takeOrderMat(save, o.id);
            if (!res.ok) { showMsg(msg, res.reason, true); return; }
            await RPG.saveGame(save);
            showMsg(msg, `У інвентар: ${itemName(res.id)} ×${res.qty}.`);
            renderAll();
          }));
          wrap.append(r);
        }
        const cands = RPG.craftOrderCandidates(save, o.id);
        if (!cands.length) wrap.append(el("small", "order-none", "Підхожих викуваних речей в інвентарі немає."));
        for (const c of cands) {
          const r = el("div", "shop-row order-item");
          const icon = itemIcon(c.ref, "order-icon");
          if (icon) r.append(icon);
          const info = el("div", "tool-info");
          const nm = el("strong", null, RPG.itemFullName(c.ref));
          nm.classList.add("rt-" + RPG.rarityOf(c.ref));
          info.append(nm, el("small", null, `+${fmtNum(c.reward.gold)} зол. · знання +${c.reward.know} · +${fmtNum(c.reward.exp)} досвіду майстерності`));
          r.append(info, button("Здати", "wf wf-button", async () => {
            const res = RPG.turnInCraftOrder(save, o.id, c.index);
            if (!res.ok) { showMsg(msg, res.reason, true); return; }
            await RPG.saveGame(save);
            showMsg(msg, `Кузьма прийняв «${res.name}»: +${fmtNum(res.gold)} золота, +${fmtNum(res.exp)} досвіду майстерності` +
              (res.know ? `, знання коваля +${res.know}.` : ". Знання коваля — уже найбільше.") + upsText(res, "Майстерність") +
              (res.runes.length ? ` Руни з гнізд повернулись: ${res.runes.map(itemName).join(", ")}.` : ""));
            renderAll();
          }));
          wrap.append(r);
        }
        box.append(wrap);
      }
      nextLine(box, st.list);
    }

    // ---------- Замовлення сестри Ївги ----------
    function renderPotionOrders(box) {
      const st = savedOrders("potionOrders", RPG.potionOrdersState);
      box.append(el("h3", null, "Замовлення Храму"));
      box.append(noteP(`Храм лікує поранених і запасає зілля для варти. Сестра Ївга замовляє зілля від ${RPG.POTION_MIN_TIER}-го тіру (менші продає шинкар): ` +
        "годиться будь-яке зілля потрібного тіру з інвентаря. Платить, як крамниця, і дає очки знань алхіміка (+1…+3 за тіром) та досвід Алхімії, як за варку."));
      if (!st.list.length && st.slot == null) {
        box.append(el("p", "status", `Замовлення будуть, щойно ваша Алхімія відкриє зілля ${RPG.POTION_MIN_TIER}-го тіру (${RPG.ALCH_TIER_LEVEL[RPG.POTION_MIN_TIER]} рівень).`));
        return;
      }
      for (const o of st.list) {
        const rw = RPG.potionOrderReward(o), have = RPG.countItem(save, o.potion);
        const r = el("div", "shop-row order-item");
        const icon = itemIcon({ id: o.potion, qty: o.qty }, "order-icon");
        if (icon) r.append(icon);
        const info = el("div", "tool-info");
        info.append(el("strong", null, `${itemName(o.potion)} ×${o.qty}`),
          el("small", null, `Тір ${o.tier} · +${fmtNum(rw.gold)} зол. · знання +${rw.know} · +${fmtNum(rw.exp)} досвіду Алхімії · в інвентарі ${fmtNum(have)}`));
        const b = button(`Здати ×${o.qty}`, "wf wf-button", async () => {
          const res = RPG.turnInPotionOrder(save, o.id);
          if (!res.ok) { showMsg(msg, res.reason, true); return; }
          await RPG.saveGame(save);
          showMsg(msg, `Сестра Ївга прийняла ${itemName(res.order.potion)} ×${res.order.qty}: +${fmtNum(res.gold)} золота, +${fmtNum(res.exp)} досвіду Алхімії` +
            (res.know ? `, знання алхіміка +${res.know}.` : ". Знання алхіміка — уже найбільше.") + upsText(res, "Алхімія"));
          renderAll();
        });
        b.disabled = have < o.qty;
        r.append(info, b);
        box.append(r);
      }
      nextLine(box, st.list);
    }

    return { drawKnowTree, renderCraftOrders, renderPotionOrders };
  };
})(window.RPG);
