'use strict';
// Two-panel visuals (1536 x 1024) for the five breathing exercises: LEFT the shape the player shows (its square becomes the
// list thumbnail), RIGHT one breath cycle as a curve with the phase words. App colours only: surface, text, the chart blue gradient.
// 1.26.1. usage: node tools/build/breath_visuals.cjs <out dir>  (WEBKIT_PATH set; playwright via tools/browser/node_modules). Then turn each
// PNG into <id>.jpg (sips -s format jpeg -s formatOptions 95), review it, put its sha256 in media_sources.json and run build_media.py --own.
const fs = require('fs'), path = require('path');
const { webkit } = require(path.join(__dirname, '..', 'browser', 'node_modules', 'playwright'));
const OUT = process.argv[2];
const W = 1536, H = 1024, HALF = 768;
const C = { bg1: '#2A313C', bg2: '#20262F', text: '#E8E9EC', text2: '#A4AAB4', muted: '#676D78', track: '#3F4652', hi: '#92B8FC', lo: '#477CD5' };

const defs = `<defs>
 <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.hi}"/><stop offset="1" stop-color="${C.lo}"/></linearGradient>
 <linearGradient id="gh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.hi}"/><stop offset="1" stop-color="${C.lo}"/></linearGradient>
 <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.hi}" stop-opacity=".30"/><stop offset="1" stop-color="${C.lo}" stop-opacity="0"/></linearGradient>
 <radialGradient id="glow"><stop offset="0" stop-color="${C.hi}" stop-opacity=".22"/><stop offset="1" stop-color="${C.hi}" stop-opacity="0"/></radialGradient>
 <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.bg1}"/><stop offset="1" stop-color="${C.bg2}"/></linearGradient>
</defs>`;
const frame = inner => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}
 <rect width="${W}" height="${H}" fill="url(#bg)"/>${inner}
 <rect x="${HALF - 2}" y="0" width="4" height="${H}" fill="#F4F5F6" opacity=".55"/></svg>`;

// ---- LEFT panel shapes (centre 384, 512) ----
const cx = 384, cy = 512;
const halo = r => `<circle cx="${cx}" cy="${cy}" r="${r + 120}" fill="url(#glow)"/>`;
const disc = r => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#g)"/>`;
const ring = (r, w, op) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.hi}" stroke-width="${w}" opacity="${op}"/>`;
const arc = (r, from, to, w) => { // degrees, 0 = top, clockwise
  const p = a => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)];
  const [x1, y1] = p(from), [x2, y2] = p(to);
  return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="#F4F5F6" stroke-width="${w}" stroke-linecap="round"/>`;
};
const LEFT = {
  // calm slow breathing: the circle at full size with two soft rings (it grows and shrinks)
  'sporo-disanje': halo(230) + ring(300, 4, .25) + ring(268, 4, .4) + disc(230),
  // two inhales: the circle, then a short extra step out to the thin outer ring
  'ciklicki-uzdah': halo(220) + disc(200) + ring(252, 14, .9) + `<circle cx="${cx}" cy="${cy}" r="${226}" fill="none" stroke="${C.bg2}" stroke-width="10"/>`,
  // box breathing: the square, two sides already drawn bright, the dot at the corner
  'kvadratno-disanje': (() => {
    const s = 420, x = cx - s / 2, y = cy - s / 2;
    return halo(220) + `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="28" fill="none" stroke="${C.track}" stroke-width="18"/>` +
      `<path d="M${x} ${y + s - 28} L${x} ${y + 28} Q${x} ${y} ${x + 28} ${y} L${x + s - 28} ${y}" fill="none" stroke="url(#g)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<circle cx="${x + s - 28}" cy="${y}" r="26" fill="#F4F5F6"/>`;
  })(),
  // 4-7-8: the full circle holds still while the rim shows the hold
  'disanje-4-7-8': halo(230) + disc(230) + `<circle cx="${cx}" cy="${cy}" r="262" fill="none" stroke="${C.track}" stroke-width="12"/>` + arc(262, 0, 235, 12),
  // breath-hold sprints: start cone, the lane, the far cone
  'sprintevi-bez-daha': (() => {
    const cone = (x, y, s) => `<path d="M${x - s * .55} ${y} L${x - s * .14} ${y - s * 1.25} L${x + s * .14} ${y - s * 1.25} L${x + s * .55} ${y} Z" fill="url(#g)"/>` +
      `<rect x="${x - s * .8}" y="${y - 6}" width="${s * 1.6}" height="16" rx="8" fill="${C.lo}"/>`;
    return cone(150, 640, 110) + cone(620, 640, 110) +
      `<path d="M240 600 L520 600" stroke="#F4F5F6" stroke-width="10" stroke-dasharray="26 22" stroke-linecap="round"/>` +
      `<path d="M500 572 L540 600 L500 628" fill="none" stroke="#F4F5F6" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<text x="${cx}" y="430" text-anchor="middle" font-size="92" font-weight="700" fill="${C.text}">30–40 m</text>`;
  })(),
};

// ---- RIGHT panel: one cycle as a curve ----
const X0 = 830, X1 = 1474, BASE = 700, TOP = 300;
// segments: [kind, units, label, opts]; kind: up | top (small extra rise) | hold | down
function curve(segs) {
  const total = segs.reduce((a, s) => a + s[1], 0), k = (X1 - X0) / total;
  let x = X0, level = 0, d = `M${X0} ${BASE}`; const labels = [], ticks = [X0];
  for (const [kind, u, label, o = {}] of segs) {
    const w = u * k, from = level, to = kind === 'up' ? (o.to ?? 1) : kind === 'top' ? 1 : kind === 'down' ? 0 : level;
    const y = v => BASE - v * (BASE - TOP);
    if (kind === 'hold') d += ` L${(x + w).toFixed(1)} ${y(to).toFixed(1)}`;
    else d += ` C${(x + w * .45).toFixed(1)} ${y(from).toFixed(1)} ${(x + w * .55).toFixed(1)} ${y(to).toFixed(1)} ${(x + w).toFixed(1)} ${y(to).toFixed(1)}`;
    labels.push({ x: x + w / 2, label, o, yTop: y(Math.max(from, to)) });
    x += w; level = to; ticks.push(x);
  }
  const area = d + ` L${X1} ${BASE} Z`;
  let s = `<line x1="${X0}" y1="${BASE}" x2="${X1}" y2="${BASE}" stroke="${C.track}" stroke-width="6" stroke-linecap="round"/>`;
  s += ticks.slice(1, -1).map(t => `<line x1="${t}" y1="${TOP - 30}" x2="${t}" y2="${BASE}" stroke="${C.track}" stroke-width="4" stroke-dasharray="14 14"/>`).join('');
  s += `<path d="${area}" fill="url(#fill)"/><path d="${d}" fill="none" stroke="url(#gh)" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`;
  for (const l of labels) {
    const lines = l.label.split('\n');
    const yy = l.o.above ? l.yTop - 56 - (lines.length - 1) * 60 : BASE + 92;
    s += lines.map((t, i) => `<text x="${l.x.toFixed(1)}" y="${yy + i * 60}" text-anchor="middle" font-size="54" font-weight="${i ? 500 : 600}" fill="${i ? C.text2 : C.text}">${t}</text>`).join('');
  }
  return s;
}
const RIGHT = {
  'sporo-disanje': curve([['up', 4, 'udah'], ['down', 6, 'izdah']]),
  'ciklicki-uzdah': curve([['up', 3, 'udah', { to: .78 }], ['top', 1, 'još malo', { above: true }], ['down', 6, 'dugi izdah']]),
  'kvadratno-disanje': curve([['up', 4, 'udah'], ['hold', 4, 'zadrži', { above: true }], ['down', 4, 'izdah'], ['hold', 4, 'zadrži', { above: true }]]),
  'disanje-4-7-8': curve([['up', 4, 'udah'], ['hold', 7, 'zadrži'], ['down', 8, 'izdah']]),
  // sprint: calm exhale (not to the bottom), the held breath for the sprint, then free breathing on the walk back
  'sprintevi-bez-daha': (() => {
    const y = v => BASE - v * (BASE - TOP);
    const xa = X0, xb = 1000, xc = 1200, xd = X1;
    let d = `M${xa} ${y(.62)} C${xa + 50} ${y(.62)} ${xb - 50} ${y(.3)} ${xb} ${y(.3)} L${xc} ${y(.3)}`;
    const wave = []; for (let i = 0; i <= 4; i++) wave.push([xc + (xd - xc) * i / 4, i % 2 ? .62 : .36]);
    for (let i = 1; i < wave.length; i++) { const [px, pv] = wave[i - 1], [nx, nv] = wave[i]; d += ` C${px + (nx - px) / 2} ${y(pv)} ${px + (nx - px) / 2} ${y(nv)} ${nx} ${y(nv)}`; }
    let s = `<line x1="${X0}" y1="${BASE}" x2="${X1}" y2="${BASE}" stroke="${C.track}" stroke-width="6" stroke-linecap="round"/>`;
    s += [xb, xc].map(t => `<line x1="${t}" y1="${TOP - 30}" x2="${t}" y2="${BASE}" stroke="${C.track}" stroke-width="4" stroke-dasharray="14 14"/>`).join('');
    s += `<rect x="${xb}" y="${TOP - 30}" width="${xc - xb}" height="${BASE - TOP + 30}" fill="${C.hi}" opacity=".10"/>`;
    s += `<path d="${d} L${xd} ${BASE} L${xa} ${BASE} Z" fill="url(#fill)"/><path d="${d}" fill="none" stroke="url(#gh)" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`;
    const lab = (x, a, b) => `<text x="${x}" y="${BASE + 92}" text-anchor="middle" font-size="54" font-weight="600" fill="${C.text}">${a}</text>` + (b ? `<text x="${x}" y="${BASE + 152}" text-anchor="middle" font-size="54" font-weight="500" fill="${C.text2}">${b}</text>` : '');
    s += lab((xa + xb) / 2 - 8, 'izdah') + lab((xb + xc) / 2, 'sprint', '≈ 6 s') + lab((xc + xd) / 2, 'hod natrag', 'diši');
    s += `<text x="${(xb + xc) / 2}" y="${TOP - 56}" text-anchor="middle" font-size="54" font-weight="600" fill="${C.text}">bez daha</text>`;
    return s;
  })(),
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await webkit.launch({ executablePath: process.env.WEBKIT_PATH });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (const id of Object.keys(LEFT)) {
    const svg = frame(LEFT[id] + RIGHT[id]);
    fs.writeFileSync(path.join(OUT, id + '.svg'), svg);
    await page.setContent(`<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@500;600;700&display=swap"><style>html,body{margin:0;background:#20262F}svg{display:block;font-family:Figtree,-apple-system,system-ui,sans-serif}</style></head><body>${svg}</body></html>`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const fam = await page.evaluate(() => document.fonts.check('600 54px Figtree'));
    await page.screenshot({ path: path.join(OUT, id + '.png'), clip: { x: 0, y: 0, width: W, height: H } });
    console.log(id, 'figtree:', fam);
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
