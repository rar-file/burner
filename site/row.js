// The row of matches: one website each. Strike one and it burns; a burnt one is swapped for a fresh match with the same name.
import { C, W, D, HEAD, NECK, match, flame, core, smoke, frontOf, tipOf, ease } from './art.js?v=1';
const { min, max, sin, floor, abs } = Math, calm = matchMedia('(prefers-reduced-motion: reduce)');
export function row(canvas, list, sites, onlit, onpick = () => {}) {
  const c = canvas.getContext('2d'), hero = canvas.parentElement; let m = [], k = 1, w = 0, h = 0, len = 460, base = 0, dpr = 1, last = 0, raf = 0, seen = true, auto = true, wide = 0, sparks = [], t = 0, lit = -1, litAt = 0, full = true, ready = false;
  const FONT = s => `800 ${s}px xc, "Arial Narrow", sans-serif`;
  function make(name, i, up = 0) { c.font = FONT(33); const room = len - NECK - 26, tw = c.measureText(name).width, fs = min(33, 33 * (room - 34) / tw); return { name, i, up, vy: 0, lift: 0, hover: 0, burn: 0, size: 0, on: false, age: 0, smoke: 2, warm: 0, seed: i * 3 + 1 + floor(Math.random() * 40), bend: i % 2 ? 1 : -1, fs, most: max(42, min(150, room - min(tw, room - 34) - 14)), swap: 0, x: 0, y: 0 }; }
  function size() {
    const r = hero.getBoundingClientRect(); if (!r.width || (r.width === w && r.height === h)) return; const before = m; w = r.width; h = r.height; dpr = min(devicePixelRatio || 1, 2); canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const n = max(6, min(sites.length, floor(w / (w < 600 ? 52 : w <= 1120 ? 66 : w < 1700 ? 86 : 96)))), side = w < 600 ? 14 : 34, pitch = (w - side * 2) / n; k = pitch / 86.4; wide = 86.4; base = side / k + (86.4 - W - D) / 2;
    const above = (w <= 1120 ? hero.querySelector('.top') : hero.querySelector('h1')).getBoundingClientRect().bottom - r.top, note = w <= 1120 ? 0 : hero.querySelector('.intro').getBoundingClientRect().bottom - r.top + 62 * k; len = max(270, min(460, (h - max(above, note)) / k - (w <= 1120 ? 150 : 46))); m = sites.slice(0, n).map((s, i) => { const o = before[i]; const q = make(o ? o.name : s, i); if (o) { q.burn = min(o.burn, q.most); q.on = o.on; q.size = o.size; q.age = o.age; q.seed = o.seed; } return q; }); if (lit >= n) { lit = -1; }
    list.replaceChildren(...m.map(q => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', q.name); b.onclick = () => { auto = false; strike(q.i); onpick(); }; b.onpointerenter = e => { if (e.pointerType === 'mouse') { q.hover = 1; go(); } }; b.onpointerleave = () => { q.hover = 0; go(); }; b.onfocus = () => { if (b.matches(':focus-visible')) q.hover = 1; go(); }; b.onblur = () => { q.hover = 0; go(); }; q.b = b; li.append(b); li.style.cssText = `left:${(base + q.i * wide - 9) * k}px;top:${(h - (len + 46) * k)}px;width:${86.4 * k}px;height:${(len + 46) * k}px`; return li; }));
    if (!ready) { ready = true; if (!calm.matches) m.forEach(q => { q.up = len + 60; q.wait = .03 * q.i; }); } full = true; go();
  }
  function place(q) { q.x = base + q.i * wide; q.y = h / k - len + q.up - q.lift + (q.i * 7919 % 17 - 8) * .8; return q; }
  function strike(i, spread) { const q = m[i]; if (!q) return; if (q.on && !spread) { q.age = 0; q.flare = 1; onlit(q.name, i); return go(); } lit = i; for (const o of m) if (o !== q && o.on) o.off = spread ? .9 : .02; if (q.burn > 4) q.swap = 1; else ignite(q); onlit(q.next ? q.next.name : q.name, i); go(); }
  function ignite(q) { q.on = true; q.off = 0; q.age = 0; q.flare = 1; q.smoke = 2; if (calm.matches) { q.burn = 34; q.size = 1; return; } const [x, y] = [place(q).x + W / 2, q.y - 20]; for (let j = 0; j < 16; j++) { const a = -Math.PI / 2 + (Math.random() - .5) * 2.7, v = 260 + Math.random() * 420; sparks.push({ x, y, vx: v * Math.cos(a), vy: v * sin(a), life: 0, long: .35 + Math.random() * .4 }); } }
  function put(q) { q.on = false; q.smoke = 0; }
  function step(dt) {
    let busy = false; t += dt * 1.3;
    for (const q of m) {
      if (q.wait > 0) { q.wait -= dt; busy = true; continue; }
      if (q.swap === 1) { q.up += dt * 2600; busy = true; if (q.up > len + 60) { q.swap = 2; if (q.next) { Object.assign(q, q.next); q.next = null; } q.burn = 0; q.size = 0; q.on = false; q.smoke = 2; q.seed += 1; q.vy = 0; } continue; }
      if (q.up !== 0 || q.vy) { q.vy += (-q.up * 210 - q.vy * 23) * dt; q.up += q.vy * dt; busy = true; if (abs(q.up) < .4 && abs(q.vy) < 4) { q.up = 0; q.vy = 0; } if (q.swap === 2 && q.up < 26) { q.swap = 0; ignite(q); } }
      const want = q.on ? 14 : q.hover * 16; if (abs(q.lift - want) > .1) { q.lift += (want - q.lift) * min(1, dt * 13); busy = true; } else q.lift = want;
      if (q.on) { busy = true; q.age += dt; if (q.flare > 0) q.flare = max(0, q.flare - dt * 1.7); const target = 1 + .32 * sin(Math.PI * q.flare) * q.flare; q.size += (target - q.size) * min(1, dt * 11); q.burn = min(q.most, q.burn + dt * (q.burn < 26 ? 15 : (q.most - 26) / 11 + 1)); if (q.off > 0 && (q.off -= dt) <= 0) { q.off = 0; put(q); } else if (q.burn >= q.most && q.age > 14 && !(auto && lit === q.i)) { put(q); if (lit === q.i) lit = -1; } }
      else if (q.size > 0) { q.size = max(0, q.size - dt * 5); busy = true; }
      if (q.smoke < 1) { q.smoke += dt / 2.8; busy = true; }
    }
    for (const s of sparks) { s.life += dt / s.long; s.vy += 900 * dt; s.x += s.vx * dt; s.y += s.vy * dt; } if (sparks.length) { busy = true; sparks = sparks.filter(s => s.life < 1); }
    m.forEach((q, i) => { const a = m[i - 1], b = m[i + 1], g = o => o && abs(o.up) < 40 ? o.size * max(0, 1 - o.burn / 110) : 0; q.warm = g(b) > g(a) ? g(b) : -g(a); });
    if (auto && seen && lit >= 0 && !calm.matches && m[lit].on && m[lit].age > 6.4) { const n = (lit + 1) % m.length; if (m.some(q => !q.on && q.burn < 4)) strike(n, true); else auto = false; }
    return busy;
  }
  function draw(all) {
    let a = 0, b = m.length - 1; if (!all) { const act = m.filter(q => q.on || q.size > 0 || q.smoke < 1 || q.up || q.swap || q.lift || q.hover || q.was); if (!act.length && !sparks.length) return; a = max(0, min(...act.map(q => q.i)) - 2); b = min(m.length - 1, max(...act.map(q => q.i)) + 2); if (sparks.length) { a = max(0, a - 4); b = min(m.length - 1, b + 4); } }
    c.setTransform(dpr * k, 0, 0, dpr * k, 0, 0); c.save(); const x0 = a ? base + a * wide - 14 : -20, x1 = b < m.length - 1 ? base + (b + 1) * wide - 14 : w / k + 20; c.beginPath(); c.rect(x0, 0, x1 - x0, h / k); c.clip(); c.clearRect(x0, 0, x1 - x0, h / k);
    const near = m.slice(max(0, a - 1), b + 2).map(place); c.textBaseline = 'middle';
    for (const q of near) { match(c, { x: q.x, y: q.y, len: len + 40, burn: q.burn, bend: q.bend, seed: q.seed, warm: q.warm }); c.save(); c.translate(q.x + W / 2 + 1.5, h / k + q.up - q.lift - 20); c.rotate(-Math.PI / 2); c.font = FONT(q.fs); c.fillStyle = C.head; c.fillText(q.name, 0, 0); c.restore(); }
    for (const q of near) { q.was = q.on || q.size > 0 || q.smoke < 1 || q.up || q.lift; if (q.smoke < 1) { const p = tipOf(q); smoke(c, p[0], p[1] + 10, q.smoke, t, q.seed); } }
    for (const q of near) if (q.size > .02) { const f = frontOf(q) + (q.burn < 20 ? 4 : 9); flame(c, q.x + W / 2 + 4, f, q.size, t, q.seed); core(c, q.x + W / 2 + 4, f, q.size, t, q.seed); }
    c.lineCap = 'round'; for (const s of sparks) { c.strokeStyle = s.life < .5 ? C.core : C.flame; c.lineWidth = 5 * (1 - s.life); c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - s.vx * .035, s.y - s.vy * .035); c.stroke(); }
    c.restore();
  }
  function tick(now) { raf = 0; const dt = min(.034, (now - last) / 1000 || .016); last = now; const busy = step(dt); draw(full); full = false; if (busy && seen && !document.hidden) raf = requestAnimationFrame(tick); else draw(false); }
  function go() { if (!raf && seen) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  new ResizeObserver(size).observe(hero); new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; if (seen) { full = true; go(); } }).observe(hero); document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); }); size();
  return { strike(i) { auto = false; strike(i); }, start(i) { strike(min(i, m.length - 1)); }, put(name) { auto = false; const i = m.length - 1, q = m[i]; if (q.name !== name) { const f = make(name, i); q.next = { name, fs: f.fs, most: f.most }; q.b.setAttribute('aria-label', name); q.on = false; q.burn = max(q.burn, 5); } strike(i); }, fresh(name) { auto = false; let i = m.findIndex(q => (q.next ? q.next.name : q.name) === name); if (i < 0) return; const q = m[i]; for (const o of m) if (o !== q && o.on) o.off = .02; lit = i; q.on = false; q.burn = max(q.burn, 5); q.swap = 1; go(); }, find: n => m.findIndex(q => (q.next ? q.next.name : q.name) === n), get count() { return m.length; }, get idle() { return lit < 0 && auto; }, get busy() { return !!raf; }, get state() { return m.map(q => [q.name, +q.burn.toFixed(0), q.on, +q.size.toFixed(2)]); }, stop() { auto = false; } };
}
