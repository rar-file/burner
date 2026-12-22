import { generatePersona, siteFromUrl, DEFAULT_SETTINGS } from './generator.js?v=1';
import { row } from './row.js?v=1';
import { match, smoke, tipOf } from './art.js?v=1';
const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)], store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window: people change on refresh */ } } };
const SITES = 'netflix.com reddit.com spotify.com duolingo.com pinterest.com canva.com imgur.com twitch.tv figma.com quora.com medium.com imdb.com tumblr.com trello.com strava.com flickr.com vimeo.com udemy.com dropbox.com goodreads.com soundcloud.com meetup.com yelp.com notion.so deezer.com letterboxd.com'.split(' ');
const MONTHS = 'January February March April May June July August September October November December'.split(' '), calm = matchMedia('(prefers-reduced-motion: reduce)');
const people = await (await fetch('personas.json?v=1')).json(), region = new Intl.DisplayNames(['en-GB'], { type: 'region' });

let seed = store.get('burner-demo-seed'); if (!/^[0-9a-f]{32}$/.test(seed || '')) { seed = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''); store.set('burner-demo-seed', seed); }
let turns = {}; try { turns = JSON.parse(store.get('burner-demo-counters') || '{}') || {}; } catch { /* start again */ }
let from = people.locales[store.get('burner-demo-from')] ? store.get('burner-demo-from') : 'en_US', site = '', person = null, ask = 0;

// words that change: the old ones burn away, the new ones are underneath
function say(el, text, delay = 0) {
  const now = el.querySelector('.now'); if (now && now.textContent === text) return; const fresh = document.createElement('span'); fresh.className = 'now'; fresh.dir = 'auto'; fresh.textContent = text; el.classList.remove('burning'); el.querySelectorAll('.was').forEach(x => x.remove());
  if (!now || calm.matches || document.hidden) { el.replaceChildren(fresh); return; } now.style.fontSize = getComputedStyle(now).fontSize; now.className = 'was'; now.setAttribute('aria-hidden', 'true'); el.append(fresh); el.style.setProperty('--d', delay + 's'); void el.offsetWidth; el.classList.add('burning');
}
document.addEventListener('animationend', e => { const el = e.target; if (e.animationName === 'burn') { el.classList.remove('burning'); el.querySelectorAll('.was').forEach(x => x.remove()); } });
function fit(el) {                                          // long words get smaller, the space they stand in stays the same
  el.style.fontSize = el.style.minHeight = ''; el.classList.remove('tall'); const h = el.offsetHeight, now = el.querySelectorAll('.now');
  if (el.matches('.name,.same li>b') && /[^\u0000-\u052f\u2000-\u206f]/.test(el.textContent)) { el.style.fontSize = parseFloat(getComputedStyle(el).fontSize) * .74 + 'px'; el.classList.add('tall'); el.style.minHeight = h + 'px'; } // letters the font doesn't have come out bigger
  for (let i = 0; i < 3; i++) { const over = Math.max(...[...now].map(n => n.scrollWidth / n.clientWidth)); if (!(over > 1.002)) break; el.style.fontSize = Math.max(10, parseFloat(getComputedStyle(el).fontSize) / over * .99) + 'px'; el.style.minHeight = h + 'px'; }
}
const FITS = ['.name', '.on', '.same li>b', '.you dd', 'td.t'], fitAll = () => FITS.forEach(q => $$(q).forEach(fit));
const make = (name, settings = {}) => generatePersona({ masterSeed: seed, site: name, counter: turns[name] || 0, data: people, settings: { ...DEFAULT_SETTINGS, locale: from, ...settings } });
async function show(name) {
  const id = ++ask, p = await make(name), tagged = await make(name, { emailMode: 'plus', realEmail: 'you@gmail.com' }), own = await make(name, { emailMode: 'catchall', catchallDomain: 'mydomain.com' }); if (id !== ask) return; site = name; person = p;
  const words = { site: `On ${name} you’re`, first: p.firstName, last: p.lastName, email: p.email, phone: p.phone, born: `${p.birthDay} ${MONTHS[p.birthMonth - 1]} ${p.birthYear}`, address: `${p.addressLine1}, ${p.city}`, job: p.jobTitle, username: p.username, password: p.password, full: p.fullName, tagged: tagged.email, domain: own.email };
  $$('[data-k]').forEach((el, i) => say(el, words[el.dataset.k], .035 * i)); fitAll();
  $('#o-site').textContent = name; $('#o-name').textContent = p.fullName; $('#o-mail').textContent = p.email; if (full) fillForm(!near);
}

// a match was struck by hand: if the name is below the screen, bring it up, but keep the flame in view
const look = () => { const over = $('.name').getBoundingClientRect().bottom + 18 - innerHeight; if (over > 4) scrollBy({ top: Math.min(over, $('.matches li').getBoundingClientRect().top - 150), behavior: calm.matches ? 'auto' : 'smooth' }); };
const sticks = row($('.hero canvas'), $('.matches'), SITES, show, look);
await document.fonts.load('900 40px xc').catch(() => {}); await document.fonts.load('800 35px xc').catch(() => {});
document.documentElement.classList.add('js', 'ready'); const first = sticks.count > 11 ? Math.round(sticks.count * .62) : Math.floor(sticks.count / 2);
show(SITES[first]); setTimeout(() => { if (sticks.idle) sticks.start(first); }, calm.matches ? 0 : 1000);

const strike = name => { const i = sticks.find(name); if (i >= 0) sticks.strike(i); else sticks.put(name); };
$('.try').addEventListener('submit', e => { e.preventDefault(); const box = $('#site'), raw = box.value.trim().toLowerCase(); let name = raw && siteFromUrl(raw.includes('://') ? raw : 'https://' + raw); if (!name || !/^[\p{L}\d.\-[\]:]+$/u.test(name)) { box.focus(); return; } if (!name.includes('.')) name += '.com'; box.value = name; strike(name); const up = $('.try').getBoundingClientRect().bottom + 22 - innerHeight; if (up < 0 && $('.hero').getBoundingClientRect().bottom - up > 170) scrollBy({ top: up, behavior: calm.matches ? 'auto' : 'smooth' }); });
$('#new').onclick = () => { turns[site] = (turns[site] || 0) + 1; store.set('burner-demo-counters', JSON.stringify(turns)); again(); };
function again() { const n = site; sticks.fresh(n); show(n); }
const pick = $('#from'); pick.append(...Object.keys(people.locales).map(l => [l, region.of(l.slice(3))]).sort((a, b) => a[1].localeCompare(b[1])).map(([l, n]) => new Option(n, l, false, l === from))); pick.onchange = () => { from = pick.value; store.set('burner-demo-from', from); again(); };

// the signup form: burner's own offer card, filling in a whole page
const FIELDS = [['First name', 'firstName'], ['Last name', 'lastName'], ['Email', 'email', 1], ['Username', 'username'], ['Password', 'password'], ['Phone', 'phone'], ['Date of birth', 'dobISO'], ['Address', 'addressLine1', 1], ['City', 'city'], ['Postcode', 'postcode']]; let run = 0, full = false, near = false;
$('#form').append(...FIELDS.map(([label, key, full]) => { const d = document.createElement('div'); if (full) d.className = 'full'; d.innerHTML = '<span></span><i></i>'; d.firstChild.textContent = label; d.lastChild.dataset.f = key; return d; }));
const boxes = $$('#form i'), wait = ms => new Promise(r => setTimeout(r, ms));
function clearForm() { run++; full = false; boxes.forEach(i => { i.textContent = ''; i.classList.remove('hot'); }); }
async function fillForm(quick) {
  if (!person) return; clearForm(); full = true; const mine = run, p = person;
  for (const i of boxes) { const v = i.dataset.f === 'password' ? '•'.repeat(p.password.length) : p[i.dataset.f]; i.dir = 'auto'; if (quick || calm.matches) { i.textContent = v; continue; } i.classList.add('hot'); for (let k = 1; k <= 4; k++) { i.textContent = v.slice(0, Math.ceil(v.length * k / 4)); await wait(18); if (mine !== run) return; } setTimeout(() => i.classList.remove('hot'), 260); }
}
$('#again').onclick = clearForm; $('#fill').onclick = () => fillForm();
let shown = false; new IntersectionObserver(e => { near = e[e.length - 1].isIntersecting; if (near && !shown && person) { shown = true; setTimeout(fillForm, 500); } }, { threshold: .45 }).observe($('.page'));

// small drawings: the match that gave the email away, and the burnt row at the bottom
function board(cv, draw, moving) { const c = cv.getContext('2d'); let on = false, raf = 0, w = 0, h = 0; const d = Math.min(devicePixelRatio || 1, 2), paint = t => { raf = 0; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); draw(c, w, h, t / 1000); if (moving && on && !calm.matches) raf = requestAnimationFrame(paint); }; new ResizeObserver(() => { const r = cv.getBoundingClientRect(); if (!r.width) return; w = r.width; h = r.height; cv.width = w * d; cv.height = h * d; if (!raf) paint(calm.matches ? 1500 : performance.now()); }).observe(cv); if (moving) new IntersectionObserver(e => { on = e[e.length - 1].isIntersecting; if (on && !raf) raf = requestAnimationFrame(paint); }).observe(cv); }
board($('.letter canvas'), (c, w, h, t) => { const k = w / 170; c.scale(k, k); const H = h / k, m = { x: 46, y: H - 268, len: 300, burn: 46, bend: 1, seed: 12 }; match(c, m); const p = tipOf(m); for (let j = 0; j < 3; j++) smoke(c, p[0], p[1] + 6, (t / 4.2 + j / 3) % 1, t + j * 2, j * 2, .5); c.save(); c.translate(m.x + 29, H - 12); c.rotate(-Math.PI / 2); c.font = '800 33px xc, sans-serif'; c.textBaseline = 'middle'; c.fillStyle = '#3c0f12'; c.fillText('freeshoes', 0, 0); c.restore(); }, true);
board($('footer canvas'), (c, w, h) => { const n = Math.max(5, Math.floor(w / (w < 600 ? 52 : 86))), s = w < 600 ? 14 : 34, k = (w - s * 2) / n / 86.4; c.scale(k, k); for (let i = 0; i < n; i++) match(c, { x: s / k + 9 + i * 86.4, y: h / k - 250 - (i * 37 % 23), len: 420, burn: 56 + i * 53 % 74, bend: (i * 5 + 3) % 7 < 4 ? 1 : -1, seed: i * 5 + 2 }); }, false);
let W = innerWidth; addEventListener('resize', () => { if (innerWidth !== W && person) { W = innerWidth; fitAll(); } });
window.burner = { sticks, show, make, get person() { return person; } };
