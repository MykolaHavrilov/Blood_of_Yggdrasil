// ============================================================
// page-game-places.js — Екран локації: брама Темного лісу, Корінь Іггдрасиля, вхід у Заставу, Храм, двір Відреченого, розмови з NPC, Шинок.
// Частина page-game.js: RPG.gameParts.places(G) викликається з pageGame() і повертає те, що потрібне іншим частинам.
// G — спільне екрана локації: save, msg, place, locData і функції з page-game.js та інших частин
// (G.renderAll, G.renderPlace, G.renderShop…); G.fighting — чи показується бій. Спільні помічники — RPG.ui (game-common.js).
// ============================================================

(function (RPG) {
  const { $, el, noteP, link, button, fmtNum, showMsg, journalReward, showChronicle, showFieldLoot, noticeDialog } = RPG.ui;
  RPG.gameParts = RPG.gameParts || {};

  RPG.gameParts.places = function (G) {
    const { save, place, locData, msg } = G;
    // Функції з page-game.js та інших частин — через G (частини підключаються по черзі, тому не напряму)
    const renderAll = (...args) => G.renderAll(...args);
    const renderShop = (...args) => G.renderShop(...args);
    const renderPlace = (...args) => G.renderPlace(...args);

    // Темний ліс: зворотний бік Центральної брами
    function renderDarkGate() {
      place.append(noteP(locData.description));
      place.append(noteP("Тут не б'ються. Звідси — дороги до всіх місць Темного лісу (Мапа). Щоб повернутися в Дубову Заставу, гукніть капітана варти."));
      renderNpcCard(place, "captain");
      const row = el("div", "row");
      row.append(link("Мапа Темного лісу", "maps.html"));
      place.append(row);
    }

    // ---------- Корінь Іггдрасиля: миттєвий перехід між світами (data/enemies.js → LOCATIONS[…].portal) ----------
    // Портал видно, лише якщо в місце призначення вже можна зайти (canEnterLocation): у Серці Темного лісу —
    // після першої перемоги над Володарем, в Альвгеймі — завжди (шлях назад).
    function portalOpen(pt) {
      return !!pt && RPG.canEnterLocation(pt.to, save.character.level, save).ok;
    }
    async function usePortal(pt) {
      if (G.fighting) return;
      if (RPG.isTraveling(save)) { showMsg(msg, "Ви в дорозі — дочекайтеся прибуття.", true); return; }
      if (RPG.activeDungeon(save)) { showMsg(msg, "Спершу пройдіть або покиньте данж.", true); return; }
      const can = RPG.canEnterLocation(pt.to, save.character.level, save);
      if (!can.ok) { showMsg(msg, can.reason, true); return; }
      if (save.fieldLoot) await showFieldLoot(save);         // здобич поля бою — перед переходом
      delete save.travel;
      delete save.formationAt;
      save.location.map = pt.to;
      if (pt.district) save.location.district = pt.district;   // портал у місто — одразу в його район
      await RPG.saveGame(save);
      location.href = "game.html";
    }
    function portalCard(pt) {
      const card = el("div", "panel stack explore-card portal-card");
      card.append(el("h3", null, pt.title), noteP(pt.text));
      const row = el("div", "row");
      row.append(button(pt.button, "wf wf-button", () => usePortal(pt)));
      card.append(row);
      return card;
    }
    // Миттєві переходи з особливих доручень (commissions.js → commJumps): Біфрест, коріння Іггдрасиля
    function renderJumps(box) {
      const jumps = RPG.commJumps?.(save, save.location.map) || [];
      if (!jumps.length) return;
      const card = el("div", "panel stack explore-card portal-card");
      card.append(el("h3", null, "Швидкі шляхи"), noteP("Відкриті особливими дорученнями: перехід миттєвий."));
      const row = el("div", "row");
      for (const j of jumps) row.append(button(j.title, "wf wf-button", async () => {
        if (G.fighting) return;
        if (RPG.isTraveling(save)) { showMsg(msg, "Ви в дорозі — дочекайтеся прибуття.", true); return; }
        if (RPG.activeDungeon(save)) { showMsg(msg, "Спершу пройдіть або покиньте данж.", true); return; }
        if (save.fieldLoot) await showFieldLoot(save);
        delete save.travel;
        delete save.formationAt;
        if (j.to === "city") RPG.enterCity(save, j.district || "south");
        else save.location.map = j.to;
        await RPG.saveGame(save);
        location.href = "game.html";
      }));
      card.append(row);
      box.append(card);
    }
    // Загорнутий молот (commissions.js → HAMMER): повернути власникові на Кінці Біфросту
    function renderHammer(box) {
      if (!RPG.hammerHere?.(save)) return;
      const card = el("div", "panel stack explore-card portal-card");
      card.append(el("h3", null, "Загорнутий молот"),
        noteP("Молот у вашій торбі тремтить і рветься в небо. Розгорніть полотно — і він повернеться до власника. Що попросите в дарунок?"));
      const row = el("div", "row");
      const give = kind => async () => {
        const r = RPG.hammerReturn(save, kind);
        if (!r.ok) { showMsg(msg, r.reason, true); return; }
        await RPG.saveGame(save);
        RPG.ui.showNotice("Мйольнір повернувся", [r.text]);
        renderAll();
      };
      row.append(button("Легендарну річ", "wf wf-button", give("item")), button("Креслення тіру 7", "wf wf-button", give("bp")));
      card.append(row);
      box.append(card);
    }
    // Мирна локація-портал (Корінь Іггдрасиля в Альвгеймі)
    function renderPortalPlace() {
      place.append(noteP(locData.description));
      place.append(noteP("Тут не б'ються. Звідси — стежка до всіх місць світу (Мапа)."));
      if (portalOpen(locData.portal)) place.append(portalCard(locData.portal));
      renderHammer(place);
      renderJumps(place);
      const row = el("div", "row");
      row.append(link(`Мапа: ${RPG.MAP_REGIONS[locData.region]?.name || "світ"}`, "maps.html"));
      place.append(row);
    }

    // Стартова мапа: Південні ворота Дубової Застави
    function renderCityGate() {
      if (locData.city && locData.city !== "city") {            // брама іншого міста (Свартгард)
        place.append(noteP(locData.description), noteP("Тут не б'ються. За брамою — Свартгард, підземне місто свартальвів і двергів."));
        const row = el("div", "row");
        row.append(button("Увійти у Свартгард", "wf wf-button", async () => {
          RPG.enterCity(save, locData.district, locData.city);
          await RPG.saveGame(save);
          location.reload();
        }), link(`Мапа: ${RPG.MAP_REGIONS[locData.region]?.name || "світ"}`, "maps.html"));
        place.append(row);
        return;
      }
      place.append(noteP("Тут не б'ються. Крізь ворота — Південний район Дубової Застави з Гільдією авантюристів."));
      renderJumps(place);                                   // Біфрест (commissions.js)
      const row = el("div", "row");
      row.append(button("Увійти в Дубову Заставу", "wf wf-button", async () => {
        RPG.enterCity(save, "south");
        await RPG.saveGame(save);
        location.reload();
      }), link("Мапа", "maps.html"));
      place.append(row);
    }

    function renderTemple() {
      if (locData.svart) { renderSvartTemple(); return; }
      place.append(noteP(
        `Сюди повертаються загиблі. Відроджені мають ${Math.round(RPG.RESPAWN_HP_PCT * 100)}% здоров'я та 0% мани — ` +
        "відновіться зіллям або вирушайте відпочити в Домівку."));
      // «Замовлення» сестри Ївги — зілля від 3-го тіру (craftknow.js, page-game-crafts.js)
      renderNpcCard(place, "nun", RPG.potionOrdersState ? { panels: [{ id: "orders", label: "Замовлення", render: b => G.renderPotionOrders(b) }] } : {});
      G.renderAlchemyRow(place, "temple");       // Алхімічний станок Храму — свій казан (alchemy.js)
      const sh = RPG.shamanState(save).stage;
      if (sh >= 1 && sh <= 4) renderRenouncer(place);
      if (RPG.velesState(save).stage >= 4) renderCourtyard(place);
      renderAltar(place);
      renderRespawnMark(place);
      const row = el("div", "row");
      row.append(link("Мапа", "maps.html"));
      place.append(row);
    }

    // --- Мітка відродження (character.js → setRespawn): одна на гру, ставлять у будь-якому Храмі ---
    function renderRespawnMark(box) {
      if (!RPG.svartTempleBuilt(save) && RPG.respawnAt(save) === "temple") return;   // поки Храм один — мітка не потрібна
      const card = el("div", "stack explore-card respawn-card");
      card.append(el("h3", null, "Мітка відродження"));
      const here = RPG.respawnAt(save) === save.location.map;
      card.append(noteP(`Якщо вся група загине, вона відродиться там, де мітка. Зараз мітка: ${RPG.respawnPlace(save).name}.`));
      if (here) card.append(el("p", "status", "Мітка стоїть у цьому Храмі."));
      else card.append(button("Поставити мітку тут", "wf wf-button", async () => {
        const r = RPG.setRespawn(save);
        if (!r.ok) { showMsg(msg, r.reason, true); return; }
        await RPG.saveGame(save);
        showMsg(msg, `Мітку відродження перенесено: ${r.name}.`);
        renderAll();
      }));
      box.append(card);
    }

    // --- Храм під горою (Свартгард): відродження, мітка, молитва за полеглих; пожертви й бафи — згодом ---
    function renderSvartTemple() {
      place.append(noteP(
        `Сюди повертаються загиблі, якщо мітка відродження стоїть тут. Відроджені мають ${Math.round(RPG.RESPAWN_HP_PCT * 100)}% здоров'я та 0% мани.`));
      const pr = el("div", "stack explore-card");
      pr.append(el("h3", null, "Вогонь під горою"));
      pr.append(noteP("Біля вогню можна помолитися за полеглих побратимів — він підніме їх так само, як молитва в Храмі Дубової Застави."));
      pr.append(button("Помолитися за полеглих", "wf wf-button", async () => {
        const r = RPG.pray(save);
        if (!r.ok) { showMsg(msg, r.reason, true); return; }
        await RPG.saveGame(save);
        showMsg(msg, r.revived.length ? `Вогонь спалахує вище склепіння. Відроджено: ${r.revived.join(", ")}.` : "У вашій групі немає полеглих.");
        renderAll();
      }));
      place.append(pr);
      renderRespawnMark(place);
      place.append(noteP("Пожертви Храму й благословення — згодом: Двалін ще добудовує скарбницю."));
      const row = el("div", "row");
      row.append(button("Вийти: Будинки ремісників", "wf wf-secondary", async () => {
        RPG.enterCity(save, RPG.SVART_TEMPLE.district, RPG.SVART_TEMPLE.city);
        await RPG.saveGame(save);
        location.href = "game.html";
      }), link("Мапа", "maps.html"));
      place.append(row);
    }

    // --- Вівтар Перуна: сховок для Жарин Небесного горна (character.js → EMBER, altarPut / altarTake / altarBuySlot) ---
    // Показується, щойно герой мав справу з жаринами (є в інвентарі чи на вівтарі, або вже перемагав Темну душу).
    const leftText = ms => {
      const h = Math.max(0, Math.floor(ms / 3600000)), d = Math.floor(h / 24);
      return d ? `${d} д ${h % 24} год` : h ? `${h} год` : `${Math.max(1, Math.ceil(ms / 60000))} хв`;
    };
    function renderAltar(box) {
      RPG.tickEmbers(save);
      const a = RPG.altarOf(save), inv = RPG.countItem(save, RPG.EMBER.id);
      if (!inv && !a.embers.length && !save.darkSouls?.kills) return;
      const card = el("div", "stack explore-card altar-card");
      card.append(el("h3", null, "Вівтар Перуна"));
      card.append(noteP("На вівтарі, у світлі Перунового вогню, Жарини Небесного горна не гаснуть: їхній відлік стоїть, доки ви їх не заберете. " +
        "Забрана жарина згасне через стільки, скільки їй лишалось."));
      card.append(el("p", "altar-count", `На вівтарі: ${a.embers.length}/${a.slots} місць` +
        (a.embers.length ? ` — кожній лишається: ${[...a.embers].sort((x, y) => y - x).map(leftText).join(", ")}` : "") + "."));
      const next = RPG.emberNextOut(save);
      card.append(el("p", "altar-count", inv ? `В інвентарі: ${inv} — найстарша згасне через ${leftText(next)}.` : "В інвентарі жарин немає."));
      const act = async (fn, okText) => {
        const r = fn();
        if (!r.ok) { showMsg(msg, r.reason, true); return; }
        await RPG.saveGame(save);
        showMsg(msg, okText(r));
        renderAll();
      };
      const row = el("div", "row");
      const free = a.slots - a.embers.length;
      const b1 = button("Покласти одну", "wf wf-button", () => act(() => RPG.altarPut(save, 1), () => "Жарина лягла на вівтар — її відлік зупинився."));
      const b2 = button("Покласти всі", "wf wf-button", () => act(() => RPG.altarPut(save, inv), r => `На вівтар покладено жарин: ${r.n}.`));
      b1.disabled = b2.disabled = !inv || free < 1;
      const b3 = button("Забрати одну", "wf wf-secondary", () => act(() => RPG.altarTake(save, 1), () => "Жарину забрано — відлік пішов далі."));
      const b4 = button("Забрати всі", "wf wf-secondary", () => act(() => RPG.altarTake(save, a.embers.length), r => `З вівтаря забрано жарин: ${r.n}.`));
      b3.disabled = b4.disabled = !a.embers.length;
      row.append(b1, b2, b3, b4);
      card.append(row);
      const price = RPG.altarSlotPrice(save);
      if (price != null) {
        const buy = button(`Пожертва Храму: ще одне місце · ${fmtNum(price)} зол.`, "wf wf-link", () =>
          act(() => RPG.altarBuySlot(save), r => `Сестра Ївга дякує за пожертву. Тепер на вівтарі ${r.slots} місць (−${fmtNum(r.price)} золота).`));
        buy.disabled = save.character.gold < price;
        card.append(buy);
      } else card.append(el("p", "altar-count", `На вівтарі вже найбільше місць — ${RPG.EMBER.altarMax}.`));
      box.append(card);
    }

    // --- Внутрішній двір Храму: статуя Велеса й джерело (квест «Долоні Велеса») ---
    let springWaking = false;      // сферу щойно поклали — 5 секунд «нічого не відбувається»
    // --- Відречений у тіні за вівтарем (секретний квест «Шлях відреченого» → Шаман потойбіччя) ---
    function renderRenouncer(box) {
      const card = el("div", "stack npc-card");
      card.append(RPG.ui.npcHead("npc_renouncer", "Відречений", "", RPG.ui.npcMarkButton(save, "shaman")));
      const row = el("div", "row npc-actions");
      row.append(button("Поговорити з Відреченим", "wf wf-button npc-talk-btn", () => {
        document.querySelector(".npc-window")?.remove();
        const { dlg, closeBtn } = noticeDialog("npc-window", () => renderAll());
        const body = el("div", "npc-dialog");
        dlg.append(closeBtn("Закрити розмову"), body);
        renouncerTalk(body, () => dlg.close());
        document.body.append(dlg);
        dlg.showModal();
      }));
      card.append(row);
      box.append(card);
    }
    // Розмова з Відреченим (у вікні); done — закрити вікно після дії (екран перемалюється)
    function renouncerTalk(card, done) {
      const renderAll = done;
      // відмова — у самому вікні (повідомлення внизу екрана сховане під ним); успіх — як завжди, після закриття вікна
      const showMsg = (m, text, error) => {
        if (!error) { RPG.ui.showMsg(m, text); return; }
        card.querySelector(".npc-result")?.remove();
        card.insertBefore(el("p", "npc-result is-error", text), card.children[1] || null);
      };
      const S = RPG.SHAMAN;
      const info = RPG.shamanInfo(save);
      card.append(RPG.ui.npcHead("npc_renouncer", "Відречений"));
      card.append(el("p", null, "У тіні за вівтарем, де не дістає світло свічок, стоїть чоловік у запиленому плащі. " +
        "Темні візерунки на його шкірі ледь помітно ворушаться, коли він говорить."));
      const act = (label, fn) => card.append(button(label, "wf wf-button", fn));
      const levelTxt = lv => lv?.length ? ` Новий рівень: ${lv[lv.length - 1]}!` : "";
      if (info.stage === 1) {
        card.append(el("p", null, "«Нас було багато — тих, хто відмовився від шляхів, які давали боги. Ми думали, що вільні. " +
          "А потім прийшла Хелла, і мертві встали з могил. Я пішов до коренів, до Велеса, щоб навчитися їх упокоювати. " +
          "Навчився. Але магія мертвих лишає тавро: відтоді мої руки не лікують — лише зв'язують кров'ю і палять зеленим вогнем.»"));
        card.append(el("p", null, "«Візьми мій знак — з ним варта Північної брами пропустить тебе одразу, без доручень капітана. " +
          `А знак — лише початок: ${S.total} доручень у Темному лісі. Упокоїти мертвих, зібрати з них те, що тримає їх по цей бік, ` +
          "принести руди й дерева на обряди. Хто пройде все — того мертві почують, як чують мене.»"));
        act("Прийняти Знак відреченого", async () => {
          const r = RPG.shamanAdvance(save);
          if (!r.ok) { showMsg(msg, r.reason, true); return; }
          await RPG.saveGame(save);
          const next = RPG.shamanInfo(save);
          showMsg(msg, `Відречений торкається вашого чола холодними пальцями — шкірою пробігає дрож. Отримано: Знак відреченого. ` +
            `Доручення 1 з ${S.total}: ${next.def.title} (Темний ліс, за Північною брамою).`);
          renderAll();
        });
      } else if (info.task) {
        card.append(el("p", null, `Доручення ${info.index} з ${info.total}: ${info.def.title}`));
        card.append(el("p", "note", info.def.text));
        card.append(el("div", info.complete ? "rt-magic" : null, `${info.def.label}: ${fmtNum(info.have)} / ${fmtNum(info.need)}`));
        card.append(el("p", "status", "Нагорода: досвід (скільки — дізнаєтесь при здачі)"));
        const b = button(info.task.kind === "kill" ? "Розповісти Відреченому" : "Віддати Відреченому", "wf wf-button", async () => {
          const r = RPG.shamanAdvance(save);
          if (!r.ok) { showMsg(msg, r.reason, true); return; }
          await RPG.saveGame(save);
          const next = RPG.shamanInfo(save);
          const got = r.exp > 0 ? ` Нагорода: ${fmtNum(r.exp)} EXP.${levelTxt(r.levelUps)}` : "";
          showMsg(msg, r.stage === 4
            ? `«Тепер ти знаєш ціну. Коли будеш готовий — приходь до обряду. Назад дороги не буде.»${got}`
            : `Відречений повільно киває. «Ти чув, як вони видихають, коли відпускаєш? Це і є наша робота.»${got} ` +
              `Доручення ${next.index} з ${next.total}: ${next.def.title}.`);
          renderAll();
        });
        b.disabled = !info.complete;
        card.append(b);
      } else if (info.stage === 4) {
        card.append(el("p", null, "«Тавро мертвих не змити. Ти більше ніколи не зможеш лікувати — ні себе, ні інших. Зате мертві " +
          "слухатимуть тебе: кров зв'язуватиме ворогів, зелене полум'я роз'їдатиме їхній захист, прощені предки відводитимуть чужі " +
          "закляття, а кожна твоя рана робитиме тебе міцнішим.»"));
        const c = RPG.getClass(S.classId);
        const p = el("p", null);
        p.append(el("strong", null, c.name), RPG.roleTags(S.classId), " — меч і сфера або малий кинджал. Атака й Сила магії — від Інтелекту (і трохи від Спритності).");
        card.append(p);
        const carry = RPG.getClass(save.character.classId).carryLevel;
        if (carry && save.character.level > carry) card.append(el("p", "note", "У професію перейде лише здобуте Селянином до 15 рівня: сталі атрибути й очки атрибутів за вищі рівні буде знято."));
        act("Прийняти тавро мертвих (назавжди)", async () => {
          if (!confirm(`Стати «${c.name}»? Інші професії стануть недоступні назавжди.`)) return;
          const r = RPG.shamanRite(save);
          if (!r.ok) { showMsg(msg, r.reason, true); return; }
          await RPG.saveGame(save);
          showMsg(msg, `Темні візерунки повзуть вашими руками, і на мить ви чуєте сотні голосів — а тоді тиша. ` +
            `Ваша нова професія — ${c.name}! ` +
            "Рівень професії почався з 1; від Селянина лишилося здобуте до 15 рівня. Навички шамана — у Тренера гільдії." +
            (r.change?.pointsLost ? ` Очки атрибутів за рівні Селянина понад 15-й знято: ${fmtNum(r.change.pointsLost)}.` : "") +
            (r.change?.removed?.length ? " Річ, якою шаман не користується, знято в інвентар." : ""));
          renderAll();
        });
      }
    }

    function renderCourtyard(box) {
      const V = RPG.VELES;
      const st = RPG.velesState(save);
      const card = el("div", "stack explore-card");
      card.append(el("h3", null, "Внутрішній двір Храму"));
      if (springWaking) {
        card.append(el("p", null, "Ви кладете сферу на долоні статуї. Камінь лягає в ромбовидний виступ, мов там і був…"));
        card.append(el("p", "rt-magic", "Нічого не відбувається."));
      } else if (st.stage < 5) {
        card.append(el("p", null, "Посеред двору — висохлий кам'яний фонтан. Над ним — статуя Велеса, що береже мудрість поколінь, " +
          "з глечиком біля ніг. На розкритих долонях статуї — невеликий виступ у формі ромба."));
        const put = button("Покласти сферу на долоні статуї", "wf wf-button", async () => {
          const r = RPG.velesPlaceOrb(save);
          if (!r.ok) { showMsg(msg, r.reason, true); return; }
          await RPG.saveGame(save);
          springWaking = true;
          npcNode.nun = "start"; npcResult.nun = null;     // Ївга мовчить, поки джерело прокидається
          renderAll();
          setTimeout(() => {
            springWaking = false;
            showMsg(msg, "Раптом з глечика біля ніг статуї починає сочитися блакитна вода. Вона тече все швидше, дзюрчить по каменю — " +
              "і висохлий фонтан наповнюється сяйливою блакиттю. Джерело Велеса прокинулося!");
            if (RPG.audio?.jingle) RPG.audio.jingle("levelup");
            renderAll();
          }, V.waitMs);
        });
        put.disabled = RPG.countItem(save, "orb_veles") < 1;
        card.append(put);
      } else {
        card.append(el("p", null, "Над фонтаном височіє статуя Велеса зі сферою на долонях. З глечика біля його ніг тече блакитна вода, " +
          "і чаша фонтана повна до країв. Це чарівне джерело: хто нап'ється — тому кожен бій дає втричі більше досвіду " +
          `(+${V.expBonusPct}% до досвіду групи) протягом ${V.durationMs / 60000} хвилин. Потім вода годину набирає силу знову.`));
        const left = RPG.springLeft(save);
        const wait = RPG.springCooldown(save);
        if (left) card.append(el("p", "rt-magic", `Сила джерела ще з вами — близько ${Math.ceil(left / 60000)} хв. ` +
          `Після цього вода набиратиме силу ще ${RPG.VELES.cooldownMs / 60000} хв.`));
        else if (wait) card.append(el("p", "rt-magic", `Вода в чаші ще не набрала сили — пити знову можна буде за ${Math.ceil(wait / 60000)} хв.`));
        const drink = button("Випити з джерела", "wf wf-button", async () => {
          const r = RPG.drinkSpring(save);
          if (!r.ok) { showMsg(msg, r.reason, true); return; }
          journalReward(save, "Джерело Велеса", `Група напилася з чарівного джерела: +${V.expBonusPct}% досвіду за бої на ${r.minutes} хвилин.`);
          await RPG.saveGame(save);
          showMsg(msg, `Вода холодна й солодка, як весняний дощ. Уся група відчуває, як світ стає яснішим: +${V.expBonusPct}% досвіду ` +
            `за бої на ${r.minutes} хвилин.`);
          renderAll();
        });
        drink.disabled = !!wait;
        card.append(drink);
      }
      box.append(card);
    }

    // ---------- Розмови з NPC (data/npcs.js) ----------
    const npcNode = {};      // на якому вузлі розмова з кожним NPC
    const npcResult = {};    // відповідь на останню дію (молитва, оплата…)
    const npcCtx = { member: 0 };

    const NPC_ACTIONS = {
      // Ульф Сто Клинків: вікно вибору гілки другої професії (prof2.js → p2Exchange); розмова чекає вибору або закриття вікна
      prof2_choose() {
        const v = RPG.p2UlfView(save, npcCtx);
        if (v.kind !== "ready") return { text: "«Стіл порожній. Нема про що говорити».", error: true };
        return new Promise(resolve => showBranchChoice(v.c.index, resolve));
      },
      async pray() {
        const r = RPG.pray(save);
        if (!r.ok) return { text: r.reason, error: true };
        await RPG.saveGame(save);
        return { text: r.revived.length
          ? `Сестра Ївга довго молиться над полеглими. Відроджено: ${r.revived.join(", ")}.`
          : "«У твоїй групі немає полеглих. Хай так буде й надалі.»" };
      },
      // Кухоль медовухи в Остапа: «П'яний» на всю групу (character.js → buyMead)
      async mead() {
        const r = RPG.buyMead(save), D = RPG.DRUNK;
        if (!r.ok) return { text: `«${r.reason}»`, error: true, to: "mead" };
        await RPG.saveGame(save);
        return { text: `Остап наливає ${r.heroes > 1 ? `по кухлю всій групі (${r.heroes} героїв)` : "повний кухоль"}. Плата: ${fmtNum(r.cost)} золота. ` +
          `Стан «${D.name}» на ${Math.round(D.durationMs / 60000)} хв: удача +${D.luck}, точність −${Math.abs(D.accuracy)}.` };
      },
      async grace() {
        const r = RPG.buyGrace(save);
        if (!r.ok) return { text: `«${r.reason}»`, error: true, to: "grace" };
        await RPG.saveGame(save);
        return { text: `Сестра Ївга читає Молитву благодаті${r.count > 1 ? " над усією групою" : ""}. Пожертва: ${fmtNum(r.cost)} золота. Благодать діятиме 10 хвилин.` };
      },
      async gate_start() {
        const r = RPG.startGate(save);
        if (!r.ok) return { text: `«${r.reason}»`, error: true };
        await RPG.saveGame(save);
        return { text: "Квест «Варта Центральної брами» взято. Прогрес — у журналі квестів на сторінці «Персонаж».", to: "progress" };
      },
      async gate_turn() {
        const r = RPG.turnInGate(save);
        if (!r.ok) return { text: `«${r.reason}»`, error: true, to: "progress" };
        await RPG.saveGame(save);
        if (!r.finished) return { text: "Капітан задоволено киває. «Добре. Тепер — припаси.»", to: "progress" };
        const dot = t => (t.endsWith("!") ? t : t + ".");
        journalReward(save, "Завдання «Варта Центральної брами» виконано", dot(`Нагорода: досвід — ${r.expText}`));
        await RPG.saveGame(save);
        return { text: dot(`Капітан віддає наказ відчинити браму. «Ти з наших. Темний ліс чекає.» Досвід — ${r.expText}`) };
      },
      async gate_go() {
        if (!RPG.isGateOpen(save)) return { text: "«Брама зачинена.»", error: true };
        save.location.map = "dark_gate";               // крізь браму — одразу, без дороги
        await RPG.saveGame(save);
        location.href = "game.html";
        return { text: "Брама відчиняється…" };
      },
      async gate_back() {
        RPG.enterCity(save, "north");
        await RPG.saveGame(save);
        location.href = "game.html";
        return { text: "Варта відчиняє хвіртку в брамі…" };
      },
      // Квест «Долоні Велеса» (quests.js → VELES)
      async veles_ask(npcId) {
        if (!RPG.velesAdvance(save, 1)) return { text: "«Не розумію, про що ти.»", error: true };
        await RPG.saveGame(save);
        return { text: npcId === "steward"
          ? "Захар крутить сферу в пальцях, підносить до вікна й хитає головою. «У наших записах такого нема. Але знаєш що — " +
            "спитай Остапа в шинку біля млина. До нього хто тільки не заходить: путівники, путівниці, купці з усіх земель. " +
            "Хтось та й бачив подібне.»"
          : "Сестра Ївга обережно бере сферу, проводить пальцем по ромбовидному заглибленню й довго мовчить. «Щось знайоме… " +
            "та не пригадаю. Спитай Остапа в шинку біля млина — до нього заходять мандрівники й путівниці з далеких країв. " +
            "Може, хтось із них щось підкаже.»" };
      },
      async veles_ostap() {
        if (!RPG.velesAdvance(save, 2)) return { text: `«Щось я не второпаю, ${RPG.gw(save, "мандрівнику", "мандрівнице")}.»`, error: true };
        await RPG.saveGame(save);
        return { text: "Остап відставляє кухоль і стишує голос. «Ромб, кажеш? Була тут торік одна путівниця з півдня, сива вся, " +
          "хоч і молода на лице. Розповідала, що колись у Храмі Перуна під вівтарем било джерело, і стерегли його Велесові долоні. " +
          "А потім вода пішла, і про те забули. Сходи до сестри Ївги — вона в Храмі найдовше, мо' пригадає.»" };
      },
      // «Ким я можу стати?» — Остап відсилає до Артеміди (save.story.profTree → "ostap"; далі — Гільдія, page-game-guild.js → renderProfTalk)
      async prof_ostap() {
        save.story = save.story || {};
        if (!save.story.profTree) { save.story.profTree = "ostap"; await RPG.saveGame(save); }
        return { text: `Остап усміхається у вуса. «Бачив я на своєму віку чимало таких, як ти. Та ким тобі стати — не шинкареві казати. ` +
          "Іди до Артеміди, адміністраторки Гільдії авантюристів — це в Південному районі Дубової Застави. Скажи, що від Остапа. " +
          "Вона кожному розтлумачить, які є шляхи і чого кожен вимагає.»" };
      },
      async veles_nun() {
        if (!RPG.velesAdvance(save, 3)) return { text: "«Про що ти, дитино?»", error: true };
        await RPG.saveGame(save);
        return { text: "Ївга завмирає, і її очі ширшають. «Велесові долоні… Ну звісно! Як я могла забути. Ходімо.» " +
          "Вона веде вас за вівтар, у внутрішній двір Храму. Посеред двору — висохлий кам'яний фонтан, а над ним статуя Велеса, " +
          "що береже мудрість поколінь, з глечиком біля ніг. Ви придивляєтеся: на його розкритих долонях — невеликий виступ у формі ромба.",
          to: "veles_yard" };
      },
      // Двалін бере завдання «Храм під горою» (character.js → SVART_TEMPLE)
      async svart_temple() {
        const r = RPG.askHouseQuest(save, "temple");
        if (!r.ok) return { text: r.reason, error: true };
        await RPG.saveGame(save);
        const c = RPG.SVART_TEMPLE.build;
        const mats = Object.entries(c.mats).map(([id, n]) => `${RPG.ITEMS[id]?.name || id} — ${fmtNum(n)}`).join(", ");
        return { text: "Двалін довго мовчить, потім кладе долоню на скелю. «Храм… Я давно бачу його тут — зал у серці гори, де горить вогонь для всіх, " +
          `хто воює під чужим небом. Поставимо. Несіть: ${mats}. І ${fmtNum(c.gold)} золота — каменярам і різьбярам.» ` +
          "(Будівництво — кнопка «Будівництво» в картці Дваліна.)", to: "start" };
      },
      // Двалін бере завдання «Дім над штольнею» (character.js → askHouseQuest, HOUSES.svart)
      async svart_house() {
        const r = RPG.askHouseQuest(save, "svart");
        if (!r.ok) return { text: r.reason, error: true };
        await RPG.saveGame(save);
        const c = RPG.houseCost("svart", "build");
        const mats = Object.entries(c.mats).map(([id, n]) => `${RPG.ITEMS[id]?.name || id} — ${fmtNum(n)}`).join(", ");
        return { text: "Двалін розгортає креслення. «Є ділянка над старою штольнею — колись там різьбяр жив, тепер порожньо. Збудуємо. " +
          `Несіть: ${mats}. І ${fmtNum(c.gold)} золота на роботу каменярів. Як усе буде в торбі — приходьте, і ставимо стіни.» ` +
          "(Будівництво — кнопка «Будівництво» в картці Дваліна.)", to: "start" };
      },
      // Нерозпізнана річ: Скрудж не розмовляє про неї й кличе оцінювача (character.js → meetAppraiser)
      async appraiser_meet() {
        const r = RPG.meetAppraiser(save);
        if (!r.ok) return { text: r.reason, error: true };
        await RPG.saveGame(save);
        return { text: "Скрудж кидає погляд на річ і кривиться, наче від кислого. «Про таке я з вами розмовляти не буду. " +
          "Залізо, що мовчить про себе, — не товар, а кіт у мішку.» Він смикає шнурок мідного дзвоника: «Гордію! До вас.» " +
          "З-за ширми виходить сухенький дідок зі скельцем в оці — оцінювач гільдії Гордій Скельце. Відтепер він сидить тут, у Торговій гільдії, " +
          "і за плату скаже, що вміє будь-яка нерозпізнана річ.", to: "bye" };
      },
      // Особливе доручення Скруджа (quests.js → SCROOGE)
      async scrooge_ask() {
        RPG.scroogeAsk(save);
        await RPG.saveGame(save);
        return { to: "task" };
      },
      async scrooge_accept() {
        const r = RPG.scroogeAccept(save);
        if (!r.ok) return { text: `«${r.reason}»`, error: true };
        await RPG.saveGame(save);
        return { text: `Доручення взято: ${RPG.SCROOGE.kills} Королів слайм у Печері в лісі за 1 годину. Корони короля слайма падають, лише поки доручення триває. ` +
          "Відлік — ліворуч від імені Скруджа і в журналі квестів на сторінці «Персонаж».", to: "hunt" };
      },
      async scrooge_turn() {
        const r = RPG.scroogeTurnIn(save);
        if (r.failed) RPG.ui.scroogeNotice(save);
        if (!r.ok) { await RPG.saveGame(save); return { text: `«${r.reason}»`, error: true, to: r.failed ? "start" : "hunt" }; }
        journalReward(save, `Доручення Скруджа виконано`, `Нагорода: ${fmtNum(r.gold)} золота.`);
        await RPG.saveGame(save);
        const S = RPG.SCROOGE;
        RPG.ui.showNotice("Торгова гільдія", [`Після виконання наступної умови глава Торгової гільдії присвоїть вам 1 ранг — «${S.rankName}».`,
          `Умова: продати Скруджу речей на ${fmtNum(S.sellNeed)} золота (лічильник — ліворуч від імені Скруджа). ` +
          `Ранг дасть змогу продавати речі всім торговцям в усіх світах за ${Math.round(S.rankSellRate * 100)}% ціни замість ${Math.round(RPG.SHOP_BUY_RATE * 100)}%.`]);
        return { text: `Скрудж перелічує корони, і вони одна за одною зникають у його скрині. +${fmtNum(r.gold)} золота. ` +
          "«Схоже, з вами можна спробувати мати справу.»", to: "start" };
      },
      // Квест «Збір вугілля» (quests.js → COAL)
      async coal_start() {
        const r = RPG.startCoal(save);
        if (!r.ok) return { text: `«${r.reason}»`, error: true };
        await RPG.saveGame(save);
        return { text: "Завдання «Збір вугілля» взято. Прогрес — у журналі квестів на сторінці «Персонаж»." };
      },
      async coal_turn() {
        const r = RPG.turnInCoal(save);
        if (!r.ok) return { text: `«${r.reason}»`, error: true };
        await RPG.saveGame(save);
        return { text: `Вози з вугіллям рушають до складів Мерії. Срібні злитки ×${RPG.COAL.reward.items[0].qty}. ` +
          `Спальний район відкрито. Досвід — ${r.expText}${r.expText.endsWith("!") ? "" : "."}` };
      },
      // Віддати Захару обірваний пергамент — книга відновлюється
      async parchment_give() {
        if (RPG.parchmentState(save) !== "have") return { text: "«У вас нічого такого немає.»", error: true };
        save.story.parchment = "given";
        await RPG.saveGame(save);
        showChronicle(save, "prologue", { restoring: true });
        return { text: "Захар прикладає обгорілий клапоть до місця, де бракує сторінок. Пергамент тепліє, краї зростаються, " +
          "і по них пробігає золоте сяйво. Коли світло згасає, сторінка вже вшита назад — ніби ніколи й не була вирвана. " +
          `«Велес бачить… — шепоче Захар. — Книга знову ціла. Дякую ${RPG.gw(save, "тобі, друже", "тобі, подруго")}».` };
      },
      async chronicle() {
        // герой побачив літопис — його список з'являється в бібліотеці власного дому
        if (RPG.addToLibrary?.(save, "chronicle")) await RPG.saveGame(save);
        showChronicle(save);
        return { text: "Захар обережно розгортає перед вами книгу. Від пергаменту пахне димом і старим дубом." };
      },
      async reset() {
        const ms = RPG.memberSave(save, npcCtx.member);
        const r = RPG.resetAttrs(ms);
        if (!r.ok) return { text: `«${r.reason}»`, error: true, to: "reset" };
        await RPG.saveGame(save);
        return { text: `Захар Вергун переписує записи. ${ms.character.name}: повернуто ${r.points} очок атрибутів, мито — ${fmtNum(r.cost)} золота. ` +
          "Розподілити очки знову можна на сторінці «Персонаж»." };
      }
    };

    // ---------- Вибір гілки другої професії (Ульф, Палац королів): дві картки — назва, опис, навички; «Обрати» → «Вибір остаточний?» ----------
    function showBranchChoice(memberIdx, done) {
      const ms = RPG.memberSave(save, memberIdx);
      const info = RPG.p2Info(save, ms);
      let result = { to: "start" };
      const { dlg, closeBtn } = noticeDialog("p2-branch-window", () => done(result));
      dlg.append(closeBtn("Закрити"), el("h3", null, `${ms.character.name}: друга професія`),
        noteP("Оберіть гілку. Вибір остаточний: знаки й лист Ульфа зникнуть, а навички першої професії доведеться вчити заново в Тренера гільдії."));
      const grid = el("div", "p2-branches");
      for (const id of info?.branches || []) {
        const c = RPG.getClass(id);
        const card = el("div", "stack panel p2-branch");
        const head = el("p");
        head.append(el("strong", null, c.name), RPG.roleTags?.(id) || "");
        card.append(head, el("p", null, c.description));
        const list = el("ul", "p2-branch-skills");
        for (const [sid, sk] of Object.entries(RPG.SKILLS).filter(([, s]) => s.cls === id)) {
          const li = el("li");
          li.append(el("strong", null, sk.name), " — ", el("span", null, RPG.describeSkill(sid, 1, ms)));
          list.append(li);
        }
        card.append(list);
        card.append(button("Обрати", "wf wf-button", async () => {
          const q = `Обрати «${c.name}»? Вибір остаточний.`;
          if (!confirm(RPG.t ? RPG.t(q) : q)) return;
          const r = RPG.p2Exchange(save, ms, id);
          if (!r.ok) { result = { text: r.reason, error: true, to: "start" }; dlg.close(); return; }
          await RPG.saveGame(save);
          result = { to: "start", text: `Ульф згрібає знаки зі столу. «Тепер ти — ${c.name}. ` +
            (RPG.levelCap(ms) > RPG.LEVEL_CAP_PROFESSION ? "Рівень твій більше не упирається в п'ятдесят. " : "Межа шістдесят відкриється, щойно Сурта буде повалено. ") +
            "Йди — і принеси мені колись сто перший клинок». Навички першої професії — знову в Тренера гільдії." };
          dlg.close();
        }));
        grid.append(card);
      }
      dlg.append(grid);
      document.body.append(dlg);
      dlg.showModal();
    }

    // ---------- Картка NPC на сторінці: портрет з ім'ям, «Поговорити з …» (розмова — у вікні поверх екрана) ----------
    // і, якщо в NPC можна щось купити, — «Лавка» («Навчання» в Тренера): товари розкриваються під кнопками, повторний натиск ховає.
    // npcId — з data/npcs.js; для NPC без розмови (Гільдія авантюристів) — будь-який ключ і opts.portrait / opts.name.
    // opts: { shop(box) — що показати в лавці, shopLabel — назва кнопки (за замовчуванням «Лавка»),
    //         panels: [{ id, label, render(box) }] — ще розділи, що розкриваються так само (Замовлення Мерії в Захара) }
    const shopOpen = new Set();          // у кого зараз розкрита лавка / розділ: "npcId" або "npcId:id" (лишається між перемальовуваннями екрана)
    function renderNpcCard(box, npcId, opts = {}) {
      const npc = RPG.NPCS[npcId];
      const card = el("div", "stack npc-card");
      card.append(RPG.ui.npcHead(opts.portrait || npc?.portrait, opts.name || npc?.name, npc?.counter?.(save) || "", RPG.ui.npcMarkButton(save, npcId)));
      if (npc?.counter) {                                      // лічильник доручення (Скрудж) — щосекунди
        const t = setInterval(() => {
          const c = card.querySelector(".npc-counter");
          if (!card.isConnected || !c) { clearInterval(t); return; }
          c.textContent = npc.counter(save);
        }, 1000);
      }
      const row = el("div", "row npc-actions");
      if (npc) row.append(button(npc.talk || "Поговорити", "wf wf-button npc-talk-btn", () => showNpcWindow(npcId)));
      const panels = [
        ...(opts.shop ? [{ key: npcId, label: opts.shopLabel || "Лавка", render: opts.shop, cls: "npc-shop-btn" }] : []),
        ...(opts.panels || []).map(p => ({ key: `${npcId}:${p.id}`, label: p.label, render: p.render, cls: "npc-panel-btn" }))
      ];
      for (const p of panels) {
        const open = shopOpen.has(p.key);
        const b = button(p.label, "wf " + (open ? "wf-button is-selected" : "wf-secondary") + " " + p.cls, () => {
          if (open) shopOpen.delete(p.key); else shopOpen.add(p.key);
          renderPlace();
        });
        b.setAttribute("aria-expanded", String(open));
        row.append(b);
      }
      card.append(row);
      box.append(card);
      for (const p of panels) {
        if (!shopOpen.has(p.key)) continue;
        const shop = el("div", "stack npc-shop");
        p.render(shop);
        box.append(shop);
      }
    }
    // Розмова з NPC — у вікні поверх екрана; після закриття екран перемальовується (золото, квести…)
    function showNpcWindow(npcId) {
      document.querySelector(".npc-window")?.remove();
      const { dlg, closeBtn } = noticeDialog("npc-window", () => renderAll());
      const body = el("div");
      const draw = () => { body.replaceChildren(); renderNpc(body, npcId, { rerender: draw }); };
      dlg.append(closeBtn("Закрити розмову"), body);
      draw();
      document.body.append(dlg);
      dlg.showModal();
    }

    // opts.rerender — що перемалювати після репліки (розмова у вікні); без нього — увесь екран
    function renderNpc(box, npcId, opts = {}) {
      const npc = RPG.NPCS[npcId];
      const node = npc.nodes[npcNode[npcId]] || npc.nodes.start;
      const wrap = el("div", "npc-dialog");
      // портрет у рамці + табличка з ім'ям (game-common.js); npc.counter — лічильник ліворуч від імені (доручення Скруджа)
      wrap.append(RPG.ui.npcHead(npc.portrait, npc.name, npc.counter?.(save) || "", RPG.ui.npcMarkButton(save, npcId)));
      if (npc.counter) {                                       // відлік часу доручення — щосекунди, поки розмова на екрані
        const t = setInterval(() => {
          const c = wrap.querySelector(".npc-counter");
          if (!wrap.isConnected || !c) { clearInterval(t); return; }
          c.textContent = npc.counter(save);
        }, 1000);
      }
      const res = npcResult[npcId];
      if (res?.text) wrap.append(el("p", "npc-result" + (res.error ? " is-error" : ""), res.text));
      const text = typeof node.text === "function" ? node.text(save, npcCtx) : node.text;
      wrap.append(el("p", "npc-line", text));
      // шкала роздратування (торг за нагороду доручень — commissions.js → commMood): { ticks, max, offended }
      const mood = typeof node.mood === "function" ? node.mood(save, npcCtx) : null;
      if (mood) {
        const m = el("div", "npc-mood" + (mood.offended ? " is-offended" : ""));
        const pips = el("span", "npc-mood-pips");
        for (let i = 0; i < mood.max; i++) pips.append(el("span", "npc-mood-pip" + (i < mood.ticks ? " is-on" : "")));
        pips.setAttribute("role", "img");
        pips.setAttribute("aria-label", `${mood.ticks} з ${mood.max}`);
        m.append(el("span", "npc-mood-label", "Роздратування"), pips);
        wrap.append(m);
      }
      const replies = el("div", "npc-replies");
      for (const r of node.replies) {
        if (r.show && !r.show(save, npcCtx)) continue;
        const label = typeof r.text === "function" ? r.text(save, npcCtx) : r.text;
        replies.append(button(label, "wf wf-link npc-reply", async () => {   // золотий ромб на початку — CSS (.npc-reply::before)
          npcResult[npcId] = null;
          if (typeof r.action === "function") {        // дія з даних (commissions.js — особливі доручення): { text, error, to }
            const out = r.action(save, npcCtx) || {};
            await RPG.saveGame(save);
            RPG.ui.commNotice?.(save);
            npcResult[npcId] = out;
            npcNode[npcId] = out.to || r.to || "start";
          } else if (r.action) {
            const out = await NPC_ACTIONS[r.action](npcId);
            npcResult[npcId] = out;
            npcNode[npcId] = out.to || r.to || "start";
          } else {
            npcNode[npcId] = r.to || "start";
          }
          (opts.rerender || renderAll)();
        }));
      }
      wrap.append(replies);
      box.append(wrap);
    }

    function renderTavern() {
      renderNpcCard(place, "ostap", { shop: b => {
        b.append(noteP(
          `${locData.merchant || "Торговець"} продає за ${Math.round(RPG.SHOP_SELL_RATE * RPG.shopPriceMult(save) * 100)}% вартості, ` +
          `а купує за ${Math.round(RPG.shopBuyRate(save) * 100)}%. Великі та чарівні зілля тут не купиш — лише здобути в бою.`));
        renderShop(b, locData.shop || []);
        G.renderFlaskShop(b, { byLevel: true, noGold: true });   // колби тірів, відкритих Алхімією (alchemy.js)
      } });
      const row = el("div", "row");
      row.append(link("Мапа", "maps.html"));
      place.append(row);
    }

    return { renderDarkGate, portalOpen, portalCard, renderPortalPlace, renderCityGate, renderTemple, renderNpc, renderNpcCard, showNpcWindow, npcCtx, npcResult, renderTavern };
  };
})(window.RPG);
