import {
  generatePersona, siteFromUrl, applyOverrides, blankPersona,
  FIELD_SPECS, EDITABLE_KEYS, DEFAULT_SETTINGS,
} from '../extension/lib/generator.js';
import { readFileSync } from 'node:fs';
import assert from 'node:assert';

const data = JSON.parse(readFileSync(new URL('../extension/data/personas.json', import.meta.url)));
const seed = 'a'.repeat(32);
const base = { masterSeed: seed, data, settings: { ...DEFAULT_SETTINGS } };

// determinism: same inputs -> identical persona
const p1 = await generatePersona({ ...base, site: 'netflix.com' });
const p2 = await generatePersona({ ...base, site: 'netflix.com' });
assert.deepStrictEqual(p1, p2, 'same site should be deterministic');

// different site / counter / seed -> different persona
const p3 = await generatePersona({ ...base, site: 'spotify.com' });
const p4 = await generatePersona({ ...base, site: 'netflix.com', counter: 1 });
const p5 = await generatePersona({ ...base, masterSeed: 'b'.repeat(32), site: 'netflix.com' });
for (const [other, why] of [[p3, 'site'], [p4, 'counter'], [p5, 'seed']]) {
  assert.notStrictEqual(p1.email, other.email, `changing ${why} should change persona`);
}

// email modes
const plus = await generatePersona({
  ...base, site: 'netflix.com',
  settings: { ...DEFAULT_SETTINGS, emailMode: 'plus', realEmail: 'me@gmail.com' },
});
assert.match(plus.email, /^me\+netflix\.[a-z2-9]{3}@gmail\.com$/, `plus mode: ${plus.email}`);

const catchall = await generatePersona({
  ...base, site: 'accounts.spotify.com'.replace('accounts.', ''),
  settings: { ...DEFAULT_SETTINGS, emailMode: 'catchall', catchallDomain: 'mydom.io' },
});
assert.match(catchall.email, /^spotify\.[a-z2-9]{3}@mydom\.io$/, `catchall mode: ${catchall.email}`);

assert.match(p1.email, /^[a-z0-9.]+@[a-z0-9.-]+$/, `fake mode: ${p1.email}`);

// plus mode without a configured email falls back to fake, never a broken address
const plusUnset = await generatePersona({
  ...base, site: 'netflix.com',
  settings: { ...DEFAULT_SETTINGS, emailMode: 'plus', realEmail: '' },
});
assert.ok(plusUnset.email.includes('@') && !plusUnset.email.startsWith('+'), 'plus fallback');

// password: length + all character classes
assert.strictEqual(p1.password.length, 16);
for (const re of [/[a-z]/, /[A-Z]/, /[0-9]/, /[!@#$%_-]/]) assert.match(p1.password, re);

// phone matches locale format shape
assert.match(p1.phone, /^\(\d{3}\) \d{3}-\d{4}$/, `phone: ${p1.phone}`);

// dob sane and stable-by-construction
assert.ok(p1.birthYear >= 1970 && p1.birthYear <= 2005);
assert.ok(p1.birthDay >= 1 && p1.birthDay <= 28);

// non-latin locale still yields usable ascii username/email
const ja = await generatePersona({
  ...base, site: 'rakuten.co.jp',
  settings: { ...DEFAULT_SETTINGS, locale: 'ja_JP' },
});
assert.match(ja.email, /^[a-z0-9.]+@/, `ja email ascii: ${ja.email}`);
assert.ok(ja.username.length >= 4, `ja username: ${ja.username}`);

// siteFromUrl
assert.strictEqual(siteFromUrl('https://www.netflix.com/signup'), 'netflix.com');
assert.strictEqual(siteFromUrl('https://accounts.google.co.uk/x'), 'google.co.uk');
assert.strictEqual(siteFromUrl('http://localhost:8123/signup.html'), 'localhost');
assert.strictEqual(siteFromUrl('http://127.0.0.1:8123/signup.html'), '127.0.0.1');
assert.strictEqual(siteFromUrl('http://192.168.1.1/admin'), '192.168.1.1');
assert.strictEqual(siteFromUrl('chrome://extensions'), 'extensions');

// every bundled locale generates without throwing
for (const loc of Object.keys(data.locales)) {
  const p = await generatePersona({ ...base, site: 'test.com', settings: { ...DEFAULT_SETTINGS, locale: loc } });
  assert.ok(p.email.includes('@') && p.fullName.length > 2, `locale ${loc}`);
}


// --- address & employer -----------------------------------------------------

for (const locale of Object.keys(data.locales)) {
  const p = await generatePersona({
    ...base, site: 'example.com', settings: { ...DEFAULT_SETTINGS, locale },
  });
  for (const k of ['addressLine1', 'city', 'region', 'postcode', 'country', 'countryCode',
                   'company', 'jobTitle']) {
    assert.ok(p[k], `${locale}: ${k} is empty`);
  }
  assert.match(p.countryCode, /^[A-Z]{2}$/, `${locale}: country code ${p.countryCode}`);
  assert.ok(/\d/.test(p.addressLine1), `${locale}: no number in "${p.addressLine1}"`);
  // postcodes are drawn from a template — no group may start at 0 by accident
  assert.ok(!/(^|\s)0{3,}/.test(p.postcode), `${locale}: odd postcode ${p.postcode}`);
}

// house numbers never start at zero
for (let i = 0; i < 200; i++) {
  const p = await generatePersona({ ...base, site: `s${i}.com` });
  assert.doesNotMatch(p.addressLine1, /^0/, `leading zero: ${p.addressLine1}`);
}

// the address stream is independent of the core stream: password length moves
// the password and nothing else
{
  const a = await generatePersona({ ...base, site: 'netflix.com' });
  const b = await generatePersona({
    ...base, site: 'netflix.com', settings: { ...DEFAULT_SETTINGS, passwordLen: 32 },
  });
  assert.notStrictEqual(a.password, b.password, 'passwordLen should change the password');
  for (const k of ['addressLine1', 'city', 'postcode', 'company', 'jobTitle']) {
    assert.strictEqual(a[k], b[k], `passwordLen moved ${k}`);
  }
}

// --- overrides --------------------------------------------------------------

{
  const p = await generatePersona({ ...base, site: 'netflix.com' });
  assert.deepStrictEqual(applyOverrides(p, null).edited, [], 'no overrides -> no edits');

  const edited = applyOverrides(p, { firstName: 'Ada', city: 'Bath' });
  assert.strictEqual(edited.firstName, 'Ada');
  assert.strictEqual(edited.city, 'Bath');
  assert.strictEqual(edited.fullName, `Ada ${p.lastName}`, 'fullName should re-derive');
  assert.deepStrictEqual(edited.edited.sort(), ['city', 'firstName']);
  assert.strictEqual(edited.email, p.email, 'untouched fields stay put');

  // an explicit fullName wins over the derived one
  const pinned = applyOverrides(p, { firstName: 'Ada', fullName: 'A. Lovelace' });
  assert.strictEqual(pinned.fullName, 'A. Lovelace');

  // editing the birthday keeps the split-out parts in step
  const bday = applyOverrides(p, { dobISO: '1815-12-10' });
  assert.strictEqual(bday.birthYear, 1815);
  assert.strictEqual(bday.birthMonth, 12);
  assert.strictEqual(bday.birthDay, 10);

  // unknown keys are ignored rather than smuggled onto the persona
  assert.strictEqual(applyOverrides(p, { nope: 'x' }).nope, undefined);
}

// --- field specs & blank personas -------------------------------------------

{
  assert.strictEqual(new Set(EDITABLE_KEYS).size, EDITABLE_KEYS.length, 'duplicate field key');
  const p = await generatePersona({ ...base, site: 'netflix.com' });
  for (const spec of FIELD_SPECS) {
    assert.ok(spec.label && spec.group && spec.type, `incomplete spec ${spec.key}`);
    assert.ok(spec.key in p, `${spec.key} is editable but never generated`);
  }
  const blank = blankPersona('x.com');
  for (const k of EDITABLE_KEYS) assert.ok(k in blank, `blank persona missing ${k}`);
  assert.strictEqual(blank.birthYear, 1990);
}

console.log('generator: all assertions passed');
console.log('sample persona for netflix.com:', JSON.stringify(p1, null, 2));
