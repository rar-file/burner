// The matches, drawn once in code. The website, the GitHub banner and the icon all use this file.
// Every function takes a canvas-like pen, so the same drawing can also be written out as an SVG.
export const C = { red: '#cf301b', cream: '#f7e3bd', side: '#dbb785', grain: '#e5c897', head: '#3c0f12', headSide: '#22070a', scorch: '#8a5427', toast: '#c9853f', crack: '#6b2a26', crust: '#471918', ash: '#5c2a24', flame: '#ffc52e', core: '#fff6de', smoke: '#f0a58f' };
export const W = 55, D = 13, HEAD = 112, NECK = 66;      // stick width, its side, head height, where the head ends below the top line
const { sin, min, max, PI } = Math, clamp = (v, a = 0, b = 1) => min(b, max(a, v)), mix = (a, b, t) => a + (b - a) * t;
export const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const rand = n => { let s = (n * 2654435761) >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

function smooth(c, pts) {                                 // a closed soft shape through points
  const n = pts.length, m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let p = m(pts[n - 1], pts[0]); c.beginPath(); c.moveTo(p[0], p[1]);
  for (let i = 0; i < n; i++) { const q = m(pts[i], pts[(i + 1) % n]); c.quadraticCurveTo(pts[i][0], pts[i][1], q[0], q[1]); } c.closePath();
}
function headShape(c, s = 1) {                            // the round head; 0,0 is the middle of its foot
  const a = 32.5 * s, h = HEAD * s, r = 9 * s; c.beginPath(); c.moveTo(-a, -r); c.lineTo(-a, -h + 34 * s); c.bezierCurveTo(-a, -h + 9 * s, -a * .62, -h, 0, -h); c.bezierCurveTo(a * .62, -h, a, -h + 9 * s, a, -h + 34 * s); c.lineTo(a, -r);
  c.quadraticCurveTo(a, 0, a - r, 0); c.lineTo(-a + r, 0); c.quadraticCurveTo(-a, 0, -a, -r); c.closePath();
}
const burnt = burn => { const head = mix(110, 80, ease(burn / 34)); return { head, stem: burn * .97 + (110 - head) * .75 }; }; // how tall the black stem and the head on it are
const CRUST = [[-.62, 0], [-.9, .14], [-1, .36], [-.97, .6], [-.84, .84], [-.6, .95], [-.36, 1], [-.14, .93], [.1, .97], [.38, 1.01], [.68, .93], [.9, .78], [1, .52], [.96, .27], [.8, .08], [.5, 0], [0, .02]];
function crust(c, h, seed, k) {                           // the burnt head: lumpy, pitted, chipped on top; 0,0 is the middle of its foot
  const r = rand(seed * 29), flip = seed % 2 ? 1 : -1, p = CRUST.map(([a, b]) => [a * flip * 34 * (1 + (r() - .5) * .16 * k), -h * b * (1 + (r() - .5) * .07 * k)]), blob = (a, b, w, v, col) => { const q = []; for (let i = 0; i < 7; i++) { const t = i / 7 * 2 * PI; q.push([a + w * Math.cos(t) * (.75 + r() * .5), b + v * sin(t) * (.75 + r() * .5)]); } c.fillStyle = col; smooth(c, q); c.fill(); };
  c.fillStyle = C.headSide; smooth(c, p.map(q => [q[0] + D * .8, q[1] + 2])); c.fill(); c.fillStyle = C.crust; smooth(c, p); c.fill();
  blob(-12 * flip, -h * .7, 15, 10, C.ash); blob(13 * flip, -h * .42, 11, 8, C.ash); blob(-17 * flip, -h * .3, 7, 9, C.ash);
  for (const [a, b, w, v] of [[11, .76, 8, 4.5], [1, .54, 7, 4], [-25, .5, 3, 7], [27, .62, 3, 7], [-5, .36, 5, 6.5], [20, .2, 6, 3.5], [-13, .13, 7, 3], [4, .16, 3, 3], [-3, .89, 5, 3]]) { const q = [], n = 5 + (r() * 2 | 0), x = a * flip, y = -h * b, t0 = r() * 6; for (let i = 0; i < n; i++) { const t = t0 + i / n * 2 * PI, z = .55 + r() * .75; q.push([x + w * z * Math.cos(t), y + v * z * sin(t)]); } c.fillStyle = C.headSide; c.beginPath(); q.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fill(); }
}
// one match. x = left edge of the stick, y = its top line, len = how far down it goes, burn = burnt length in the same units, bend = which way it curls
export function match(c, { x, y, len = 460, burn = 0, bend = 1, seed = 1, warm = 0 }) {
  const top = y + NECK + burn, r = rand(seed), mid = x + W / 2, foot = y + len;
  c.fillStyle = C.side; c.fillRect(x + W - 1, top + 3, D + 1, foot - top); c.fillStyle = C.cream; c.fillRect(x, top, W, foot - top);
  c.fillStyle = C.grain; for (let k = 0; k < 3; k++) { const gx = x + 9 + k * 16 + r() * 6, a = y + NECK + 14 + r() * 70, e = min(foot - 6, y + 190 + r() * 150), w = .9 + r() * .8, a2 = max(a, top + 12); if (e > a2 + 20) { c.beginPath(); c.moveTo(gx, a2); c.quadraticCurveTo(gx + w + 1.5, (a2 + e) / 2, gx, e); c.quadraticCurveTo(gx - w, (a2 + e) / 2, gx, a2); c.closePath(); c.fill(); } }
  if (burn > 0) {
    // drawn from photos of burnt matches: the head stays, a rough crust wider than the stem; the stem is black, a little thinner
    // and almost straight; the black runs out into the wood in streaks along the grain
    const k = min(1, burn / 26), poly = (p, col) => { c.fillStyle = col; c.beginPath(); p.forEach((q, n) => n ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); c.fill(); };
    const streaks = (from, long, col, n) => { const q = rand(seed * 13 + n), p = [[x, top - 1], [x, top + from * k]]; let a = 0; while (a < W + D - 3) { const w = min(W + D - a, 5 + q() * 7), h = q(); p.push([x + a + w * .5, top + (from + long * (.25 + .75 * h * h)) * k], [x + a + w, top + (from + 3 * q()) * k]); a += w; } p.push([x + W + D, top + 2], [x + W, top - 1]); poly(p, col); };
    streaks(16, 40, C.toast, 1); streaks(9, 34, C.scorch, 2); streaks(3, 26, C.head, 3);
    const { stem, head } = burnt(burn), lean = bend * min(9, stem * .085), at = u => mid + lean * u * u, half = u => W * mix(.5, .4, ease(u * 1.6) * k), e = rand(seed * 17), n = 7, L = [], R = [];
    for (let i = 0; i <= n; i++) { const u = i / n, yy = top + 4 - (stem + 14) * u; L.push([at(u) - half(u) + (i ? (e() - .5) * 3 * k : 0), yy]); R.push([at(u) + half(u) + (i ? (e() - .5) * 3 * k : 0), yy]); }
    const body = [...L, ...R.reverse()]; poly(body.map(p => [p[0] + D * mix(1, .8, k), p[1]]), C.headSide); poly(body, C.head);
    if (stem > 26) for (let i = 0; i < 4; i++) { const v = -.72 + i * .42 + e() * .2, a = e() * .3, z = min(1, a + .35 + e() * .4), g = u => [at(u) + half(u) * v, top + 2 - stem * u], A = g(a), B = g((a + z) / 2), Z = g(z); poly([A, [B[0] - 1.1, B[1]], Z, [B[0] + 1.1, B[1]]], C.crack); }
    c.save(); c.translate(at(1), top - stem + 4); c.rotate(lean / 90); crust(c, head, seed, k); c.restore();
  } else {
    c.fillStyle = C.headSide; c.save(); c.translate(mid + D, y + NECK + 7); headShape(c); c.fill(); c.restore(); c.fillStyle = C.head; c.save(); c.translate(mid, y + NECK + 4); headShape(c); c.fill();
    if (warm) { const s = warm < 0 ? -1 : 1, k = Math.abs(warm); c.fillStyle = C.flame; c.globalAlpha = .9 * k; c.beginPath(); c.moveTo(s * 25.5, -20); c.lineTo(s * 25.5, -76); c.quadraticCurveTo(s * 25, -92, s * 14, -99); c.quadraticCurveTo(s * 20.5, -90, s * 20.5, -76); c.lineTo(s * 20.5, -20); c.closePath(); c.fill(); c.globalAlpha = 1; } c.restore();
  }
}
export const frontOf = m => m.y + NECK + (m.burn || 0);    // how far down a match has burnt
export const tipOf = m => { const { stem, head } = burnt(m.burn || 0); return [m.x + W / 2 + (m.bend || 1) * 8, frontOf(m) - stem - head + 12]; };

function tongue(c, cx, y, w, h, t, s) {                   // one lick of flame, its foot at cx,y
  const n = 15, l = [], r = [];
  for (let i = 0; i <= n; i++) { const u = i / n, half = w * sin(PI * u ** .52) ** .86 * (1 - .22 * u), mid = cx + w * (.62 * u ** 1.7 * sin(t * 2 - u * 2.6 + s) + .2 * u * sin(t * 5 - u * 6.5 + s * 1.7)), yy = y - h * u; l.push([mid - half * (1 + .17 * u * sin(t * 7 - u * 9 + s)), yy]); r.push([mid + half * (1 + .17 * u * sin(t * 6 - u * 8 + s + 2.1)), yy]); }
  smooth(c, [...l, ...r.reverse()]); c.fill();
}
// the flame on a match. size 0..1.3; t in "flame seconds", loops every 2 pi
export function flame(c, cx, y, size, t, seed = 0, all = false) { // all = draw the drops even when they are too small to see
  if (size <= .02) return; const h = 236 * size * (1 + .05 * sin(t * 3 + seed)), w = 62 * min(1, size * 1.15);
  c.fillStyle = C.flame; tongue(c, cx, y, w, h, t, seed); tongue(c, cx + w * .46, y - 5 * size, w * .6, h * (.7 + .1 * sin(t * 4 + seed)), t, seed + 1.4); tongue(c, cx - w * .44, y - 4 * size, w * .56, h * (.52 + .09 * sin(t * 5 + seed + 1)), t, seed + 3.3);
  for (let k = 0; k < 2; k++) { const u = ((t / (2 * PI)) * 3 + k * .5 + seed * .31) % 1, z = 11 * size * sin(PI * min(1, u * 1.15)) * (1 - u * .5); if (all || z > .8) { const px = cx + w * (.5 * sin(t + k * 2.6 + seed) + (k ? .45 : -.12)), py = y - h * (.86 + .42 * u); smooth(c, [[px - z * .7, py + z * .2], [px - z * .5, py + z], [px + z * .5, py + z], [px + z * .7, py + z * .2], [px + z * .1, py - z * 1.9]]); c.fill(); } }
}
export function core(c, cx, y, size, t, seed = 0) { if (size <= .1) return; c.fillStyle = C.core; tongue(c, cx, y - 5 * size, 31 * min(1, size * 1.15), 118 * size * (1 + .08 * sin(t * 4 + seed)), t, seed + .5); }
export function smoke(c, cx, y, age, t, seed = 0, tall = 1) { // age 0..1, a ribbon that rises and thins out
  const a = min(1, age * 5) * (1 - ease((age - .35) / .65)); if (a <= .01) return; const H = 250 * tall * ease(age * 1.5 + .12), y0 = y - 210 * tall * ease(age - .3), n = 16, l = [], r = [];
  for (let i = 0; i <= n; i++) { const u = i / n, x = cx + 30 * u ** 1.2 * sin(u * 4.4 - t * 1.4 + seed), w = (2.6 + 5.5 * u) * sin(PI * clamp(u * .93 + .07)) ** .6; l.push([x - w, y0 - H * u]); r.push([x + w, y0 - H * u]); }
  c.globalAlpha = a * .85; c.fillStyle = C.smoke; smooth(c, [...l, ...r.reverse()]); c.fill(); c.globalAlpha = 1;
}
