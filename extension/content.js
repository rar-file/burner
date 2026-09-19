// Burner fill engine + the in-page offer card.
//
// Two entry points:
//   - a 'burner-fill' message from the popup or the context menu
//   - the offer card, which this script raises itself when the page looks like
//     a signup form and the user has offers switched on
//
// Everything the card renders lives in a closed shadow root so page CSS can
// neither style it nor read it.
(() => {
  if (window.__burnerLoaded) return;
  window.__burnerLoaded = true;

  const ACCENT = '#ff6a3d';

  const RULES = [
    // order matters: more specific first
    ['confirmEmail', /(confirm|verify|repeat|re.?enter).{0,12}(e.?mail)|e.?mail.{0,12}(confirm|again|verification)/i],
    ['confirmPassword', /(confirm|verify|repeat|re.?enter|retype).{0,12}(pass)|pass.{0,20}(confirm|again|repeat)|password2|pass2/i],
    ['email', /e.?mail/i],
    ['username', /user.?name|login.?(id|name)|screen.?name|display.?name|handle|nick/i],
    ['firstName', /first.?name|given.?name|fore.?name|\bfname\b|first$/i],
    ['lastName', /last.?name|family.?name|sur.?name|\blname\b|last$/i],
    ['fullName', /full.?name|your.?name|^name$|contact.?name|real.?name/i],
    ['phone', /phone|mobile|\btel\b|telephone|\bcell\b/i],
    ['password', /pass.?word|passwd|\bpass\b|pwd/i],
    ['dobDay', /(birth|dob|bday).{0,10}day|day.{0,10}(birth|dob)|\bdd\b/i],
    ['dobMonth', /(birth|dob|bday).{0,10}month|month.{0,10}(birth|dob)|\bmm\b/i],
    ['dobYear', /(birth|dob|bday).{0,10}year|year.{0,10}(birth|dob)|\byyyy\b/i],
    ['dob', /birth|\bdob\b|bday/i],
    ['gender', /gender|\bsex\b/i],
    // address — line 2 before line 1, country before region, or the looser
    // pattern swallows the specific one
    ['addressLine2', /address.?(line.?)?2|address2|\bapt\b|apartment|\bsuite\b|\bste\b|\bunit\b|\bfloor\b|\bflat\b|building/i],
    ['addressLine1', /address.?(line.?)?1|address1|street.?address|\bstreet\b|\baddress\b|\bline1\b/i],
    ['postcode', /\bzip\b|postal|post.?code|\bpincode\b|\bpin.?code\b/i],
    ['city', /\bcity\b|\btown\b|locality|suburb/i],
    ['country', /\bcountry\b|\bnation\b/i],
    ['region', /\bstate\b|province|\bregion\b|\bcounty\b|prefecture/i],
    ['company', /\bcompany\b|organi[sz]ation|\bemployer\b|business.?name|\bfirm\b/i],
    ['jobTitle', /job.?title|occupation|\bposition\b|\brole\b|profession/i],
  ];

  const ADDRESS_KINDS = new Set([
    'addressLine1', 'addressLine2', 'city', 'region', 'postcode', 'country', 'countryCode',
    'company', 'jobTitle',
  ]);

  const AUTOCOMPLETE_MAP = {
    'email': 'email', 'username': 'username', 'given-name': 'firstName',
    'family-name': 'lastName', 'name': 'fullName', 'tel': 'phone',
    'tel-national': 'phone', 'new-password': 'password', 'current-password': 'password',
    'bday': 'dob', 'bday-day': 'dobDay', 'bday-month': 'dobMonth',
    'bday-year': 'dobYear', 'sex': 'gender', 'nickname': 'username',
    'street-address': 'addressLine1', 'address-line1': 'addressLine1',
    'address-line2': 'addressLine2', 'address-line3': 'addressLine2',
    'address-level2': 'city', 'address-level1': 'region',
    'postal-code': 'postcode', 'country': 'countryCode', 'country-name': 'country',
    'organization': 'company', 'organization-title': 'jobTitle',
  };

  function labelText(el) {
    let t = '';
    if (el.labels) for (const l of el.labels) t += ' ' + l.textContent;
    if (el.getAttribute('aria-labelledby')) {
      for (const id of el.getAttribute('aria-labelledby').split(/\s+/)) {
        const n = document.getElementById(id);
        if (n) t += ' ' + n.textContent;
      }
    }
    return t;
  }

  function descriptor(el) {
    return [
      el.name, el.id, el.placeholder, el.getAttribute('aria-label'),
      el.getAttribute('data-testid'), el.autocomplete, labelText(el),
    ].filter(Boolean).join(' ').slice(0, 300);
  }

  function classify(el) {
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase().trim();
    if (AUTOCOMPLETE_MAP[ac]) return AUTOCOMPLETE_MAP[ac];
    const desc = descriptor(el);
    const type = (el.type || '').toLowerCase();
    // classify by rules first so "confirm password" beats type=password
    for (const [kind, re] of RULES) {
      if (re.test(desc)) {
        // guard: don't call something username/name-ish an email if type says email
        if (type === 'email' && kind !== 'email' && !kind.startsWith('confirm')) return 'email';
        return kind;
      }
    }
    if (type === 'email') return 'email';
    if (type === 'tel') return 'phone';
    if (type === 'password') return 'password';
    return null;
  }

  function visible(el) {
    if (el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none';
  }

  // React/Vue-safe: set via the native prototype setter, then fire events
  function setValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
  }

  function setSelect(el, matchers, fallbackValue) {
    const opts = Array.from(el.options);
    for (const m of matchers) {
      const hit = opts.find((o) =>
        m.test(o.value) || m.test(o.textContent.trim()));
      if (hit && hit.value !== '') {
        el.focus();
        el.value = hit.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.blur();
        return true;
      }
    }
    if (fallbackValue !== undefined) {
      const hit = opts.find((o) => o.value == fallbackValue || o.textContent.trim() == fallbackValue);
      if (hit) {
        el.value = hit.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
    }
    return false;
  }

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function fillField(el, kind, p) {
    const tag = el.tagName;
    if (tag === 'SELECT') {
      if (kind === 'gender') {
        const want = p.gender === 'male'
          ? [/^m(ale)?$/i] : [/^f(emale)?$/i];
        return setSelect(el, want);
      }
      if (kind === 'dobDay' || kind === 'dob') return setSelect(el, [], String(p.birthDay));
      if (kind === 'dobMonth') {
        return setSelect(el, [new RegExp(`^${MONTHS[p.birthMonth - 1]}`, 'i')], String(p.birthMonth));
      }
      if (kind === 'dobYear') return setSelect(el, [], String(p.birthYear));
      // country and region selects carry either the code or the display name
      if (kind === 'country' || kind === 'countryCode') {
        return setSelect(el, [
          new RegExp(`^${esc(p.countryCode)}$`, 'i'),
          new RegExp(`^${esc(p.country)}$`, 'i'),
        ]);
      }
      if (kind === 'region') {
        return setSelect(el, [new RegExp(`^${esc(p.region)}$`, 'i')]);
      }
      if (kind === 'city') return setSelect(el, [new RegExp(`^${esc(p.city)}$`, 'i')]);
      return false;
    }
    if (el.type === 'radio') {
      if (kind === 'gender') {
        const d = descriptor(el) + ' ' + el.value;
        const re = p.gender === 'male' ? /male|\bm\b/i : /female|\bf\b/i;
        const anti = p.gender === 'male' ? /female/i : null;
        if (re.test(d) && !(anti && anti.test(d))) {
          el.click();
          return true;
        }
      }
      return false;
    }
    if (el.type === 'date') { setValue(el, p.dobISO); return true; }

    const map = {
      email: p.email, confirmEmail: p.email,
      password: p.password, confirmPassword: p.password,
      username: p.username, firstName: p.firstName, lastName: p.lastName,
      fullName: p.fullName, phone: p.phone,
      dobDay: String(p.birthDay), dobMonth: String(p.birthMonth),
      dobYear: String(p.birthYear), dob: p.dobISO,
      gender: p.gender,
      addressLine1: p.addressLine1, addressLine2: p.addressLine2,
      city: p.city, region: p.region, postcode: p.postcode,
      country: p.country, countryCode: p.countryCode,
      company: p.company, jobTitle: p.jobTitle,
    };
    if (!(kind in map)) return false;
    const value = map[kind];
    if (!value) return false; // e.g. an unset apartment line — leave the field alone
    setValue(el, value);
    return true;
  }

  function collectFields(root) {
    const out = [];
    const els = root.querySelectorAll('input, select, textarea');
    for (const el of els) {
      const type = (el.type || '').toLowerCase();
      if (['hidden', 'submit', 'button', 'checkbox', 'image', 'file', 'reset'].includes(type)) continue;
      if (!visible(el)) continue;
      out.push(el);
    }
    // include open shadow roots (one level is enough for most sites)
    for (const host of root.querySelectorAll('*')) {
      if (host.shadowRoot) out.push(...collectFields(host.shadowRoot));
    }
    return out;
  }

  function fillPersona(p, options = {}) {
    const withAddress = options.fillAddress !== false;
    const filled = [];
    let genderDone = false;
    for (const el of collectFields(document)) {
      const kind = classify(el);
      if (!kind) continue;
      if (!withAddress && ADDRESS_KINDS.has(kind)) continue;
      if (kind === 'gender' && el.type === 'radio' && genderDone) continue;
      if (fillField(el, kind, p)) {
        filled.push(kind);
        if (kind === 'gender') genderDone = true;
        el.style.boxShadow = `0 0 0 2px ${ACCENT}80`;
        setTimeout(() => { el.style.boxShadow = ''; }, 1600);
      }
    }
    return filled;
  }

  // ---------------------------------------------------------------- detection

  const SIGNUP_TEXT = /sign\s?up|signup|create\s(an?\s)?(new\s)?account|register|registration|join\s(us|now|free)|get\sstarted/i;
  const LOGIN_TEXT = /^(log\s?in|sign\s?in|login|signin)$/i;

  // Is this page asking someone to make an account, rather than log in to one?
  // Scored rather than matched: no single signal is reliable on its own.
  function signupScore() {
    const kinds = new Set();
    let newPassword = false;
    for (const el of collectFields(document)) {
      const kind = classify(el);
      if (!kind) continue;
      kinds.add(kind);
      if ((el.getAttribute('autocomplete') || '').toLowerCase() === 'new-password') newPassword = true;
    }
    if (!kinds.size) return { score: 0, kinds };

    let score = 0;
    if (kinds.has('email')) score += 1;
    if (kinds.has('username')) score += 1;
    if (kinds.has('password')) score += 1;
    if (newPassword) score += 2;
    if (kinds.has('confirmPassword') || kinds.has('confirmEmail')) score += 3;
    if (kinds.has('firstName') || kinds.has('lastName') || kinds.has('fullName')) score += 2;
    if (kinds.has('dob') || kinds.has('dobYear') || kinds.has('phone')) score += 1;
    if ([...kinds].some((k) => ADDRESS_KINDS.has(k))) score += 1;

    const buttons = Array.from(document.querySelectorAll(
      'button, input[type=submit], [role=button], h1, h2, legend'))
      .slice(0, 60)
      .map((b) => (b.value || b.textContent || '').trim())
      .filter((t) => t && t.length < 60);
    if (buttons.some((t) => SIGNUP_TEXT.test(t))) score += 3;
    if (SIGNUP_TEXT.test(document.title)) score += 2;
    // a bare email+password pair under a "Log in" button is not a signup
    if (buttons.some((t) => LOGIN_TEXT.test(t)) && !kinds.has('confirmPassword')
        && !kinds.has('firstName') && !kinds.has('fullName')) score -= 4;

    return { score, kinds };
  }

  // --------------------------------------------------------------- offer card

  const FLAME = `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
    <path fill="#fff" d="M12.8 2.1c.3 3 .1 5-1.7 6.6-1 .9-2.4 1-2.7-.6-1.9 1.9-3 4-3 6.3A6.6 6.6 0 0 0 12 21a6.6 6.6 0 0 0 6.6-6.6c0-4.6-2.4-9.2-5.8-12.3Z"/>
  </svg>`;

  const SHEET_CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; margin: 0; font-family: -apple-system, BlinkMacSystemFont,
      "SF Pro Text", "Segoe UI", system-ui, sans-serif; }
  .wrap {
    position: fixed; top: 14px; right: 14px; z-index: 2147483647;
    width: 336px; pointer-events: auto;
  }
  .sheet {
    background: rgba(30, 30, 32, .74);
    -webkit-backdrop-filter: blur(34px) saturate(180%);
    backdrop-filter: blur(34px) saturate(180%);
    border: .5px solid rgba(255, 255, 255, .16);
    border-radius: 22px;
    box-shadow: 0 1px 1px rgba(0,0,0,.14), 0 12px 38px rgba(0,0,0,.42);
    color: #f2f2f7;
    overflow: hidden;
    transform: translateY(-14px) scale(.94);
    opacity: 0;
    transition: transform .44s cubic-bezier(.32,1.42,.48,1), opacity .22s ease;
  }
  .wrap.in .sheet { transform: none; opacity: 1; }
  .wrap.out .sheet {
    transform: translateY(-10px) scale(.96); opacity: 0;
    transition: transform .2s ease-in, opacity .2s ease-in;
  }
  .top { display: flex; align-items: center; gap: 10px; padding: 13px 13px 10px; }
  .tile {
    width: 30px; height: 30px; border-radius: 9px; flex: none;
    background: linear-gradient(160deg, #ff8a5c, ${ACCENT} 60%, #e5522a);
    display: grid; place-items: center;
    box-shadow: 0 1px 3px rgba(0,0,0,.35);
  }
  .head { flex: 1; min-width: 0; }
  .title { font-size: 13.5px; font-weight: 600; letter-spacing: -.01em; }
  .sub {
    font-size: 11.5px; color: rgba(235,235,245,.6); margin-top: 1px;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .x {
    width: 22px; height: 22px; border: none; border-radius: 50%; flex: none; cursor: pointer;
    background: rgba(120,120,128,.32); color: rgba(235,235,245,.65);
    font-size: 13px; line-height: 1; display: grid; place-items: center;
    transition: background .15s, color .15s;
  }
  .x:hover { background: rgba(120,120,128,.5); color: #fff; }
  .who {
    display: flex; align-items: center; gap: 10px;
    margin: 0 10px; padding: 9px 10px;
    background: rgba(118,118,128,.2); border-radius: 14px;
  }
  .avatar {
    width: 32px; height: 32px; border-radius: 50%; flex: none;
    background: rgba(255,255,255,.1); border: .5px solid rgba(255,255,255,.14);
    display: grid; place-items: center; font-size: 11.5px; font-weight: 600;
    letter-spacing: .02em; color: #fff;
  }
  .whotext { flex: 1; min-width: 0; }
  .name { font-size: 13px; font-weight: 500; }
  .name, .mail, .metaline { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mail { font-size: 11.5px; color: rgba(235,235,245,.62); margin-top: 1px; }
  .iconbtn {
    width: 26px; height: 26px; flex: none; border: none; border-radius: 50%; cursor: pointer;
    background: transparent; color: rgba(235,235,245,.6);
    display: grid; place-items: center; transition: background .15s, color .15s, transform .35s;
  }
  .iconbtn:hover { background: rgba(120,120,128,.34); color: #fff; }
  .iconbtn.spun { transform: rotate(360deg); }
  .more {
    margin: 0 10px; overflow: hidden;
    max-height: 0; opacity: 0;
    transition: max-height .34s cubic-bezier(.4,0,.2,1), opacity .24s, margin-top .34s;
  }
  .wrap.open .more { max-height: 320px; opacity: 1; margin-top: 8px; }
  .rows { background: rgba(118,118,128,.2); border-radius: 14px; overflow: hidden; }
  .row {
    display: flex; align-items: baseline; gap: 10px; padding: 7px 11px;
    border-bottom: .5px solid rgba(255,255,255,.07); font-size: 12px;
  }
  .row:last-child { border-bottom: none; }
  .row .k { width: 70px; flex: none; color: rgba(235,235,245,.5); font-size: 11px; }
  .row .v { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .expand {
    display: block; width: calc(100% - 20px); margin: 7px 10px 0; padding: 4px;
    background: none; border: none; cursor: pointer;
    color: rgba(235,235,245,.5); font-size: 11px; text-align: center;
    transition: color .15s;
  }
  .expand:hover { color: rgba(235,235,245,.85); }
  .acts { display: flex; gap: 8px; padding: 11px 10px 11px; }
  .btn {
    flex: 1; padding: 8px 10px; border-radius: 11px; border: none; cursor: pointer;
    font-size: 13px; font-weight: 500; letter-spacing: -.01em;
    transition: filter .15s, background .15s, transform .08s;
  }
  .btn:active { transform: scale(.975); }
  .btn.ghost { background: rgba(120,120,128,.32); color: #f2f2f7; }
  .btn.ghost:hover { background: rgba(120,120,128,.46); }
  .btn.primary { background: ${ACCENT}; color: #fff; font-weight: 600; }
  .btn.primary:hover { filter: brightness(1.08); }
  .done {
    display: flex; align-items: center; gap: 9px;
    padding: 15px 14px; font-size: 13px; font-weight: 500;
  }
  .check {
    width: 22px; height: 22px; border-radius: 50%; flex: none;
    background: #30d158; display: grid; place-items: center;
    animation: pop .4s cubic-bezier(.32,1.6,.5,1);
  }
  @keyframes pop { from { transform: scale(0); } to { transform: scale(1); } }
  @media (prefers-reduced-motion: reduce) {
    .sheet, .more, .iconbtn, .check { transition: opacity .15s; animation: none; }
    .wrap .sheet { transform: none; }
  }`;

  let cardHost = null;
  let cardState = null;

  function removeCard(immediate) {
    if (!cardHost) return;
    const host = cardHost;
    const wrap = cardState?.wrap;
    if (cardState?.onEsc) document.removeEventListener('keydown', cardState.onEsc);
    cardHost = null;
    cardState = null;
    if (immediate || !wrap) { host.remove(); return; }
    wrap.classList.remove('in');
    wrap.classList.add('out');
    setTimeout(() => host.remove(), 220);
  }

  const initials = (p) =>
    ((p.firstName || '?')[0] + (p.lastName || '')[0] || '').toUpperCase() || '··';

  function detailRows(p) {
    return [
      ['Username', p.username],
      ['Phone', p.phone],
      ['Birthday', p.dobISO],
      ['Address', [p.addressLine1, p.addressLine2].filter(Boolean).join(', ')],
      ['City', [p.city, p.region, p.postcode].filter(Boolean).join(' ')],
      ['Work', [p.jobTitle, p.company].filter(Boolean).join(' · ')],
    ].filter(([, v]) => v);
  }

  function showCard({ persona, site, fieldCount }) {
    removeCard(true);
    const host = document.createElement('div');
    host.setAttribute('data-burner', 'offer');
    host.style.cssText = 'all:initial;position:static;';
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = SHEET_CSS;

    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    wrap.innerHTML = `
      <div class="sheet" role="dialog" aria-label="Burner identity offer">
        <div class="top">
          <div class="tile">${FLAME}</div>
          <div class="head">
            <div class="title">Use a burner identity?</div>
            <div class="sub"></div>
          </div>
          <button class="x" title="Not now" aria-label="Not now">&#10005;</button>
        </div>
        <div class="who">
          <div class="avatar"></div>
          <div class="whotext"><div class="name"></div><div class="mail"></div></div>
          <button class="iconbtn shuffle" title="Different identity" aria-label="Different identity">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
                 stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 11a8 8 0 0 0-14-4.5L4 9"/><path d="M4 13a8 8 0 0 0 14 4.5L20 15"/>
              <path d="M4 5v4h4"/><path d="M20 19v-4h-4"/>
            </svg>
          </button>
        </div>
        <button class="expand">Show details</button>
        <div class="more"><div class="rows"></div></div>
        <div class="acts">
          <button class="btn ghost">Not Now</button>
          <button class="btn primary">Autofill</button>
        </div>
      </div>`;
    root.append(style, wrap);
    (document.body || document.documentElement).append(host);
    cardHost = host;

    const q = (sel) => wrap.querySelector(sel);
    cardState = { wrap, persona, site };

    function paint(p) {
      cardState.persona = p;
      q('.sub').textContent = `${site} · ${fieldCount} field${fieldCount === 1 ? '' : 's'} detected`;
      q('.avatar').textContent = initials(p);
      q('.name').textContent = p.fullName || '—';
      q('.mail').textContent = p.email || '—';
      const rows = q('.rows');
      rows.innerHTML = '';
      for (const [k, v] of detailRows(p)) {
        const row = document.createElement('div');
        row.className = 'row';
        const ke = document.createElement('span');
        ke.className = 'k';
        ke.textContent = k;
        const ve = document.createElement('span');
        ve.className = 'v';
        ve.textContent = v;
        ve.title = v;
        row.append(ke, ve);
        rows.append(row);
      }
    }
    paint(persona);
    requestAnimationFrame(() => wrap.classList.add('in'));

    const dismiss = (remember) => {
      if (remember) chrome.runtime.sendMessage({ action: 'burner-dismiss', site }).catch(() => {});
      removeCard(false);
    };
    q('.x').addEventListener('click', () => dismiss(true));
    q('.btn.ghost').addEventListener('click', () => dismiss(true));

    q('.expand').addEventListener('click', () => {
      const open = wrap.classList.toggle('open');
      q('.expand').textContent = open ? 'Hide details' : 'Show details';
    });

    q('.shuffle').addEventListener('click', async () => {
      const btn = q('.shuffle');
      btn.classList.add('spun');
      setTimeout(() => btn.classList.remove('spun'), 400);
      const res = await chrome.runtime.sendMessage({ action: 'burner-shuffle', site }).catch(() => null);
      if (res?.persona) paint(res.persona);
    });

    q('.btn.primary').addEventListener('click', () => {
      const p = cardState.persona;
      const filled = fillPersona(p, { fillAddress: cardState.fillAddress !== false });
      chrome.runtime.sendMessage({ action: 'burner-used', site, persona: p, filled }).catch(() => {});
      const sheet = q('.sheet');
      sheet.innerHTML = `<div class="done">
        <span class="check"><svg viewBox="0 0 24 24" width="13" height="13" fill="none"
          stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 12.5 9.5 18 20 6.5"/></svg></span>
        <span></span></div>`;
      sheet.querySelector('.done span:last-child').textContent = filled.length
        ? `Filled ${filled.length} field${filled.length === 1 ? '' : 's'}`
        : 'Nothing to fill here';
      setTimeout(() => removeCard(false), 1500);
    });

    cardState.onEsc = (e) => { if (e.key === 'Escape') dismiss(false); };
    document.addEventListener('keydown', cardState.onEsc);
  }

  // ------------------------------------------------------------------ trigger

  let offered = false;
  let checking = false;
  let looks = 0;

  // The expensive part of detection is walking every element hunting for shadow
  // roots. This script runs on every page now, so gate that behind a selector
  // the browser can answer from its index, and cap how often we re-look.
  const HINT = 'input[type=password], input[type=email], input[autocomplete]';
  const MAX_LOOKS = 12;

  async function maybeOffer() {
    if (offered || checking || cardHost) return;
    if (window.top !== window) return; // top frame only — one card per page
    if (looks++ > MAX_LOOKS) return;
    if (!document.querySelector(HINT)) return;
    checking = true;
    try {
      const { score, kinds } = signupScore();
      if (score < 5) return;
      const res = await chrome.runtime.sendMessage({ action: 'burner-offer' }).catch(() => null);
      if (!res?.ok || !res.persona) return;
      offered = true;
      showCard({ persona: res.persona, site: res.site, fieldCount: kinds.size });
      if (cardState) cardState.fillAddress = res.fillAddress;
    } finally {
      checking = false;
    }
  }

  const debounce = (fn, ms) => {
    let t = 0;
    return () => { clearTimeout(t); t = setTimeout(fn, ms); };
  };
  const recheck = debounce(maybeOffer, 600);

  function watch() {
    recheck();
    // SPAs mount their signup form long after load
    const mo = new MutationObserver(() => { if (!offered) recheck(); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => mo.disconnect(), 30000);
    document.addEventListener('focusin', (e) => {
      if (!offered && e.target?.tagName === 'INPUT') recheck();
    }, { passive: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watch, { once: true });
  } else {
    watch();
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === 'burner-fill') {
      try {
        removeCard(true);
        sendResponse({ ok: true, filled: fillPersona(msg.persona, msg.options) });
      } catch (e) {
        sendResponse({ ok: false, error: String(e) });
      }
    }
    return false;
  });
})();
