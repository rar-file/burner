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

  const ACCENT = '#c42a16';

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

  const FLAME = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
    <path fill="#ffc52e" d="M12.6 1c.5 4 7.2 7.4 7.2 14.2A7.6 7.6 0 0 1 12 23a7.6 7.6 0 0 1-7.8-7.8c0-3 1.5-4.8 2.5-7 .8 1 1.3 1.9 1.5 3.2C10.4 9 12.7 5.6 12.6 1Z"/>
    <path fill="#fff6de" d="M12.5 11.5c.3 2.3 3.2 3.9 3.2 6.9A3.6 3.6 0 0 1 12 22a3.6 3.6 0 0 1-3.7-3.6c0-2.7 3.3-4 4.2-6.9Z"/>
  </svg>`;

  const SHEET_CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; margin: 0; font-family: -apple-system, BlinkMacSystemFont,
      "Segoe UI", system-ui, sans-serif; }
  button { font: inherit; color: inherit; background: none; border: 0; border-radius: 0; cursor: pointer; }
  button:focus-visible { outline: 2px solid #3c0f12; outline-offset: 2px; }
  .wrap {
    position: fixed; top: 16px; right: 16px; z-index: 2147483647;
    width: 340px; max-width: calc(100vw - 32px); pointer-events: auto;
    font-size: 14px; line-height: 1.35; color: #3c0f12;
  }
  .sheet {
    background: #f7e3bd; border: 3px solid #3c0f12; padding: 14px;
    box-shadow: 0 10px 30px rgba(34, 7, 10, .28);
    transform: translateY(-12px); opacity: 0;
    transition: transform .22s cubic-bezier(.2,.7,.3,1), opacity .16s ease;
  }
  .wrap.in .sheet { transform: none; opacity: 1; }
  .wrap.out .sheet { transform: translateY(-8px); opacity: 0; }
  .top { display: flex; align-items: center; gap: 10px; }
  .tile { width: 36px; height: 36px; flex: none; background: #cf301b; display: grid; place-items: center; }
  .head { flex: 1; min-width: 0; }
  .title { font-size: 16px; font-weight: 750; line-height: 1.25; }
  .sub, .name, .mail { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { font-size: 13px; font-weight: 500; color: #7d4a3f; }
  .x { width: 28px; height: 28px; flex: none; align-self: flex-start; margin: -5px -5px 0 0; font-size: 14px; line-height: 1; }
  .x:hover, .iconbtn:hover { background: #efd6a6; }
  .who {
    display: flex; align-items: center; gap: 10px;
    margin-top: 12px; padding-top: 11px; border-top: 1.5px solid rgba(60, 15, 18, .22);
  }
  .avatar { display: none; }
  .whotext { flex: 1; min-width: 0; }
  .name { font-size: 18px; font-weight: 750; line-height: 1.25; }
  .mail { font-size: 14px; font-weight: 500; }
  .iconbtn { width: 34px; height: 34px; flex: none; display: grid; place-items: center; }
  .iconbtn svg { width: 18px; height: 18px; }
  .more { display: none; }
  .wrap.open .more { display: block; margin-top: 8px; }
  .rows { border-top: 1.5px solid rgba(60, 15, 18, .22); }
  .row { display: flex; align-items: baseline; gap: 10px; padding: 6px 0; border-bottom: 1px solid rgba(60, 15, 18, .16); font-size: 13.5px; }
  .row .k { width: 72px; flex: none; color: #7d4a3f; }
  .row .v { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .expand { margin-top: 7px; padding: 2px 0; font-size: 13.5px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
  .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 11px; }
  .btn { height: 42px; border: 2px solid #3c0f12; font-size: 15px; font-weight: 700; }
  .btn.ghost:hover { background: #efd6a6; }
  .btn.primary { background: ${ACCENT}; border-color: ${ACCENT}; color: #fff; }
  .btn.primary:hover { background: #a92212; border-color: #a92212; }
  .done { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700; }
  .check { width: 28px; height: 28px; flex: none; background: #3c0f12; display: grid; place-items: center; }
  @media (prefers-reduced-motion: reduce) {
    .sheet { transition: opacity .15s; }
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
