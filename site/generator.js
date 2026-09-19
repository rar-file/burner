// Burner persona generator.
// Every field is derived deterministically from SHA-256(masterSeed:site:counter)
// via sfc32. The draw order below is a compatibility contract: changing it, or
// the data bundle order, changes every persona users already rely on.
//
// Fields added after v0.1 (address, employer) draw from a second, independently
// seeded stream (":addr"). That is deliberate: the core stream's length varies
// with passwordLen, so appending to it would make a password-length change move
// somebody's street address too. New field groups should get their own stream
// for the same reason.

const TWO_PART_TLDS = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au',
  'co.nz', 'co.jp', 'or.jp', 'ne.jp', 'com.br', 'com.mx', 'co.in',
  'co.za', 'com.sg', 'com.tr', 'com.cn', 'com.hk', 'co.kr',
]);

export function siteFromUrl(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  host = host.replace(/^www\./, '');
  // IP literals aren't domains — use them whole
  if (host.startsWith('[') || /^[\d.]+$/.test(host)) return host;
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join('.');
  const n = TWO_PART_TLDS.has(lastTwo) ? 3 : 2;
  return parts.slice(-n).join('.');
}

function sfc32(a, b, c, d) {
  return function () {
    a |= 0; b |= 0; c |= 0; d |= 0;
    const t = (a + b | 0) + d | 0;
    d = d + 1 | 0;
    a = b ^ b >>> 9;
    b = c + (c << 3) | 0;
    c = c << 21 | c >>> 11;
    c = c + t | 0;
    return (t >>> 0) / 4294967296;
  };
}

async function rngFor(masterSeed, site, counter, stream = '') {
  const input = `${masterSeed}:${site}:${counter}${stream ? ':' + stream : ''}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const v = new DataView(digest);
  const rand = sfc32(v.getUint32(0), v.getUint32(4), v.getUint32(8), v.getUint32(12));
  for (let i = 0; i < 12; i++) rand(); // warm up
  return rand;
}

const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];

// "becky", "van der berg" -> "Becky", "Van Der Berg"; no-op for CJK
const titleCase = (s) => s.replace(/(^|[\s'-])(\p{Ll})/gu, (m, sep, ch) => sep + ch.toUpperCase());
const digit = (rand, min = 0) => String(min + Math.floor(rand() * (10 - min)));

function slug(s) {
  // ASCII-fold accents; non-Latin scripts fall back to a neutral handle
  const folded = s.normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]/g, '');
  return folded;
}

function makeUsername(rand, first, last) {
  let f = slug(first), l = slug(last);
  if (!f && !l) { f = 'user'; l = ''; }
  const nn = digit(rand) + digit(rand);
  const patterns = [
    `${f}${l}${nn}`,
    `${f}.${l}${nn}`,
    `${f[0] || ''}${l}${nn}`,
    `${f}${nn}`,
    `${f}_${l}`,
  ];
  return pick(rand, patterns).replace(/^[._]+|[._]+$/g, '') || `user${nn}`;
}

function makePhone(rand, format) {
  // group-leading digits are 2-9: libphonenumber-style validators reject
  // US area codes/exchanges starting with 0 or 1
  let out = '';
  let prevWasDigit = false;
  for (const ch of format) {
    if (ch === '#') {
      out += digit(rand, prevWasDigit ? 0 : 2);
      prevWasDigit = true;
    } else {
      out += ch;
      prevWasDigit = /\d/.test(ch); // literal prefix digits (e.g. "+81 90-…") count
    }
  }
  return out;
}

const PW_SETS = [
  'abcdefghijkmnpqrstuvwxyz',
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  '23456789',
  '!@#$%_-',
];

function makePassword(rand, len) {
  const all = PW_SETS.join('');
  const chars = PW_SETS.map((set) => pick(rand, set.split('')));
  while (chars.length < len) chars.push(pick(rand, all.split('')));
  // deterministic Fisher-Yates
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function makeEmail(rand, { site, first, last, settings, localeData }) {
  const tag = Array.from({ length: 3 }, () =>
    pick(rand, 'abcdefghjkmnpqrstuvwxyz23456789'.split(''))).join('');
  const siteName = slug(site.split('.')[0]).slice(0, 20) || 'site';

  const mode = settings.emailMode;
  if (mode === 'plus' && settings.realEmail && settings.realEmail.includes('@')) {
    const [local, domain] = settings.realEmail.split('@');
    return `${local}+${siteName}.${tag}@${domain}`;
  }
  if (mode === 'catchall' && settings.catchallDomain) {
    return `${siteName}.${tag}@${settings.catchallDomain.replace(/^@/, '')}`;
  }
  // fake mode, or fallback when plus/catchall isn't configured yet
  const f = slug(first) || 'alex';
  const l = slug(last) || 'smith';
  const nn = digit(rand) + digit(rand);
  const local = pick(rand, [`${f}.${l}${nn}`, `${f}${l}${nn}`, `${f[0]}${l}${nn}`]);
  return `${local}@${pick(rand, localeData.domains)}`;
}

// Postcode/unit templates: '#' draws a digit, '@' an uppercase letter.
function fromTemplate(rand, tpl) {
  let out = '';
  for (const ch of tpl) {
    if (ch === '#') out += digit(rand);
    else if (ch === '@') out += pick(rand, 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split(''));
    else out += ch;
  }
  return out;
}

function houseNumber(rand, formats) {
  // no group starts at 0 — "0 Maple St" and "0-3-1" both read as fake
  let out = '';
  let prevWasDigit = false;
  for (const ch of pick(rand, formats)) {
    if (ch === '#') {
      out += digit(rand, prevWasDigit ? 0 : 1);
      prevWasDigit = true;
    } else {
      out += ch;
      prevWasDigit = false;
    }
  }
  return out;
}

// Draws from the ":addr" stream — see header. This order is a contract too.
function makeAddress(rand, ld, jobs) {
  const a = ld.address;
  const [city, region, postTemplate] = pick(rand, a.cities);
  const postcode = fromTemplate(rand, postTemplate);
  const street = pick(rand, a.streets);
  const suffix = a.suffixes.length ? pick(rand, a.suffixes) : '';
  const num = houseNumber(rand, a.numFormats);
  const addressLine1 = a.format
    .replace('{num}', num)
    .replace('{street}', street)
    .replace('{suffix}', suffix)
    .replace(/\s{2,}/g, ' ')
    .trim();
  const addressLine2 = a.units.length && rand() < 0.35
    ? pick(rand, a.units).replace('{n}', String(1 + Math.floor(rand() * 60)))
    : '';
  const company = pick(rand, ld.companies);
  const jobTitle = jobs.length ? pick(rand, jobs) : '';
  return {
    addressLine1, addressLine2, city, region, postcode,
    country: a.country, countryCode: a.countryCode, company, jobTitle,
  };
}

// data: parsed personas.json  settings: {locale, emailMode, realEmail, catchallDomain, passwordLen}
export async function generatePersona({ masterSeed, site, counter = 0, data, settings }) {
  const locales = data.locales;
  const locale = locales[settings.locale] ? settings.locale : 'en_US';
  const ld = locales[locale];
  const rand = await rngFor(masterSeed, site, counter);

  // Draw order is frozen — see header comment.
  const gender = rand() < 0.5 ? 'male' : 'female';
  const firstList = ld[gender].length ? ld[gender] : ld[gender === 'male' ? 'female' : 'male'];
  const first = titleCase(pick(rand, firstList));
  const last = titleCase(pick(rand, ld.last));
  const username = makeUsername(rand, first, last);
  const birthYear = 1970 + Math.floor(rand() * 36); // fixed years, ages stay stable
  const birthMonth = 1 + Math.floor(rand() * 12);
  const birthDay = 1 + Math.floor(rand() * 28);
  const phone = makePhone(rand, ld.phone);
  const email = makeEmail(rand, { site, first, last, settings, localeData: ld });
  const password = makePassword(rand, settings.passwordLen || 16);

  const addrRand = await rngFor(masterSeed, site, counter, 'addr');
  const address = makeAddress(addrRand, ld, data.jobs || []);

  const pad = (n) => String(n).padStart(2, '0');
  return {
    site, counter, locale, gender,
    firstName: first,
    lastName: last,
    fullName: `${first} ${last}`,
    username, email, phone, password,
    birthDay, birthMonth, birthYear,
    dobISO: `${birthYear}-${pad(birthMonth)}-${pad(birthDay)}`,
    ...address,
  };
}

// Every field the editor can show, in display order. The popup builds its whole
// UI from this list, so adding a field here is enough to make it editable.
export const FIELD_GROUPS = [
  { id: 'identity', title: 'Identity' },
  { id: 'account', title: 'Account' },
  { id: 'address', title: 'Address' },
  { id: 'work', title: 'Work' },
];

export const FIELD_SPECS = [
  { key: 'firstName', label: 'First name', group: 'identity', type: 'text' },
  { key: 'lastName', label: 'Last name', group: 'identity', type: 'text' },
  { key: 'fullName', label: 'Full name', group: 'identity', type: 'text', derivedFrom: ['firstName', 'lastName'] },
  { key: 'gender', label: 'Gender', group: 'identity', type: 'gender' },
  { key: 'dobISO', label: 'Birthday', group: 'identity', type: 'date' },
  { key: 'email', label: 'Email', group: 'account', type: 'email' },
  { key: 'username', label: 'Username', group: 'account', type: 'text' },
  { key: 'password', label: 'Password', group: 'account', type: 'password' },
  { key: 'phone', label: 'Phone', group: 'account', type: 'tel' },
  { key: 'addressLine1', label: 'Street', group: 'address', type: 'text' },
  { key: 'addressLine2', label: 'Apt / unit', group: 'address', type: 'text' },
  { key: 'city', label: 'City', group: 'address', type: 'text' },
  { key: 'region', label: 'State / region', group: 'address', type: 'text' },
  { key: 'postcode', label: 'Postcode', group: 'address', type: 'text' },
  { key: 'country', label: 'Country', group: 'address', type: 'text' },
  { key: 'company', label: 'Company', group: 'work', type: 'text' },
  { key: 'jobTitle', label: 'Job title', group: 'work', type: 'text' },
];

export const EDITABLE_KEYS = FIELD_SPECS.map((f) => f.key);
const EDITABLE = new Set(EDITABLE_KEYS);

// Overrides are stored per site and re-applied on top of the derived persona,
// so a hand-edited field survives "new identity" only if the user keeps it —
// callers drop the override map when they want a clean regeneration.
export function applyOverrides(persona, overrides) {
  const keys = overrides ? Object.keys(overrides).filter((k) => EDITABLE.has(k)) : [];
  if (!keys.length) return { ...persona, edited: [] };

  const out = { ...persona };
  for (const k of keys) {
    const v = overrides[k];
    if (v === undefined || v === null) continue;
    out[k] = String(v);
  }
  // Keep derived fields honest unless the user pinned them by hand.
  if (!keys.includes('fullName')) {
    out.fullName = `${out.firstName} ${out.lastName}`.trim();
  }
  if (keys.includes('dobISO')) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(out.dobISO);
    if (m) {
      out.birthYear = Number(m[1]);
      out.birthMonth = Number(m[2]);
      out.birthDay = Number(m[3]);
    }
  }
  out.edited = keys;
  return out;
}

// A persona with nothing generated in it, for "build one by hand".
export function blankPersona(site = '') {
  const p = { site, counter: 0, locale: 'en_US', edited: [] };
  for (const k of EDITABLE_KEYS) p[k] = '';
  p.gender = 'female';
  p.dobISO = '1990-01-01';
  p.birthYear = 1990;
  p.birthMonth = 1;
  p.birthDay = 1;
  return p;
}

export const DEFAULT_SETTINGS = {
  locale: 'en_US',
  emailMode: 'fake', // switches to 'plus' automatically once realEmail is set
  realEmail: '',
  catchallDomain: '',
  passwordLen: 16,
  autoOffer: true,   // in-page "use this identity?" card on detected signup forms
  fillAddress: true, // include street/city/postcode when a form asks
};
