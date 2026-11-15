'use strict';
// 1.26.0: one chart style. Trendovi for several exercise types, the bar choice by tap, ‹ › and keys with its caption,
// Napredak → Izvedba never empty while the kg rises, Napor treninga / Ritam aktivnosti / Tjedno opterećenje still with their
// buttons and details, no horizontal overflow at 375 and 393 (34 px bottom safe area) and words of at least 13 px.
// Synthetic data only.
const assert = require('node:assert/strict');
const path = require('node:path');
const { engine, fixture, launch, serve, artifacts } = require('./runtime.cjs');

const fixed = new Date('2026-11-14T18:30:00+01:00');
const DAY = 864e5, monday = new Date('2026-09-07T08:00:00+02:00').getTime();
const A = (page, name) => page.locator('[data-a="' + name + '"]');
const kgUp = [80, 80, 80, 90, 90, 90, 100, 100, 100, 110], repsUp = [5, 6, 7, 5, 6, 7, 5, 6, 7, 5];

function data() {
  const backup = fixture();
  backup.settings.sound = false; backup.settings.planDates = {}; backup.settings.analysisPeriod = 'all';
  for (const entry of [...Object.values(backup.protocols), ...Object.values(backup.field)]) entry.days = [];
  const sets = (exId, n, extra) => ({ exId, measure: 'sets', sets: n, setsDone: n, done: true, sides: false, rest: 90, ...extra });
  const entry = (id, at, items, extra) => ({ historyId: 'charts-' + id, kind: 'protocol', refId: 'charts', name: 'Sintetički trening', at, secs: 3000, srpe: 6, items, ...extra });
  backup.log = [];
  for (let w = 0; w < 10; w++) {
    const at = monday + w * 7 * DAY;
    const items = [sets('deadlift', 3, { kg: kgUp[w], reps: repsUp[w], rirList: [3, 2, 1] }),
      sets('db-row', 3, { kg: 20, reps: 8 + Math.floor(w / 2), sides: true }),
      { exId: 'farmers-walk', measure: 'time', sets: 2, setsDone: 2, done: true, sides: false, kg: 20, sec: 40 + 2 * w, reps: 10, rest: 60 }];
    if (w >= 7) items.push(sets('push-up', 3, { kg: 0, reps: 12 + w }), { exId: 'plank', measure: 'time', sets: 2, setsDone: 2, done: true, sides: false, kg: 0, sec: 30 + 5 * w, reps: 1, rest: 45 });
    // bench press: once at the start and twice in the last training (the same exercise twice is one training)
    if (w === 0) items.push(sets('bench-press', 3, { kg: 50, reps: 5 }));
    if (w === 9) items.push(sets('bench-press', 3, { kg: 60, reps: 5 }), sets('bench-press', 2, { kg: 40, reps: 10 }));
    if (w === 8) items.push(sets('hip-thrust', 3, { kg: 70, reps: 8 }));
    // back squat: an earlier training edited to "broj serija nepoznat", then a normal one; Bugarski once on one side only
    if (w === 7) items.push({ exId: 'back-squat', measure: 'sets', sets: 3, historySetsUnknown: true, sides: false, kg: 60, reps: 5, rest: 120 });
    if (w === 9) items.push(sets('back-squat', 3, { kg: 70, reps: 5 }), sets('bugarski', 3, { kg: 10, reps: 8, sides: true, sideCounts: [1, 1, 1] }));
    // pull-ups: six trainings, one of them with +5 kg (the volume card counts kg × reps only on that one)
    if (w >= 4) items.push(sets('pull-up', 3, { kg: w === 8 ? 5 : 0, reps: 6 + (w % 3) }));
    // chin-ups: two trainings without kg, +10 kg with the set count unknown, +5 kg with the reps unknown, +5 kg: only the last
    // is drawable, and the two loaded ones it cannot draw are never called "bez tereta"
    if (w >= 4 && w <= 8) items.push(sets('chin-up', 3, [{ kg: 0, reps: 6 }, { kg: 0, reps: 7 }, { kg: 10, reps: 5, historySetsUnknown: true, setsDone: undefined, done: undefined },
      { kg: 5, reps: 5, historyRepsUnknown: true }, { kg: 5, reps: 6 }][w - 4]));
    // inverted rows: +10 kg every time, but one training's kg was edited to unknown: that one is not "bez tereta" either
    if (w >= 4 && w <= 8) items.push(sets('inverted-row', 3, w === 6 ? { kg: null, historyKgUnknown: true, reps: 10 } : { kg: 10, reps: 10 }));
    backup.log.push(entry('w' + w, at, items));
    backup.log.push({ historyId: 'charts-team-' + w, kind: 'team', teamType: 'training', name: 'Klupski trening', at: at + 2 * DAY, secs: 5400, srpe: 5 });
    if (w % 2) backup.log.push({ historyId: 'charts-field-' + w, kind: 'field', refId: 'intervali-15-15', name: 'Teren', at: at + 3 * DAY, secs: 1800, srpe: 7,
      load: { m: 2400, hsr: 400, spr: 60, min: 30, zones: [1400, 600, 340, 60] } });
  }
  backup.log.sort((a, b) => b.at - a.at);
  return backup;
}

async function act(page, a, ds = {}) {
  await page.evaluate(({ a, ds }) => {
    const b = document.createElement('button'); b.dataset.a = a; Object.assign(b.dataset, ds);
    b.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0'; document.getElementById('app').appendChild(b); b.click(); b.remove();
  }, { a, ds });
  await page.waitForTimeout(150);
}
// words of at least 13 px inside the given parts; only the chart numerals (axis, dates, bar marks) may be 11 px
async function smallWords(page, selector) {
  return page.evaluate(selector => {
    const out = [];
    for (const root of document.querySelectorAll(selector)) for (const e of [root, ...root.querySelectorAll('*')]) {
      if (!e.getClientRects().length || e.closest('.bc-sr,.xt-sr')) continue;
      const own = Array.from(e.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
      if (!own) continue;
      const size = parseFloat(getComputedStyle(e).fontSize);
      if (e.closest('.bc-grid b,.bc-dates,.bc-mark')) { if (size < 11) out.push('numeral ' + size + ' ' + e.textContent.trim()); continue; }
      if (size < 13) out.push(String(e.className) + ' ' + size + 'px "' + e.textContent.trim().slice(0, 24) + '"');
    }
    return out;
  }, selector);
}
async function noOverflow(page, label) {
  const o = await page.evaluate(() => {
    const vw = innerWidth, wide = [];
    for (const e of document.querySelectorAll('#app *')) { const r = e.getBoundingClientRect(); if (r.width && e.getClientRects().length && (r.right > vw + 1 || r.left < -1) && !e.closest('.chips,.swrow,.drow,.per,.pg-pinned')) wide.push(String(e.className).slice(0, 40)); }
    return { doc: document.documentElement.scrollWidth, vw, wide: wide.slice(0, 5) };
  });
  assert.ok(o.doc <= o.vw, label + ': no horizontal page scroll (' + o.doc + ' > ' + o.vw + ')');
  assert.deepEqual(o.wide, [], label + ': nothing sticks out');
}
// the visible date labels under a chart, as text boxes (left/right of the text itself)
async function dateLabels(fig) {
  return fig.locator('.bc-dates span').evaluateAll(spans => spans.map(s => {
    const r = document.createRange(); r.selectNodeContents(s); const b = r.getBoundingClientRect();
    return { t: s.textContent, on: getComputedStyle(s).visibility === 'visible', l: b.left, r: b.right }; }));
}
function apart(boxes, label) {
  const on = boxes.filter(b => b.on);
  for (let i = 1; i < on.length; i++) assert.ok(on[i].l >= on[i - 1].r, label + ': labels do not touch: ' + on[i - 1].t + ' / ' + on[i].t);
}
async function trends(page, id) {
  await act(page, 'tab', { tab: 'library' }); await act(page, 'openEx', { id });
  await page.locator('.workout-exercise-page [data-a="workoutTrends"]').first().click();
  await page.locator('.workout-trends-body').waitFor();
  return page.locator('.workout-trends-body');
}
async function closeTrends(page) { await A(page, 'workoutPanelBack').click(); await act(page, 'back'); }

(async () => {
  const host = await serve(), browser = await launch(), checks = {};
  try {
    for (const [width, height] of [[375, 812], [393, 852]]) {
      const context = await browser.newContext({ viewport: { width, height }, isMobile: false, hasTouch: true, locale: 'hr-HR', timezoneId: 'Europe/Zagreb', serviceWorkers: 'block' });
      // the 34 px home-indicator area of an iPhone, which a desktop browser reports as 0
      await context.route(/\.css(\?.*)?$/, async route => {
        const r = await route.fetch(); const body = (await r.text()).replace(/env\(safe-area-inset-bottom(?:,\s*0px)?\)/g, '34px');
        await route.fulfill({ response: r, body, headers: { ...r.headers(), 'content-type': 'text/css' } });
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(fixed);
      await page.goto(host.url);
      await A(page, 'dataSheet').click();
      await page.locator('#importFile').setInputFiles({ name: 'charts.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data())) });
      await A(page, 'restoreApply').click();
      await A(page, 'restoreApply').waitFor({ state: 'hidden' });
      await page.locator('.toast').waitFor({ state: 'hidden' });
      const tag = engine + '-' + width;

      // ---- Trendovi: a barbell lift whose kg rises ----
      let panel = await trends(page, 'deadlift');
      assert.equal(await page.locator('.workout-panel-bar strong').innerText(), 'Trendovi');
      assert.deepEqual(await panel.locator('.xt-range button').allInnerTexts(), ['1 mj. 4', '3 mj. 10', 'Sve 10'], 'the period chips count real trainings');
      // each chip's name starts with what it shows (WCAG 2.5.3), and so do Napredak's period buttons
      assert.deepEqual(await panel.locator('.xt-range button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label'))), ['1 mj., zadnjih 30 dana, 4 treninga', '3 mj., zadnjih 90 dana, 10 treninga', 'Sve vrijeme, 10 treninga']);
      assert.match(await panel.locator('.xt-hero-main .xt-big').innerText(), /^110\s*kg × 5$/);
      assert.match(await panel.locator('.xt-hero-change').innerText(), /↑\s*30\s*kg[\s\S]*oba puta 5 pon\./);
      assert.equal(await panel.locator('.xt-hero-change').getAttribute('data-dir'), 'up');
      assert.match(await panel.locator('.xt-tiles').innerText(), /Proc\. 1RM\s*≈128,5\s*kg/);
      const fig = panel.locator('.bc'), bars = fig.locator('.bc-bar'), caption = fig.locator('.bc-cap p');
      assert.equal(await bars.count(), 8, 'at most 8 bars');
      assert.match(await fig.locator('.bc-note').innerText(), /^Graf: zadnjih 8 od 10 treninga; svi su u tablici\./);
      assert.equal(await panel.locator('.xt-history tbody tr').count(), 10, 'the table keeps every training');
      assert.equal(await fig.locator('.bc-bar[tabindex="0"]').count(), 1, 'the bars are one Tab stop');
      assert.equal((await caption.innerText()).replace(/\u00a0/g, ' '), '9. 11. · 110 kg × 5 · RIR 3');
      assert.equal(await caption.getAttribute('role'), 'status');
      // a tap
      await bars.nth(0).click();
      assert.equal((await caption.innerText()).replace(/\u00a0/g, ' '), '21. 9. · 80 kg × 7 · RIR 3');
      assert.equal(await bars.nth(0).getAttribute('aria-current'), 'true');
      assert.equal(await fig.locator('.bc-step').first().getAttribute('aria-disabled'), 'true');
      // ‹ ›
      await fig.locator('.bc-step').nth(1).click();
      assert.equal((await caption.innerText()).replace(/\u00a0/g, ' '), '28. 9. · 90 kg × 5 · RIR 3');
      await fig.locator('.bc-step').nth(0).click(); await fig.locator('.bc-step').nth(0).click({ force: true });   // aria-disabled at the first bar
      assert.equal(await fig.getAttribute('data-sel'), '0', '‹ stops at the first bar');
      // keys: End, ←, Home, →
      await bars.nth(0).focus(); await page.keyboard.press('End');
      assert.equal((await caption.innerText()).replace(/\u00a0/g, ' '), '9. 11. · 110 kg × 5 · RIR 3');
      assert.equal(await bars.nth(7).evaluate(node => node === document.activeElement), true);
      await page.keyboard.press('ArrowLeft');
      assert.equal((await caption.innerText()).replace(/\u00a0/g, ' '), '2. 11. · 100 kg × 7 · RIR 3');
      await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
      assert.equal(await fig.getAttribute('data-sel'), '1');
      assert.match(await bars.nth(1).getAttribute('aria-label'), /^28\. 9\. 2026\. · 90 kg × 5/, 'the bar says its full date');
      assert.match(await fig.locator('.bc-dates .sel').innerText(), /^28\. 9\.$/);
      // Tab inside the sheet: from the last chip to the chosen bar (one stop for all bars), then to ‹
      await panel.locator('.xt-range button').last().focus(); await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.matches('.bc-bar[aria-current="true"]')), true, 'Tab reaches the chosen bar');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.matches('.bc-step[data-d="-1"]')), true, 'the next Tab leaves the bars for ‹');
      await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.activeElement.matches('.xt-range button:last-child')), true, 'Shift+Tab goes back over the bars in one step');
      assert.deepEqual(await smallWords(page, '.workout-trends-body'), [], 'Trendovi words are at least 13 px');
      await noOverflow(page, 'trendovi deadlift ' + tag);
      await page.screenshot({ path: path.join(artifacts, 'charts-' + tag + '-trendovi.png') });
      // the period: 1 mj. has 4 trainings and says so
      await panel.locator('.xt-range [data-v="1m"]').click();
      panel = page.locator('.workout-trends-body');
      assert.equal(await panel.locator('.bc-bar').count(), 4);
      assert.match(await panel.locator('.xt-hero-main .xt-label').innerText(), /zadnjih 30 dana$/);
      assert.equal(await panel.locator('.xt-range [data-v="1m"]').getAttribute('aria-pressed'), 'true');
      await closeTrends(page);
      // the period is for that exercise only: the next one opens on Sve
      panel = await trends(page, 'farmers-walk');
      assert.equal(await panel.locator('.xt-range [data-v="all"]').getAttribute('aria-pressed'), 'true');
      // ---- timed with weight: the longest set at the same kg, never "ponavljanja u seriji" ----
      assert.match(await panel.locator('.xt-hero-main .xt-big').innerText(), /^58\s*s × 20 kg$/);
      assert.match(await panel.locator('.xt-hero-change').innerText(), /18\s*s[\s\S]*na 20 kg/);
      assert.doesNotMatch(await panel.innerText(), /ponavljanja u seriji/);
      assert.equal(await panel.locator('.bc-title').innerText(), 'Najdulja serija po treningu, s');
      await closeTrends(page);
      // ---- dumbbells at one kg: the bars draw the reps at it ----
      panel = await trends(page, 'db-row');
      assert.equal(await panel.locator('.bc-title').innerText(), 'Ponavljanja na 20 kg po bučici, najbolja serija');
      assert.match(await panel.locator('.xt-hero-change').innerText(), /4\s*pon\./);
      await closeTrends(page);
      // ---- bodyweight: the most reps in one set, no 1RM ----
      panel = await trends(page, 'push-up');
      assert.match(await panel.locator('.xt-hero-main .xt-big').innerText(), /^21\s*pon\.$/);
      assert.doesNotMatch(await panel.innerText(), /1RM/);
      await closeTrends(page);
      // ---- a timed hold ----
      panel = await trends(page, 'plank');
      assert.match(await panel.locator('.xt-hero-main .xt-big').innerText(), /^75\s*s$/);
      assert.equal(await panel.locator('.xt-hero-main .xt-label').innerText().then(t => /^Najdulji izdržaj/.test(t)), true);
      await closeTrends(page);
      // ---- the same exercise twice in one training is one training; one training in a period is not "Prvi" ----
      panel = await trends(page, 'bench-press');
      assert.deepEqual(await panel.locator('.xt-range button').allInnerTexts(), ['1 mj. 1', '3 mj. 2', 'Sve 2']);
      assert.equal(await panel.locator('.xt-history tbody tr').count(), 2);
      assert.match(await panel.locator('.xt-history tbody tr').first().innerText(), /60×5 \/ 60×5 \/ 60×5 \/ 40×10 \/ 40×10/);
      await panel.locator('.xt-range [data-v="1m"]').click();
      assert.match(await page.locator('.workout-trends-body .xt-calm').innerText(), /^Jedan trening u razdoblju/);
      await closeTrends(page);
      panel = await trends(page, 'hip-thrust');
      assert.match(await panel.locator('.xt-calm').innerText(), /^Prvi trening s ovom vježbom/);
      await closeTrends(page);
      // every training counts, also one the chart cannot draw: never "Prvi trening" or "Još nema" for those
      panel = await trends(page, 'back-squat');
      assert.equal(await panel.locator('.xt-calm').innerText(), 'Samo jedan trening ima vrijednost za graf.');
      assert.deepEqual(await panel.locator('.xt-range button').allInnerTexts(), ['1 mj. 2', '3 mj. 2', 'Sve 2'], 'the chips count both trainings');
      await closeTrends(page);
      panel = await trends(page, 'bugarski');
      assert.equal(await panel.locator('.xt-calm').innerText(), 'Za ovaj trening nije zabilježena vrijednost koja se može usporediti.');
      await closeTrends(page);

      // ---- the exercise page's Opterećenje card: one training with added kg is said as one with kg, not one in the period ----
      await act(page, 'exerciseLoad', { id: 'pull-up' });
      const loadCard = page.locator('.view .lc').first();
      assert.match(await loadCard.innerText(), /1 trening s teretom/);
      assert.match(await loadCard.innerText(), /Ostali treninzi u razdoblju su bez tereta\. Graf se crta od dva treninga s teretom\./);
      assert.doesNotMatch(await loadCard.innerText(), /1 trening u razdoblju|1 trening s vrijednošću/);
      await loadCard.locator('[data-a="loadRange"][data-v="sve"]').click();
      assert.match(await page.locator('.view .lc').first().innerText(), /Ostali treninzi su bez tereta\. Graf se crta od dva treninga s teretom\./);
      assert.doesNotMatch(await page.locator('.view .lc').first().innerText(), /u razdoblju/, 'Sve has no period');
      await act(page, 'back');
      // a training with kg whose set count or reps are unknown is not "bez tereta", and "Ostali" is said only when it is true
      await act(page, 'exerciseLoad', { id: 'chin-up' });
      const chin = page.locator('.view .lc').first();
      await chin.locator('[data-a="loadRange"][data-v="sve"]').click();
      const chinText = (await page.locator('.view .lc').first().innerText()).replace(/\u00a0/g, ' ');
      assert.match(chinText, /1 trening s teretom/);
      assert.match(chinText, /Bez tereta: 2 treninga\. Bez vrijednosti koja se može usporediti: 2 treninga\. Graf se crta od dva treninga s teretom\./);
      assert.doesNotMatch(chinText, /Ostali treninzi/);
      await act(page, 'back');
      // an edited-away kg is not read as 0 kg
      await act(page, 'exerciseLoad', { id: 'inverted-row' });
      const rowText = await page.locator('.view .lc').first().innerText();
      assert.equal(await page.locator('.view .lc .bc-bar').count(), 4);
      assert.match(rowText, /Graf ne prikazuje treninge bez vrijednosti koja se može usporediti \(1\)\./);
      assert.doesNotMatch(rowText, /bez tereta/i);
      // the card's words (period, pill, compared-with, table headers) are at least 13 px and fit
      await page.locator('.view .lc .ltab > summary').first().click();
      assert.deepEqual(await smallWords(page, '.view .lc:not(.hist)'), [], 'Opterećenje card words are at least 13 px');
      await noOverflow(page, 'opterećenje ' + tag);
      await act(page, 'loadRange', { v: '3' }); await act(page, 'back');

      // ---- Napredak: Izvedba is never empty while the kg rises (the newest deadlift is the first at 110 kg) ----
      await page.locator('.tab[data-tab="analytics"]').click();
      const main = page.locator('.pg-main-card');
      await main.locator('[data-topic="choose"]').click();
      await page.locator('#progress-info [data-a="progressExercise"][data-id="deadlift"]').click();
      // Količina rada: the same card in Napredak, its words at least 13 px
      await main.locator('[data-a="progressMetric"][data-v="volume"]').click();
      await main.locator('.lc .ltab > summary').first().click();
      assert.ok(await main.locator('.lc .pill').count(), 'the change pill shows');
      assert.deepEqual(await smallWords(page, '.pg-main-card .lc'), [], 'Količina rada words are at least 13 px');
      await noOverflow(page, 'količina rada ' + tag);
      await main.locator('[data-a="progressMetric"][data-v="performance"]').click();
      assert.equal(await main.locator('.xt .bc-bar').count(), 8);
      assert.equal(await main.locator('.pg-main-empty').count(), 0);
      assert.match(await main.locator('.xt-hero-change').innerText(), /30\s*kg/);
      assert.equal(await main.locator('.xt-tiles > div').count(), 2, 'one row of tiles in Napredak');
      // a pinned exercise shows the same change as its trend card (never a second, different "change")
      await main.locator('[data-a="progressPin"]').click();
      const pinText = await main.locator('.pg-pinned button[data-id="deadlift"] small').textContent();
      const cardChange = await main.locator('.xt-hero-change .xt-change').textContent();
      assert.equal(pinText, cardChange + ' (porast)', 'pin and card agree: ' + pinText + ' / ' + cardChange);
      await main.locator('[data-a="progressPin"]').click();
      assert.equal(await main.locator('.pg-metric-tabs button').first().evaluate(node => node.getBoundingClientRect().height >= 44), true);
      for (const button of await page.locator('[data-a="progressRange"]').all()) {
        const [shown, name] = [(await button.innerText()).trim(), await button.getAttribute('aria-label')];
        assert.ok(name.toLowerCase().startsWith(shown.toLowerCase()) || name.toLowerCase().includes(shown.toLowerCase()), shown + ' / ' + name);
        if (shown === '1 mj.' || shown === '3 mj.') assert.ok(name.startsWith(shown), name);
      }
      await page.locator('[data-a="progressRange"][data-v="1m"]').click();
      assert.equal(await main.locator('.xt .bc-bar').count(), 4, 'a month of rising kg still draws every training');
      await main.locator('.xt .bc-bar').nth(1).click();
      assert.equal((await main.locator('.bc-cap p').innerText()).replace(/\u00a0/g, ' '), '26. 10. · 100 kg × 6 · RIR 3');
      assert.deepEqual(await smallWords(page, '.pg-main-card .xt'), [], 'Napredak Izvedba words are at least 13 px');
      await noOverflow(page, 'napredak ' + tag);
      await page.screenshot({ path: path.join(artifacts, 'charts-' + tag + '-napredak.png') });
      await page.locator('[data-a="progressRange"][data-v="all"]').click();

      // ---- Napor treninga: the shared geometry, its own day buttons, marks and day details ----
      const load = page.locator('.tl-days');
      const days = load.locator('.tl-day-controls button[data-a="trainingLoadDetail"][data-topic="day"]');
      const n = await days.count();
      assert.ok(n >= 1 && n <= 7);
      assert.equal(await load.locator('.bc-mark').count(), n, 'every day or bin keeps its mark');
      assert.equal(await load.locator('.bc-grid i').innerText(), 'j.n.');
      assert.equal(await days.last().getAttribute('aria-current') !== null, true);
      const date = await days.last().getAttribute('data-date');
      await days.last().click();
      assert.ok(await page.locator('[data-load-day-detail="' + date + '"]').isVisible(), 'the day details open');
      await page.keyboard.press('Escape');
      assert.deepEqual(await smallWords(page, '.tl-days'), []);
      // every bin keeps its date label, "d. m." like the other charts, and no two touch
      const gDates = await dateLabels(load);
      assert.ok(gDates.every(b => /^\d{1,2}\. \d{1,2}\.$/.test(b.t)) && gDates.filter(b => b.on).length >= Math.ceil(gDates.length / 2), 'Napor treninga labels: ' + gDates.map(b => b.t + (b.on ? '' : ' (skriveno)')).join(' | '));
      apart(gDates, 'napor ' + tag);
      // its notes are quiet 13 px notes, not headings
      const tlNote = page.locator('.tl-chart-note').first();
      assert.ok(await tlNote.count(), 'a bin note shows for Sve');
      assert.deepEqual(await tlNote.evaluate(node => { const c = getComputedStyle(node), t = getComputedStyle(document.documentElement).getPropertyValue('--text-2').trim(); const probe = document.createElement('i'); probe.style.color = t; document.body.appendChild(probe); const want = getComputedStyle(probe).color; probe.remove(); return [c.fontSize, c.marginTop, c.color === want]; }), ['13px', '0px', true]);

      // ---- Ritam aktivnosti: a picture with the count over every week, in the activity detail ----
      await page.locator('.pg-focus .pg-ring-card').click();
      const activity = page.locator('#progress-info .pg-activity-chart');
      assert.equal(await activity.getAttribute('role'), 'img');
      assert.equal(await activity.locator('.bc-bar').count(), 8);
      assert.equal(await activity.locator('button').count(), 0);
      assert.deepEqual([...new Set(await activity.locator('.bc-mark').evaluateAll(marks => marks.map(m => getComputedStyle(m).fontSize)))], ['13px'], 'the weekly counts are 13 px');
      assert.match(await activity.getAttribute('aria-label'), /^Broj spremljenih treninga po tjednima:/);
      assert.ok(await page.locator('#progress-info .pg-activity-table').count(), 'the numbers stay in the table');
      const kDates = await dateLabels(activity);
      assert.ok(kDates.length === 8 && kDates.every(b => /^\d{1,2}\. \d{1,2}\.$/.test(b.t)), 'Ritam aktivnosti week dates are "d. m.": ' + kDates.map(b => b.t).join(' | '));
      assert.ok(kDates.filter(b => b.on).length >= 4, 'Ritam aktivnosti shows at least every other week date');
      apart(kDates, 'ritam ' + tag);
      await page.keyboard.press('Escape');

      // ---- Tjedno opterećenje: mint/amber split, the 4-week average line, a tap shows the week ----
      await page.locator('[data-a="progressDetail"][data-topic="suggestions"]').click();
      const pgLoad = page.locator('#progress-info #pg-load');
      if (!await pgLoad.evaluate(node => node.open)) await pgLoad.locator(':scope > summary').click();
      const vl = page.locator('#progress-info #wk-vl'), metres = page.locator('#progress-info #wk-m');
      // the dialog's scrolling body starts below the title with a gap: scrolled text is never cut against the title's letters
      assert.ok(await page.evaluate(() => { const t = document.getElementById('progress-info-title'), r = document.createRange(); r.selectNodeContents(t);
        return document.getElementById('progress-info-body').getBoundingClientRect().top - r.getBoundingClientRect().bottom >= 8; }), 'a gap under the dialog title');
      assert.equal(await vl.locator('.bc-bar').count(), 8);
      assert.equal(await vl.locator('.bc-avg').count(), 1, 'the 4-week average line stays');
      // its label is painted over the bars (hit-tested with pointer events on for the probe) and is a 13 px word
      for (const chart of [vl, metres]) {
        await chart.locator('.bc-avg').scrollIntoViewIfNeeded();
        assert.equal(await chart.locator('.bc-avg b').evaluate(b => { const avg = b.parentNode; avg.style.pointerEvents = 'auto'; const r = b.getBoundingClientRect();
          const hits = [.2, .5, .8].map(f => { const e = document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2); return e ? (avg.contains(e) ? 'ok' : String(e.className)) : 'none'; }); avg.style.pointerEvents = ''; return hits.join(','); }), 'ok,ok,ok', 'the average label is on top');
      }
      for (const summary of await page.locator('#progress-info #pg-load .ltab > summary').all()) await summary.click();
      assert.deepEqual(await smallWords(page, '#progress-info #pg-load'), [], 'Tjedno opterećenje words (legend, pills, tables) are at least 13 px');
      assert.ok(await metres.locator('.bc-seg.bt1').count() && await metres.locator('.bc-seg.bt2').count(), 'metres keep their mint/amber split');
      assert.deepEqual([await vl.locator('.bc-grid i').innerText(), await metres.locator('.bc-grid i').innerText()], ['kg', 'm'], 'the axes say their unit');
      assert.match(await metres.locator('.bc-cap p').textContent(), /\d\u00a0k?m · brzo [\d,.]+\u00a0k?m/, 'a number keeps its unit on the same line');
      await vl.locator('.bc-bar').nth(5).click();
      assert.match((await vl.locator('.bc-cap p').innerText()).replace(/\u00a0/g, ' '), /^\d+\. \d+\. – \d+\. \d+\. · [\d,.]+ (t|kg)$/);
      await page.keyboard.press('Escape');
      assert.deepEqual(errors, []);
      checks[tag] = { trendovi: ['deadlift', 'farmers-walk', 'db-row', 'push-up', 'plank', 'bench-press', 'hip-thrust', 'back-squat', 'bugarski'], napredakBars: 8, loadBins: n };
      await context.close();
    }
    // ---- January: last year's trainings keep short bar labels that never touch (the caption has the year) ----
    {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: false, hasTouch: true, locale: 'hr-HR', timezoneId: 'Europe/Zagreb', serviceWorkers: 'block' });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(new Date('2027-01-05T10:00:00+01:00'));
      await page.goto(host.url);
      await A(page, 'dataSheet').click();
      await page.locator('#importFile').setInputFiles({ name: 'charts.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data())) });
      await A(page, 'restoreApply').click();
      await A(page, 'restoreApply').waitFor({ state: 'hidden' });
      await page.locator('.toast').waitFor({ state: 'hidden' });
      const panel = await trends(page, 'deadlift');
      await panel.locator('.xt-range [data-v="3m"]').click();
      const fig = page.locator('.workout-trends-body .bc'), n = await fig.locator('.bc-bar').count();
      assert.ok(n >= 5 && n <= 6, 'every label shows (' + n + ' bars)');
      const boxes = await fig.locator('.bc-dates span').evaluateAll(spans => spans.filter(s => getComputedStyle(s).visibility === 'visible').map(s => {
        const r = document.createRange(); r.selectNodeContents(s); const b = r.getBoundingClientRect(); return { t: s.textContent, l: b.left, r: b.right }; }));
      assert.ok(boxes.every(b => !/2026/.test(b.t)), 'bar labels have no year: ' + boxes.map(b => b.t).join(' | '));
      for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i].l >= boxes[i - 1].r, 'labels do not touch: ' + boxes[i - 1].t + ' / ' + boxes[i].t);
      assert.match((await fig.locator('.bc-cap p').innerText()).replace(/\u00a0/g, ' '), /^9\. 11\. 2026\. · /, 'the caption keeps the year');
      // the exercise page's Opterećenje card says the year in its caption too (its bar labels have none)
      await closeTrends(page);
      await act(page, 'exerciseLoad', { id: 'deadlift' });
      await act(page, 'loadRange', { v: 'sve' });
      const volume = page.locator('.view .lc .bc').first();
      await volume.locator('.bc-bar').first().click();
      assert.match((await volume.locator('.bc-cap p').innerText()).replace(/\u00a0/g, ' '), /^\d{1,2}\. \d{1,2}\. 2026\. · /, 'the volume caption keeps the year');
      assert.deepEqual(errors, []);
      checks.january = boxes.length;
      await context.close();
    }
    console.log('Passed one chart style (' + engine + '): Trendovi per type, bar choice by tap/‹ ›/keys, Napredak Izvedba with rising kg, load charts with their buttons, 375/393 without overflow, words ≥ 13 px. ' + JSON.stringify(checks));
  } finally {
    await browser.close();
    await host.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
