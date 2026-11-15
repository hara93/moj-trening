/* ExerciseTrend (1.26.0): what one exercise's saved history can truthfully show, and the card that shows it (Trendovi on the
   exercise page; compact in Napredak → Izvedba).
   - One entry per TRAINING: the same exercise twice in one training (items with the same `at`) is one training.
   - The metric follows the exercise type: with kilograms the best set actually lifted (kg × reps; while the kg stays the same
     the bars draw the reps at it); bodyweight the most reps in one set (added kg is context); a timed hold the longest hold; a
     timed exercise with weight the longest set at the same kg; an own running drill its metres; breath-hold sprints the most
     sprints in one round; Kondicija and jumps without weight the reps, with a note; calm breathing a short summary, no chart.
   - The hero is the best; the change is the LATEST comparable training against the FIRST comparable one, so it can fall.
     Comparable means the same kg (or the same reps for a kg change, or the same added kg for reps); with none, no change.
   - "Prvi trening" only for the exercise's first training ever.
   No estimated kilograms, no readiness: Proc. 1RM is the app's own Epley estimate (as in Rekordi), labelled as one.
   The app passes plain history items and three readers (rows, load, Epley); nothing here reads storage. */
(function (root, factory) {
  'use strict';
  var chart = typeof module === 'object' && module.exports ? require('./bar-chart.js') : root.BarChart;
  var api = factory(chart);
  if (root) root.ExerciseTrend = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : null, function (BarChart) {
  'use strict';
  var DAY = 864e5, WEEK = 7 * DAY;
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function plural(n, one, few, many) { var a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; }
  function count(n, one, few, many) { return n + ' ' + plural(n, one, few, many); }
  function num(v) { return String(Math.round(v * 100) / 100).replace('.', ','); }
  function thou(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function dec1(v) { return String(Math.round(v * 10) / 10).replace('.', ','); }
  function secs(v) { v = Math.round(v); return v < 120 ? v + ' s' : Math.floor(v / 60) + ' min' + (v % 60 ? ' ' + (v % 60) + ' s' : ''); }
  function metres(v) { return v >= 1000 ? dec1(v / 1000) + ' km' : thou(v) + ' m'; }
  function tonnes(v) { return v >= 1000 ? dec1(v / 1000) + ' t' : thou(v) + ' kg'; }
  // "9. 11." (with the year when it is not the year of `now`); spoken always with the year
  function date(t, now) { var d = new Date(t), y = new Date(now == null ? Date.now() : now).getFullYear(); return d.getDate() + '. ' + (d.getMonth() + 1) + '.' + (d.getFullYear() !== y ? ' ' + d.getFullYear() + '.' : ''); }
  // the bar label under the chart: day and month only, so labels never run into each other (the caption has the year)
  function dm(t) { var d = new Date(t); return d.getDate() + '. ' + (d.getMonth() + 1) + '.'; }
  function spokenDate(t) { var d = new Date(t); return d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear() + '.'; }

  // one entry per training, oldest first: the rows done on all sides, the rows done on one side only (shown in the table,
  // never counted), the summed load and the best Epley estimate. o: { measure, from, rowsOf, loadOf, e1Of }
  function sessions(items, o) {
    o = o || {};
    // oldest first; items of one training keep their order in it (a stable sort)
    var all = (Array.isArray(items) ? items : []).filter(function (x) { return x && typeof x.at === 'number' && !x.historySetsUnknown && !x.skipped; })
      .slice().sort(function (a, b) { return a.at - b.at; });
    var newest = all.filter(function (x) { return x.at === all[all.length - 1].at; })[0];
    var m = o.measure || (newest && newest.measure), by = new Map(), out = [];
    all.filter(function (x) { return x.measure === m && (o.from == null || x.at >= o.from); }).forEach(function (x) {
      var s = by.get(x.at);
      if (!s) { s = { at: x.at, measure: x.measure, items: 0, rows: [], part: [], sides: false, e1: 0, load: { kg: 0, reps: 0, secs: 0, m: 0, hsr: 0 } }; by.set(x.at, s); out.push(s); }
      var full = x.sides ? 2 : 1, L = o.loadOf ? o.loadOf(x) || {} : {}, e = o.e1Of ? o.e1Of(x) : null;
      s.items++; s.sides = s.sides || !!x.sides;
      var xr = (o.rowsOf ? o.rowsOf(x) : null) || [];
      // an unknown kg (edited away, or a gap in a kg list) is not 0 kg: such a training is never counted as one without load
      if (x.historyKgUnknown || (Object.prototype.hasOwnProperty.call(x, 'kgList') && xr.some(function (r) { return r.kg === null; }))) s.kgGap = true;
      xr.forEach(function (r) { if (r.sides === full) s.rows.push(r); else if (r.sides > 0) s.part.push(r); });
      for (var k in s.load) s.load[k] += L[k] || 0;
      if (e && e.v > s.e1) s.e1 = e.v;
    });
    return out.filter(function (s) { return s.rows.length; });
  }
  // how many trainings have this exercise at all (any measure, an unknown set count too; skipped ones are not in the history),
  // ever and from `from` on: "Prvi trening" and the empty texts count these, never only the trainings the chart can draw
  function counts(items, from) {
    var ever = new Set(), inP = new Set();
    (Array.isArray(items) ? items : []).forEach(function (x) { if (!x || typeof x.at !== 'number' || x.skipped) return; ever.add(x.at); if (from == null || x.at >= from) inP.add(x.at); });
    return { total: ever.size, inPeriod: inP.size };
  }
  // what kind of progress the exercise can truthfully show. ex: { cat, breath ('calm'|'sprint'|''), run, kg (kind or ''), measure }
  function type(ex, list, measure) {
    ex = ex || {}; list = list || [];
    if (ex.breath === 'calm') return 'calm';
    if (ex.breath === 'sprint') return 'sprints';
    if (ex.run) return 'run';
    var kg = list.some(function (s) { return s.rows.some(function (r) { return r.kg > 0; }); }), drill = ex.cat === 'Kondicija' || ex.cat === 'Aktivacija';
    if (((list.length && list[list.length - 1].measure) || measure || ex.measure) === 'time') return drill ? 'timed' : kg ? 'carry' : 'hold';
    if (ex.cat === 'Kondicija' || ex.cat === 'Eksplozivnost') return kg ? 'weight' : 'count';
    if (!ex.kg) return 'reps';
    return kg || !list.length ? 'weight' : 'reps';
  }
  // the training's best for the chart
  function best(t, s) {
    var b = null;
    if (t === 'weight') { s.rows.forEach(function (r) { if (r.kg > 0 && r.reps > 0 && (!b || r.kg > b.kg || (r.kg === b.kg && r.reps > b.reps))) b = r; }); return b && { v: b.kg, kg: b.kg, reps: b.reps, rir: b.rir, failed: b.failed }; }
    if (t === 'reps') { s.rows.forEach(function (r) { if (r.reps > 0 && (!b || r.reps > b.reps || (r.reps === b.reps && (r.kg || 0) > (b.kg || 0)))) b = r; }); return b && { v: b.reps, reps: b.reps, rir: b.rir, kg: b.kg || 0 }; }
    if (t === 'hold' || t === 'carry') { s.rows.forEach(function (r) { if (r.sec > 0 && (!b || r.sec > b.sec || (r.sec === b.sec && (r.kg || 0) > (b.kg || 0)))) b = r; }); return b && { v: b.sec, sec: b.sec, kg: b.kg || 0, sir: b.sir }; }
    if (t === 'timed') return s.load.secs > 0 ? { v: s.load.secs } : null;
    if (t === 'run') return s.load.m > 0 ? { v: s.load.m } : null;
    if (t === 'sprints') { var top = Math.max.apply(null, [0].concat(s.rows.map(function (r) { return r.reps || 0; }))); return top > 0 ? { v: top } : null; }
    if (t === 'calm') { var sec = s.rows.reduce(function (a, r) { return a + (r.sec || 0) * (r.sides || 1); }, 0); return sec > 0 ? { v: sec } : null; }
    return s.load.reps > 0 ? { v: s.load.reps } : null;
  }
  function range(list, unit) {
    var v = list.filter(function (x) { return x != null; });
    if (!v.length) return null;
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    return (lo === hi ? String(lo) : lo + '–' + hi) + (unit || '');
  }
  function tile(label, text) { return { label: label, text: String(text) }; }
  function maxOf(list) { return Math.max.apply(null, [0].concat(list)); }

  // the view model of the card. o: { sessions (in the period, oldest first), total (trainings ever with this exercise, from
  // counts()), inPeriod (trainings with it in the period), now, period (e.g. 'zadnjih 30 dana' or ''), compact, chips, weekStart }
  function model(ex, o) {
    ex = ex || {}; o = o || {};
    var now = o.now == null ? Date.now() : o.now, list = o.sessions || [], t = type(ex, list, ex.measure), compact = !!o.compact;
    var total = o.total == null ? list.length : o.total, inP = o.period ? ' · ' + o.period : '';
    var inPer = o.inPeriod == null ? (o.period ? list.length : total) : o.inPeriod;
    var vm = { type: t, compact: compact, chips: o.chips || null };
    var d = function (at) { return date(at, now); };
    var one = function () { return total === 1 ? 'Prvi trening s ovom vježbom. Graf se crta od drugog treninga.' : o.period && inPer === 1 ? 'Jedan trening u razdoblju. Odaberi dulje razdoblje za graf.' : 'Samo jedan trening ima vrijednost za graf.'; };
    var none = function () { return (inPer === 1 ? 'Za ovaj trening' : 'Za ove treninge') + ' nije zabilježena vrijednost koja se može usporediti.'; };
    if (!list.length) {
      vm.calm = !total ? 'Još nema spremljenih treninga s ovom vježbom. Nakon prvog ovdje vidiš najbolju izvedbu, a od drugog i graf.' : !inPer ? 'U odabranom razdoblju nema treninga s ovom vježbom. Odaberi dulje razdoblje.' : none();
      return vm;
    }
    var db = ex.kg === 'db', side = list.some(function (s) { return s.sides; }), ps = side ? ' po strani' : '', runM = ex.runM || 35;
    var both = [db ? 'po bučici' : '', side ? 'obje strane' : ''].filter(Boolean).join(', '), q = both ? ' (' + both + ')' : '';
    var sum = function (k) { return list.reduce(function (a, s) { return a + (s.load[k] || 0); }, 0); };
    var allRows = [].concat.apply([], list.map(function (s) { return s.rows; })), sets = allRows.length, n = list.length, lastRows = list[n - 1].rows;

    // the table: one row per training, the newest first
    var kgx = function (r) { return r.kg == null && r.reps == null ? '—' : (r.kg == null ? '—' : num(r.kg)) + '×' + (r.reps == null ? '—' : r.reps); };
    var one1 = function (r) { return t === 'weight' ? kgx(r) : t === 'hold' || t === 'carry' || t === 'timed' || t === 'calm' ? (r.sec == null ? '—' : r.sec) + ' s' : String(r.reps == null ? '—' : r.reps); };
    var joinV = function (rows, k) { return rows.map(function (r) { return r[k] == null ? '—' : num(r[k]); }).join(' / '); };
    var hist = { title: 'Treninzi', caption: 'Treninzi s ovom vježbom, novije prvo', what: t === 'calm' ? 'Trajanje' : 'Serije', show: 4, rows: [] };
    if (t === 'weight' || t === 'reps') hist.extra = 'RIR'; else if (t === 'hold') hist.extra = 'Rezerva';
    list.slice().reverse().forEach(function (s) {
      var rows = s.rows, kgs = rows.map(function (r) { return r.kg; }).filter(function (v, i, a) { return a.indexOf(v) === i; }), oneKg = kgs.length === 1 && kgs[0] != null;
      var main;
      if (t === 'weight') main = oneKg ? num(kgs[0]) + ' kg · ' + joinV(rows, 'reps') + ' pon.' : rows.map(kgx).join(' / ');
      else if (t === 'reps' || t === 'count') main = joinV(rows, 'reps') + ' pon.' + (oneKg && kgs[0] > 0 ? ' · +' + num(kgs[0]) + ' kg' : '');
      else if (t === 'hold' || t === 'timed') main = joinV(rows, 'sec') + ' s';
      else if (t === 'carry') main = joinV(rows, 'sec') + ' s' + (oneKg ? ' · ' + num(kgs[0]) + ' kg' : '');
      else if (t === 'run') main = thou(s.load.m) + ' m · ' + count(rows.length, 'serija', 'serije', 'serija');
      else if (t === 'sprints') main = joinV(rows, 'reps') + ' sprinteva';
      else main = Math.round(((best('calm', s) || {}).v || 0) / 60) + ' min';
      if (['calm', 'run', 'sprints'].indexOf(t) === -1) main += ps;
      if (s.part.length) main += ' · ' + s.part.map(function (r) { return (t === 'weight' && oneKg && r.kg === kgs[0] ? String(r.reps == null ? '—' : r.reps) : one1(r)) + ' (jedna strana)'; }).join(' / ');
      var extra = '';
      if (hist.extra === 'RIR' && rows.some(function (r) { return r.rir != null; })) extra = rows.map(function (r) { return r.rir == null ? '—' : r.rir; }).join(' / ');
      else if (hist.extra === 'Rezerva' && rows.some(function (r) { return r.sir != null; })) extra = rows.map(function (r) { return r.sir == null ? '—' : r.sir; }).join(' / ') + ' s';
      hist.rows.push({ date: d(s.at), main: main, flag: rows.some(function (r) { return r.failed; }) ? 'zadnja neuspjela' : '', extra: extra });
    });
    vm.history = hist;

    // the hero and the change: the best in the hero; the change is the latest comparable training against the first one
    var pts = list.map(function (s) { return { s: s, t: s.at, b: best(t, s) }; }).filter(function (p) { return p.b; });
    var left = list.filter(function (s) { return !best(t, s); });
    var noKg = t === 'weight' ? left.filter(function (s) { return !s.kgGap && s.rows.some(function (r) { return r.reps > 0 && !(r.kg > 0); }); }).length : 0;
    // a recorded 0 is a value, not a missing one; trainings the list never had (an unknown set count, one side only, another
    // measure) are counted from inPeriod
    var secK = ['hold', 'carry', 'timed', 'calm'].indexOf(t) !== -1, zero = left.filter(function (s) { return s.rows.every(function (r) { return (secK ? r.sec : r.reps) === 0; }); }).length;
    var other = left.length - noKg - zero + Math.max(0, inPer - n);
    var leftNotes = [noKg ? 'Graf ne prikazuje treninge bez tereta (' + noKg + ').' : '', zero ? 'Graf ne prikazuje treninge s 0 ' + (secK ? 's' : 'ponavljanja') + ' (' + zero + ').' : '', other ? 'Graf ne prikazuje treninge bez vrijednosti koja se može usporediti (' + other + ').' : ''];
    if (!pts.length) { vm.calm = none(); return vm; }
    var better = function (a, b) { return t === 'weight' ? (b.b.kg > a.b.kg || (b.b.kg === a.b.kg && b.b.reps > a.b.reps)) : b.b.v > a.b.v; };
    var latestHero = ['count', 'calm', 'timed', 'run'].indexOf(t) !== -1, L = pts[pts.length - 1];
    var H = latestHero ? L : pts.reduce(function (a, p) { return better(p, a) ? a : p; }), before = pts.slice(0, -1);
    var kgU = db ? 'kg po bučici' : 'kg', lead = L === H ? '' : 'Zadnji put, ', since = function (p) { return 'od ' + d(p.t); };
    var rir = function (a, b) { return a != null && b != null && a !== b ? ' · RIR ' + a + ' → ' + b : ''; };
    var diff = function (x, unit, label) { return { dir: Math.sign(x), text: num(Math.abs(x)) + ' ' + unit, label: label, spoken: x > 0 ? '(porast)' : x < 0 ? '(pad)' : '(isto)' }; };
    var changeNote = '';
    var find = function (f) { for (var i = 0; i < before.length; i++) if (f(before[i])) return before[i]; return null; };
    if (t === 'weight') {
      vm.hero = { text: num(H.b.kg) + ' kg', extra: '× ' + H.b.reps, label: 'Najbolja serija · ' + d(H.t) + [db ? 'po bučici' : '', side ? 'po strani' : ''].filter(Boolean).map(function (w, i) { return (i ? ', ' : ' · ') + w; }).join('') + inP };
      // the earliest earlier training with the same kg (→ reps) or the same reps (→ kg)
      var P = [find(function (p) { return p.b.kg === L.b.kg; }), find(function (p) { return p.b.reps === L.b.reps; })].filter(Boolean).sort(function (a, b) { return a.t - b.t; })[0];
      if (P && P.b.reps === L.b.reps) vm.change = diff(L.b.kg - P.b.kg, 'kg', lead + since(P) + ' · oba puta ' + L.b.reps + ' pon.' + rir(P.b.rir, L.b.rir));
      else if (P) vm.change = diff(L.b.reps - P.b.reps, 'pon.', lead + 'na ' + num(L.b.kg) + ' kg, ' + since(P) + rir(P.b.rir, L.b.rir));
      else if (before.length) changeNote = 'Zadnji put ' + num(L.b.kg) + ' kg × ' + L.b.reps + ' (' + d(L.t) + '): prije toga nema treninga s istim kg ni istim brojem ponavljanja, pa nema usporedbe.';
    } else if (t === 'reps') {
      vm.hero = { text: H.b.reps + ' pon.', label: 'Najviše u seriji · ' + d(H.t) + (H.b.kg > 0 ? ' · +' + num(H.b.kg) + ' kg' : '') + ps + inP };
      var R = find(function (p) { return p.b.kg === L.b.kg; });
      if (R) vm.change = diff(L.b.reps - R.b.reps, 'pon.', lead + since(R) + (L.b.kg > 0 ? ' · oba puta +' + num(L.b.kg) + ' kg' : '') + rir(R.b.rir, L.b.rir));
      else if (before.length) changeNote = 'Zadnji put ' + (L.b.kg > 0 ? 's +' + num(L.b.kg) + ' kg' : 'bez tereta') + ': prije toga nema treninga s istim teretom, pa nema usporedbe.';
    } else if (t === 'hold' || t === 'carry') {
      vm.hero = t === 'hold' ? { text: H.b.sec + ' s', label: 'Najdulji izdržaj · ' + d(H.t) + ps + inP } : { text: H.b.sec + ' s', extra: '× ' + num(H.b.kg) + ' kg', label: 'Najdulja serija · ' + d(H.t) + inP };
      var T = find(function (p) { return p.b.kg === L.b.kg; });
      if (T) vm.change = diff(L.b.sec - T.b.sec, 's', lead + (t === 'carry' ? 'na ' + num(L.b.kg) + ' kg, ' : '') + since(T));
      else if (before.length) changeNote = 'Zadnji put ' + L.b.sec + ' s' + (L.b.kg > 0 ? ' s ' + num(L.b.kg) + ' kg' : '') + ': prije toga nema treninga s istim teretom, pa nema usporedbe.';
    } else if (t === 'sprints') {
      vm.hero = { text: count(H.b.v, 'sprint', 'sprinta', 'sprinteva'), label: 'Najviše u jednoj rundi · ' + d(H.t) + inP };
      if (before.length) { var x = L.b.v - pts[0].b.v; vm.change = diff(x, plural(Math.abs(x), 'sprint', 'sprinta', 'sprinteva'), lead + since(pts[0])); }
    } else if (t === 'timed') vm.hero = { text: secs(L.b.v), label: 'Ukupno vrijeme zadnji put · ' + d(L.t) };
    else if (t === 'run') vm.hero = { text: thou(L.b.v) + ' m', label: 'Količina zadnji put · ' + d(L.t) };
    else if (t === 'count') vm.hero = { text: L.b.v + ' pon. ukupno', label: 'Zadnji trening · ' + d(L.t) };
    else vm.hero = { text: Math.round(L.b.v / 60) + ' min', label: 'Zadnji put · ' + d(L.t) };

    // the bars (calm breathing has none)
    var valueOf = function (p) {
      var b = p.b;
      if (t === 'weight') return num(b.kg) + ' kg × ' + b.reps + (db ? ' po bučici' : '') + (b.failed ? ' · neuspjela' : b.rir != null ? ' · RIR ' + b.rir : '');
      if (t === 'reps') return b.reps + ' pon. u najboljoj seriji' + (b.kg > 0 ? ' · +' + num(b.kg) + ' kg' : '') + (b.rir != null ? ' · RIR ' + b.rir : '');
      if (t === 'hold') return 'najdulje ' + b.sec + ' s' + ps + (b.sir != null ? ' · rezerva ' + b.sir + ' s' : '');
      if (t === 'carry') return b.sec + ' s × ' + num(b.kg) + ' kg';
      if (t === 'timed') return 'ukupno ' + secs(b.v);
      if (t === 'run') { var k = p.s.measure === 'time' ? p.s.rows.length * (p.s.sides ? 2 : 1) : p.s.load.reps; return thou(b.v) + ' m (' + k + ' × ' + runM + ' m)'; }
      if (t === 'sprints') return 'najviše ' + b.v + ' u rundi · ukupno ' + p.s.load.reps;
      return b.v + ' pon. ukupno';
    };
    if (t !== 'calm') {
      var shown = BarChart.recent(pts).shown, sameKg = t === 'weight' && shown.every(function (p) { return p.b.kg === shown[0].b.kg; });
      vm.bars = pts.map(function (p, i) {
        var prev = pts[i - 1], gap = prev && p.t - prev.t > 14 * DAY ? ' · nakon ' + Math.round((p.t - prev.t) / WEEK) + ' tj. pauze' : '', val = valueOf(p) + gap;
        return { v: sameKg ? p.b.reps : p.b.v, date: dm(p.t), cap: d(p.t) + ' · ' + val, spoken: spokenDate(p.t) + ' · ' + val, cells: [d(p.t), val], gap: !!gap };
      });
      vm.chartTitle = { weight: sameKg ? 'Ponavljanja na ' + num(shown[0].b.kg) + ' ' + kgU + ', najbolja serija' : 'Najteža serija po treningu, ' + kgU, reps: 'Najviše ponavljanja u seriji', hold: 'Najdulji izdržaj po treningu, s', carry: 'Najdulja serija po treningu, s', timed: 'Ukupno vrijeme po treningu, s', run: 'Metri po treningu', sprints: 'Najviše sprinteva u jednoj rundi', count: 'Ponavljanja po treningu' }[t];
      vm.chartLabel = vm.chartTitle + ', ' + count(shown.length, 'trening', 'treninga', 'treninga') + '. Odaberi stupac dodirom ili strelicama' + (compact ? '.' : '; svi su treninzi i u tablici ispod.');
      var drawn = vm.bars.slice(-shown.length);
      vm.chartNotes = [drawn.length > 1 && drawn.every(function (b) { return b.v === drawn[0].v; }) ? 'Svaki put isto.' : ''].concat(leftNotes);
    }
    if (pts.length === 1 && t !== 'calm') {
      vm.change = null; vm.bars = [];
      // "s teretom" only when every training left out was one without load; otherwise every note is said
      vm.calm = n === 1 ? one() : (((noKg && !zero && !other) ? 'Samo jedan trening s teretom. ' : 'Samo jedan trening ima vrijednost za graf. ') + leftNotes.filter(Boolean).join(' ')).trim();
    }
    // four true tiles per type; labels that read right with any number
    var canE1 = t === 'weight' && !!ex.kg && ex.cat !== 'Eksplozivnost' && ex.cat !== 'Kondicija';
    var e1 = canE1 ? maxOf(list.map(function (s) { return s.e1 || 0; })) : 0;
    var maxKg = maxOf(allRows.map(function (r) { return r.kg || 0; })), rirs = range(lastRows.map(function (r) { return r.rir; })), sirs = range(lastRows.map(function (r) { return r.sir; }), ' s');
    var avgSet = function () { return secs(allRows.reduce(function (a, r) { return a + (r.sec || 0); }, 0) / Math.max(1, sets)); };
    var bestV = maxOf(pts.map(function (p) { return p.b.v; }));
    if (t === 'weight') vm.tiles = [e1 ? tile('Proc. 1RM' + (db ? ', po bučici' : ''), '≈' + num(Math.round(e1 * 2) / 2) + ' kg') : tile('Najveći teret', num(maxKg) + ' kg'), tile('Ukupno tereta' + q, tonnes(sum('kg'))), tile('Ponavljanja' + (side ? ' (obje strane)' : ''), thou(sum('reps'))), tile('RIR zadnji put', rirs || '—')];
    else if (t === 'reps') vm.tiles = [tile('Ponavljanja' + (side ? ' (obje strane)' : ''), thou(sum('reps'))), tile('RIR zadnji put', rirs || '—'), tile('Broj serija', sets), tile('Prosjek po treningu', dec1(sum('reps') / n) + ' pon.')];
    else if (t === 'hold') vm.tiles = [tile('Ukupno vrijeme' + (side ? ' (obje strane)' : ''), secs(sum('secs'))), tile('Rezerva zadnji put', sirs || '—'), tile('Broj serija', sets), tile('Prosjek po seriji', avgSet())];
    else if (t === 'carry') vm.tiles = [tile('Ukupno vrijeme', secs(sum('secs'))), tile('Najveći teret', num(maxKg) + ' kg'), tile('Broj serija', sets), tile('Prosjek po seriji', avgSet())];
    else if (t === 'timed') vm.tiles = [tile('Ukupno vrijeme', secs(sum('secs'))), tile('Prosjek po treningu', secs(sum('secs') / n)), tile('Broj serija', sets), tile('Najdulja serija', maxOf(allRows.map(function (r) { return r.sec || 0; })) + ' s')];
    else if (t === 'run') { var hsr = sum('hsr'), m = sum('m'); vm.tiles = [tile('Ukupno trčanja', metres(m)), tile('Najviše u treningu', metres(bestV)), hsr > 0 && hsr !== m ? tile('Brzo trčanje', metres(hsr)) : tile('Broj serija', sets), tile('Prosjek po treningu', metres(m / n))]; }
    else if (t === 'sprints') vm.tiles = [tile('Sprintevi ukupno', thou(sum('reps'))), tile('Trčanja (procjena)', '≈' + metres(sum('m'))), tile('Broj rundi', sets), tile('Prosjek po rundi', dec1(sum('reps') / Math.max(1, sets)))];
    else if (t === 'count') vm.tiles = [tile('Ponavljanja', thou(sum('reps'))), tile('Prosjek po treningu', dec1(sum('reps') / n) + ' pon.'), tile('Broj serija', sets), tile('Najviše u treningu', bestV + ' pon.')];
    else {
      var mins = function (s) { return Math.round(((best('calm', s) || {}).v || 0) / 60); }, all = list.reduce(function (a, s) { return a + mins(s); }, 0);
      var wk = list.filter(function (s) { return o.weekStart != null && s.at >= o.weekStart; }).reduce(function (a, s) { return a + mins(s); }, 0);
      vm.tiles = [tile('Ukupno', all + ' min'), tile('Prosjek', dec1(all / n) + ' min'), tile('Ovaj tjedan', wk + ' min'), tile('Najdulje', maxOf(list.map(mins)) + ' min')];
    }
    // one short, true note per type
    var explo = ex.cat === 'Eksplozivnost' || ex.cat === 'Kondicija';
    vm.note = {
      weight: explo ? 'Graf pokazuje najteži teret po treningu. Visina i brzina se ne bilježe.' : 'Najbolja serija je najteža serija s barem jednim ponavljanjem. Proc. 1RM je procjena iz tvojih serija (Epley, najviše 10 pon.), kao u Rekordima' + (o.period ? ', ali samo iz odabranog razdoblja.' : '.'),
      reps: 'Najviše ponavljanja u jednoj seriji, sa svim stranama odrađenima. Promjena uspoređuje samo treninge s istim dodatnim teretom.',
      hold: 'Najdulja serija bez prekida. Promjena je zadnji trening prema prvom.',
      carry: 'Napredak se uspoređuje samo na istom teretu.',
      timed: 'Za ovu vježbu brzina i udaljenost se ne bilježe, pa graf pokazuje samo ukupno vrijeme.',
      run: (pts[0].s.measure === 'time' ? 'Metri su serije × ' : 'Metri su ponavljanja × ') + runM + ' m. Količina ovisi o tome koliko serija zadaš, pa ovdje nema strelice napretka.',
      sprints: 'Najviše sprinteva u jednoj rundi pokazuje koliko dugo izdržiš bez daha. Metri su procjena, oko ' + runM + ' m po sprintu, kao u Opterećenju.',
      count: ex.cat === 'Eksplozivnost' ? 'Kod skokova i bacanja napredak je visina, brzina ili teža varijanta. To se ne bilježi, pa graf pokazuje samo ponavljanja.' : 'Za ovu vježbu ne bilježi se vrijeme ni udaljenost, pa graf pokazuje samo odrađena ponavljanja.',
      calm: ''
    }[t];
    if (t === 'calm') vm.calm = 'Disanje se ne broji kao opterećenje, pa ovdje nema grafa napretka.';
    if (changeNote) vm.note = changeNote + ' ' + vm.note;
    return vm;
  }

  // ---- the card: period · hero · chart (or a calm note) · tiles · table · note ----
  function nums(text) { return String(text).split(/(\d[\d.,]*)/).map(function (x, i) { return i % 2 ? '<strong>' + esc(x) + '</strong>' : esc(x); }).join(''); }
  function units(text) { return String(text).split(/([A-Za-zčćžšđČĆŽŠĐ][A-Za-zčćžšđČĆŽŠĐ.]*)/).map(function (x, i) { return i % 2 ? '<small>' + esc(x) + '</small>' : esc(x); }).join(''); }
  function hero(vm) {
    var h = vm.hero, c = vm.change;
    if (!h) return '';
    var dir = c ? c.dir > 0 ? 'up' : c.dir < 0 ? 'down' : 'same' : '';
    return '<div class="xt-hero"><div class="xt-hero-main"><p class="xt-big">' + nums(h.text) + (h.extra ? ' <span class="xt-x">' + esc(h.extra) + '</span>' : '') + '</p>' +
      '<p class="xt-label">' + esc(h.label) + '</p></div>' +
      (c ? '<div class="xt-hero-change" data-dir="' + dir + '"><p class="xt-big xt-change"><span aria-hidden="true">' + (c.dir > 0 ? '↑' : c.dir < 0 ? '↓' : '=') + '</span>' + nums(c.text) + '</p>' +
        '<p class="xt-label">' + esc(c.label) + '</p><span class="xt-sr">' + esc(c.spoken || '') + '</span></div>' : '') + '</div>';
  }
  function chips(vm) {
    if (!vm.chips || !vm.chips.length) return '';
    return '<div class="tl-range-tabs xt-range" role="group" aria-label="Razdoblje">' + vm.chips.map(function (c) {
      return '<button type="button" data-a="' + esc(c.action || 'trendRange') + '" data-v="' + esc(c.v) + '" data-id="' + esc(c.id || '') + '" aria-pressed="' + !!c.pressed + '" aria-label="' + esc(c.spoken) + '">' + esc(c.label) + ' <span>' + esc(c.count) + '</span></button>';
    }).join('') + '</div>';
  }
  function tiles(vm) {
    var list = (vm.tiles || []).slice(0, vm.compact ? 2 : 4);
    if (!list.length) return '';
    return '<dl class="xt-tiles">' + list.map(function (x) { return '<div><dt>' + esc(x.label) + '</dt><dd>' + units(x.text) + '</dd></div>'; }).join('') + '</dl>';
  }
  function history(vm) {
    var h = vm.history;
    if (!h || !h.rows.length) return '';
    var head = '<thead><tr><th scope="col">Datum</th><th scope="col">' + esc(h.what) + '</th>' + (h.extra ? '<th scope="col">' + esc(h.extra) + '</th>' : '') + '</tr></thead>';
    var row = function (r) { return '<tr><th scope="row">' + esc(r.date) + '</th><td>' + esc(r.main) + (r.flag ? ' <em>' + esc(r.flag) + '</em>' : '') + '</td>' + (h.extra ? '<td>' + esc(r.extra || '—') + '</td>' : '') + '</tr>'; };
    var first = h.rows.slice(0, h.show), rest = h.rows.slice(h.show);
    return '<section class="xt-history"><h2>' + esc(h.title) + '</h2>' +
      '<table><caption class="xt-sr">' + esc(h.caption) + '</caption>' + head + '<tbody>' + first.map(row).join('') + '</tbody></table>' +
      (rest.length ? '<details class="xt-more"><summary>Još ' + rest.length + ' ' + plural(rest.length, 'trening', 'treninga', 'treninga') + '</summary><table><caption class="xt-sr">' + esc(h.caption) + ' (stariji)</caption>' + head + '<tbody>' + rest.map(row).join('') + '</tbody></table></details>' : '') + '</section>';
  }
  function card(vm) {
    vm = vm || {};
    var bars = vm.bars && vm.bars.length > 1 ? BarChart.render({ bars: vm.bars, title: vm.chartTitle, label: vm.chartLabel, notes: vm.chartNotes, restWhere: vm.compact ? '' : 'svi su u tablici', table: vm.compact ? { caption: vm.chartTitle, head: ['Datum', 'Najbolje'] } : false }) : '';
    var calm = vm.calm ? '<div class="xt-calm"><p>' + esc(vm.calm) + '</p></div>' : '';
    return '<div class="xt' + (vm.compact ? ' xt-compact' : '') + '" data-trend-type="' + esc(vm.type || '') + '">' + chips(vm) + hero(vm) + (bars || calm) + tiles(vm) +
      (vm.compact ? '' : history(vm) + (vm.note ? '<p class="xt-note">' + esc(vm.note) + '</p>' : '')) + '</div>';
  }
  return { sessions: sessions, counts: counts, type: type, best: best, model: model, card: card, date: date };
});
