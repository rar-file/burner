// The matches, drawn once in code. The website, the GitHub banner and the icon all use this file.
// Every function takes a canvas-like pen, so the same drawing can also be written out as an SVG.
export const C = { red: '#cf301b', cream: '#f7e3bd', side: '#dbb785', grain: '#e5c897', head: '#3c0f12', headSide: '#22070a', scorch: '#8a5427', flame: '#ffc52e', core: '#fff6de', smoke: '#f0a58f' };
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
// one match. x = left edge of the stick, y = its top line, len = how far down it goes, burn = burnt length in the same units, bend = which way it curls
export function match(c, { x, y, len = 460, burn = 0, bend = 1, seed = 1, warm = 0 }) {
  const top = y + NECK + burn, r = rand(seed), mid = x + W / 2, b = clamp(burn / 90), foot = y + len;
  c.fillStyle = C.side; c.fillRect(x + W - 1, top + 3, D + 1, foot - top); c.fillStyle = C.cream; c.fillRect(x, top, W, foot - top);
  c.fillStyle = C.grain; for (let k = 0; k < 3; k++) { const gx = x + 9 + k * 16 + r() * 6, a = y + NECK + 14 + r() * 70, e = min(foot - 6, y + 190 + r() * 150), w = .9 + r() * .8, a2 = max(a, top + 12); if (e > a2 + 20) { c.beginPath(); c.moveTo(gx, a2); c.quadraticCurveTo(gx + w + 1.5, (a2 + e) / 2, gx, e); c.quadraticCurveTo(gx - w, (a2 + e) / 2, gx, a2); c.closePath(); c.fill(); } }
  if (burn > 0) {
    const k = min(1, burn / 26), edge = (o, h, col, s) => { const p = []; for (let i = 0; i <= 8; i++) p.push([x + (W + D) * i / 8, top + (o + h * (.5 + .5 * sin(i * 1.35 + s))) * k]); c.fillStyle = col; c.beginPath(); c.moveTo(x, top - 1); c.lineTo(x + W, top - 1); c.lineTo(x + W + D, top + 3); c.lineTo(p[8][0], p[8][1]); for (let i = 7; i > 0; i--) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i - 1][0]) / 2, (p[i][1] + p[i - 1][1]) / 2); c.lineTo(p[0][0], p[0][1]); c.closePath(); c.fill(); };
    edge(18, 15, C.scorch, seed); edge(7, 10, C.head, seed * 2.3);
    const L = burn * .84, n = 10, swing = bend * L * L * .0015, q = [], l = [], rr = [];      // the burnt part: thin, black and curling over
    for (let i = 0; i <= n; i++) { const s = i / n; q.push([mid - 2 + swing * s * s + bend * 3 * sin(s * 5 + seed) * s, top + 5 - L * s * (1 - .1 * s * min(1, L / 200))]); }
    for (let i = 0; i <= n; i++) { const a = q[max(0, i - 1)], e = q[min(n, i + 1)], m = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1, s = i / n, w = mix(W * .46, W * .15, s ** .7) * (1 + .1 * sin(i * 2.2 + seed)); l.push([q[i][0] + (e[1] - a[1]) / m * w, q[i][1] - (e[0] - a[0]) / m * w]); rr.push([q[i][0] - (e[1] - a[1]) / m * w, q[i][1] + (e[0] - a[0]) / m * w]); }
    c.fillStyle = C.head; smooth(c, [...l, ...rr.reverse()]); c.fill();
    const e = q[n], lean = Math.atan(bend * .003 * L) + bend * .12 * min(1, L / 50), hs = mix(1, .46, ease(b * 1.15)); c.save(); c.translate(e[0], e[1] + 9 * hs); c.rotate(lean); c.fillStyle = C.headSide; c.save(); c.translate(D * hs * .8, 3 * hs); headShape(c, hs); c.fill(); c.restore(); c.fillStyle = C.head; headShape(c, hs); c.fill(); c.restore();
  } else {
    c.fillStyle = C.headSide; c.save(); c.translate(mid + D, y + NECK + 7); headShape(c); c.fill(); c.restore(); c.fillStyle = C.head; c.save(); c.translate(mid, y + NECK + 4); headShape(c); c.fill();
    if (warm) { const s = warm < 0 ? -1 : 1, k = Math.abs(warm); c.fillStyle = C.flame; c.globalAlpha = .9 * k; c.beginPath(); c.moveTo(s * 25.5, -20); c.lineTo(s * 25.5, -76); c.quadraticCurveTo(s * 25, -92, s * 14, -99); c.quadraticCurveTo(s * 20.5, -90, s * 20.5, -76); c.lineTo(s * 20.5, -20); c.closePath(); c.fill(); c.globalAlpha = 1; } c.restore();
  }
}
export const frontOf = m => m.y + NECK + (m.burn || 0);    // how far down a match has burnt
export const tipOf = m => { const L = (m.burn || 0) * .84; return [m.x + W / 2 + (m.bend || 1) * L * L * .0015, frontOf(m) - L - mix(HEAD, HEAD * .46, ease(clamp((m.burn || 0) / 90) * 1.15)) * .5]; };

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
