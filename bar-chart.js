/* BarChart (1.26.0): the one chart of the app for values over time. Rounded bars in the app's blue gradient (the Moj pregled
   day bars) stand on a flat solid baseline, with a light dashed grid and round axis values on the right. Date labels are
   counted back from the last bar. At most MAX bars are drawn; the rest stay in the table. An average line (with its label)
   is drawn over the bars, so a tall bar never hides its value.
   Three modes:
   - 'select' (default): every bar is a button and the bars are one Tab stop (←/→, Home/End). A tap, ‹ › or a key chooses a
     bar and the caption under the chart says its value and date (role="status"). A visually hidden table holds every value.
   - 'buttons': every bar is the host's own button (its data-* attributes and label), e.g. Napor treninga's day details.
   - 'static': a picture with one accessible name (role="img"); the host shows the numbers next to it.
   Presentation only: the host gives the values and every text; nothing here reads the app's data. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (root) root.BarChart = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  var MAX = 8, uid = 0;
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function finite(n) { return typeof n === 'number' && Number.isFinite(n); }
  function num(v) { return new Intl.NumberFormat('hr-HR', { maximumFractionDigits: 1 }).format(v); }
  // 3 to 5 round steps from 0 whose top is the closest to the maximum: 60 → 0/20/40/60, 110 → 0/25/…/125, 12 → 0/3/…/12.
  // Counts (ints) only get whole steps. The top is never below the maximum, so no bar leaves the plot.
  function axis(max, ints) {
    if (!(max > 0)) return { top: 1, ticks: [0, 1] };
    var p = Math.pow(10, Math.floor(Math.log10(max))), best = null, nice = { 1: 0, 2: 0, 5: 0, 2.5: .01, 1.5: .08, 3: .08 };
    [p / 10, p].forEach(function (q) {
      [1, 1.5, 2, 2.5, 3, 5].forEach(function (m) {
        var s = Math.round(m * q * 1e6) / 1e6;
        if (!(s > 0) || (ints && s % 1)) return;
        var n = Math.ceil(max / s - 1e-9);
        if (n < 3 || n > 5) return;
        var score = n * s / max + nice[m];
        if (!best || score < best.score - 1e-9 || (Math.abs(score - best.score) < 1e-9 && n > best.n)) best = { s: s, n: n, score: score };
      });
    });
    if (!best) { var s0 = ints ? Math.max(1, Math.ceil(max / 4)) : max / 4; best = { s: s0, n: Math.max(1, Math.ceil(max / s0 - 1e-9)) }; }
    var ticks = [];
    for (var k = 0; k <= best.n; k++) ticks.push(Math.round(k * best.s * 100) / 100);
    return { top: Math.round(best.n * best.s * 100) / 100, ticks: ticks };
  }
  // the bars a chart draws: the last MAX (oldest first); hidden = how many older ones only the table shows
  function recent(list, max) {
    list = Array.isArray(list) ? list : [];
    max = max || MAX;
    return { shown: list.slice(-max), hidden: Math.max(0, list.length - max), total: list.length };
  }
  // which date labels show: up to 6 bars every one; above that every other one counted back from the last, the bar after a
  // break, and always the chosen bar (its neighbours step aside so two labels never touch). every: the charts without a
  // caption ('buttons', 'static'), where the label is the only date you see: above 6 bars the in-between labels are 'on alt'
  // and charts.css shows them once the row is wide enough for all (a container query; without one they stay hidden)
  function dateStates(bars, sel, every) {
    var n = bars.length, last = n - 1, all = n <= 6, base = bars.map(function (b, i) { return all || (last - i) % 2 === 0; });
    if (every && !all) return base.map(function (on, i) { return i === sel ? 'sel' : on ? 'on' : 'on alt'; });
    if (!all) bars.forEach(function (b, i) { if (b.gap && !base[i] && i !== last && i + 1 !== last) { base[i] = true; if (i > 0) base[i - 1] = false; if (i < last) base[i + 1] = false; } });
    return base.map(function (on, i) { return i === sel ? 'sel' : on && (all || Math.abs(i - sel) !== 1) ? 'on' : ''; });
  }
  // a number keeps its unit on the same line in the caption ("1 km", "5,6 t", "4 tj."): a no-break space after a digit
  function nb(s) { return String(s == null ? '' : s).replace(/(\d) (?=[^\s\d·×–\-])/g, '$1\u00a0'); }
  function attrs(o) {
    return Object.keys(o || {}).map(function (k) { return o[k] == null || o[k] === false ? '' : ' ' + k + '="' + esc(o[k]) + '"'; }).join('');
  }
  function total(b) { return Array.isArray(b.segs) ? b.segs.reduce(function (a, s) { return a + (finite(s.v) && s.v > 0 ? s.v : 0); }, 0) : finite(b.v) && b.v > 0 ? b.v : 0; }
  function fill(b, top, cls) {
    var v = total(b);
    if (!(v > 0)) return '';
    var h = Math.max(1.5, Math.min(100, v / top * 100)).toFixed(2), segs = '';
    if (Array.isArray(b.segs)) segs = b.segs.filter(function (s) { return s.v > 0; }).map(function (s) {
      return '<span class="bc-seg' + (s.cls ? ' ' + esc(s.cls) : '') + '" style="flex:' + s.v + ' 1 0"></span>';
    }).join('');
    return '<span class="bc-fill' + (segs ? ' bc-stack' : '') + (cls ? ' ' + esc(cls) : '') + '" style="height:' + h + '%">' + segs + '</span>';
  }
  // the chart; vm: { bars:[{ v | segs:[{v,cls}], date, cap, spoken, cells, gap, mark, cur, attrs }], mode, title, label, id,
  // cls, barsCls, fillCls, selected, avg:{v,text}, unit, ints, height, notes, unitWord, restWhere, table:{caption,head}|false }
  function render(vm) {
    vm = vm || {};
    var all = (Array.isArray(vm.bars) ? vm.bars : []).filter(function (b) { return b && (finite(b.v) || Array.isArray(b.segs)); });
    if (!all.length) return '';
    var mode = vm.mode === 'buttons' || vm.mode === 'static' ? vm.mode : 'select', w = recent(all, vm.max), bars = w.shown, n = bars.length;
    var vals = bars.map(total), max = Math.max.apply(null, vals.concat(vm.avg && vm.avg.v > 0 ? [vm.avg.v] : []));
    var ints = vm.ints != null ? !!vm.ints : vals.every(function (v) { return v % 1 === 0; });
    var ax = axis(max, ints), sel = finite(vm.selected) ? Math.max(0, Math.min(n - 1, vm.selected - w.hidden)) : n - 1;
    var titleId = 'bc-' + (++uid), st = dateStates(bars, sel, mode !== 'select'), marked = bars.some(function (b) { return b.mark != null && b.mark !== ''; });
    var grid = ax.ticks.map(function (t) { return '<span style="bottom:' + (t / ax.top * 100).toFixed(2) + '%"><b>' + esc(num(t)) + '</b></span>'; }).join('') +
      (vm.unit ? '<i>' + esc(vm.unit) + '</i>' : '');
    var avg = vm.avg && vm.avg.v > 0 ? '<div class="bc-avg" style="bottom:' + (vm.avg.v / ax.top * 100).toFixed(2) + '%" aria-hidden="true">' + (vm.avg.text ? '<b>' + esc(vm.avg.text) + '</b>' : '') + '</div>' : '';
    var cols = bars.map(function (b, i) {
      var inner = '<span class="bc-col">' + (marked ? '<span class="bc-mark">' + esc(b.mark == null ? '' : b.mark) + '</span>' : '') + fill(b, ax.top, vm.fillCls) + '</span>';
      var cls = 'bc-bar' + (b.cur ? ' bc-cur' : '') + (b.cls ? ' ' + esc(b.cls) : ''), gap = b.gap ? ' data-gap="1"' : '';
      if (mode === 'select') return '<button type="button" class="' + cls + '" data-i="' + i + '" data-cap="' + esc(nb(b.cap)) + '"' + gap +
        ' tabindex="' + (i === sel ? 0 : -1) + '"' + (i === sel ? ' aria-current="true"' : '') + ' aria-label="' + esc(b.spoken || b.cap || '') + '">' + inner + '</button>';
      if (mode === 'buttons') return '<button type="button" class="' + cls + '"' + gap + attrs(b.attrs) + '>' + inner + '</button>';
      return '<span class="' + cls + '"' + gap + '>' + inner + '</span>';
    }).join('');
    var dates = bars.map(function (b, i) { return '<span class="' + st[i] + '">' + esc(b.date || '') + '</span>'; }).join('');
    var notes = (Array.isArray(vm.notes) ? vm.notes : []).filter(Boolean);
    if (w.hidden) notes.unshift('Graf: zadnjih ' + n + ' od ' + w.total + ' ' + (vm.unitWord || 'treninga') + (vm.restWhere ? '; ' + vm.restWhere + '.' : '.'));
    var group = mode === 'static' ? '' : ' role="group" aria-label="' + esc(vm.label || vm.title || '') + '"';
    var head = '<figure class="bc' + (vm.cls ? ' ' + esc(vm.cls) : '') + (marked ? ' bc-marked' : '') + (vm.unit ? ' bc-unit' : '') + '"' + (vm.id ? ' id="' + esc(vm.id) + '"' : '') +
      ' data-mode="' + mode + '" data-sel="' + sel + '"' + (mode === 'static' ? ' role="img" aria-label="' + esc(vm.label || vm.title || '') + '"' : vm.title ? ' aria-labelledby="' + titleId + '"' : '') +
      (vm.height ? ' style="--bc-h:' + Math.round(vm.height) + 'px"' : '') + '>';
    var cap = mode === 'select' ? '<div class="bc-cap"><button type="button" class="bc-step" data-d="-1" aria-label="Prethodni"' + ' aria-disabled="' + (sel === 0) + '">‹</button>' +
      '<p role="status" aria-live="polite">' + esc(nb(bars[sel].cap)) + '</p>' +
      '<button type="button" class="bc-step" data-d="1" aria-label="Sljedeći" aria-disabled="' + (sel === n - 1) + '">›</button></div>' : '';
    var table = '';
    if (mode === 'select' && vm.table !== false) {
      var t = vm.table || {}, headCells = t.head || ['Datum', 'Vrijednost'];
      table = '<table class="bc-sr"><caption>' + esc(t.caption || vm.title || vm.label || '') + '</caption><thead><tr>' + headCells.map(function (h) { return '<th scope="col">' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        all.slice().reverse().map(function (b) { var c = Array.isArray(b.cells) ? b.cells : [b.date || '', b.cap || '']; return '<tr><th scope="row">' + esc(c[0]) + '</th>' + c.slice(1).map(function (x) { return '<td>' + esc(x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
    }
    return head + (vm.title ? '<p class="bc-title" id="' + titleId + '">' + esc(vm.title) + '</p>' : '') +
      '<div class="bc-plot"><div class="bc-grid" aria-hidden="true">' + grid + '</div>' +
      '<div class="bc-bars' + (vm.barsCls ? ' ' + esc(vm.barsCls) : '') + '"' + group + '>' + cols + '</div>' + avg + '</div>' +
      '<div class="bc-dates' + (mode !== 'select' && n > 6 ? ' n' + n : '') + '" aria-hidden="true">' + dates + '</div>' + cap +
      (notes.length ? '<p class="bc-note">' + esc(notes.join(' ')) + '</p>' : '') + table + '</figure>';
  }
  // a tap, ‹ › or a key: only the choice, the date labels and the caption change (no redraw of the screen)
  function select(fig, i, focus) {
    if (!fig || fig.getAttribute('data-mode') !== 'select') return;
    var bars = fig.querySelectorAll('.bc-bar');
    if (!bars.length) return;
    i = Math.max(0, Math.min(bars.length - 1, i));
    var data = [];
    for (var k = 0; k < bars.length; k++) {
      bars[k].tabIndex = k === i ? 0 : -1;
      if (k === i) bars[k].setAttribute('aria-current', 'true'); else bars[k].removeAttribute('aria-current');
      data.push({ gap: bars[k].hasAttribute('data-gap') });
    }
    var st = dateStates(data, i), spans = fig.querySelectorAll('.bc-dates span');
    for (var j = 0; j < spans.length; j++) spans[j].className = st[j];
    fig.setAttribute('data-sel', String(i));
    var cap = fig.querySelector('.bc-cap p');
    if (cap) cap.textContent = bars[i].getAttribute('data-cap') || '';
    var steps = fig.querySelectorAll('.bc-step');
    if (steps.length === 2) { steps[0].setAttribute('aria-disabled', String(i === 0)); steps[1].setAttribute('aria-disabled', String(i === bars.length - 1)); }
    if (focus) bars[i].focus();
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('.bc[data-mode="select"] .bc-bar, .bc[data-mode="select"] .bc-step') : null;
      if (!t) return;
      var fig = t.closest('.bc');
      ev.preventDefault();
      if (t.classList.contains('bc-step')) select(fig, Number(fig.getAttribute('data-sel')) + Number(t.getAttribute('data-d')));
      else select(fig, Number(t.getAttribute('data-i')));
    });
    // roving focus: the bars are one Tab stop; ←/→ move the choice, Home/End jump to the first or the last bar
    document.addEventListener('keydown', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.bc[data-mode="select"] .bc-bar') : null;
      if (!b) return;
      var fig = b.closest('.bc'), cur = Number(b.getAttribute('data-i')), n = fig.querySelectorAll('.bc-bar').length;
      var to = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: n - 1 }[ev.key];
      if (to == null) return;
      ev.preventDefault();
      select(fig, to, true);
    });
  }
  return { MAX: MAX, axis: axis, recent: recent, dateStates: dateStates, render: render, select: select };
});
